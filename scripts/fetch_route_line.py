#!/usr/bin/env python3
"""Walking route through the stops, from the OpenStreetMap foot router (FOSSGIS), saved as data/route_line.geojson.

One request per run; run it when the stops change. If the router is down it falls back to straight lines
between stops and says so in the file, so the map still draws something.
Routing data is OpenStreetMap (ODbL); the router is a free community service, so keep requests rare.
"""
import json
import math
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UA = "night-8looming-jasmine/0.3 (art project; contact: atlantisz0971@gmail.com)"
ROUTER = "https://routing.openstreetmap.de/routed-foot/route/v1/foot/{coords}?overview=full&geometries=geojson&steps=false"


def haversine(a, b):
    R = 6371000
    p = math.radians
    h = math.sin(p(b[1] - a[1]) / 2) ** 2 + math.cos(p(a[1])) * math.cos(p(b[1])) * math.sin(p(b[0] - a[0]) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def main():
    route = json.loads((ROOT / "data" / "route.json").read_text())
    stops = [s for s in route["stops"] if not s.get("optional")]
    coords = ";".join(f"{s['lon']},{s['lat']}" for s in stops)
    out = subprocess.run(["curl", "-s", "-m", "30", "-A", UA, ROUTER.format(coords=coords)], capture_output=True).stdout
    props = {"source": "OpenStreetMap contributors (ODbL), routing by routing.openstreetmap.de"}
    try:
        data = json.loads(out)
        r = data["routes"][0]
        geometry = r["geometry"]
        props.update(kind="walking", distance_m=round(r["distance"]), duration_s=round(r["duration"]))
    except Exception:
        pts = [[s["lon"], s["lat"]] for s in stops]
        geometry = {"type": "LineString", "coordinates": pts}
        dist = sum(haversine(pts[i], pts[i + 1]) for i in range(len(pts) - 1))
        props.update(kind="straight-line fallback", distance_m=round(dist), duration_s=round(dist / 1.25))
    (ROOT / "data" / "route_line.geojson").write_text(
        json.dumps({"type": "Feature", "properties": props, "geometry": geometry}, separators=(",", ":")) + "\n"
    )
    print(props)
    return 0


if __name__ == "__main__":
    sys.exit(main())
