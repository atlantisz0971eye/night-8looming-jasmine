#!/usr/bin/env python3
"""Snapshot named places along the route from OpenStreetMap into data/places.json.

The public Overpass servers are often overloaded, so this retries across mirrors. The page uses the
snapshot when the live lookup fails, which also keeps a 30 minute walk independent of those servers.
Re-runnable; overwrites data/places.json.
"""
import json
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]
UA = "ANTs-prototype/0.2 (art project; contact: atlantisz0971@gmail.com)"
CORRIDOR_M = 130


def kind(tags):
    for k in ("amenity", "shop", "tourism", "leisure", "historic"):
        if tags.get(k):
            return tags[k].replace("_", " ")
    return "place"


def facts(tags):
    out = []
    if tags.get("cuisine"):
        out.append("cuisine: " + tags["cuisine"].replace(";", ", "))
    if tags.get("opening_hours"):
        out.append("opening hours: " + tags["opening_hours"])
    if tags.get("start_date"):
        out.append("dated: " + tags["start_date"])
    if tags.get("description"):
        out.append("description: " + tags["description"])
    return out


def query(polyline):
    pts = ",".join(f"{lat},{lon}" for lat, lon in polyline)
    parts = "".join(f"nwr(around:{CORRIDOR_M},{pts})[name][{k}];" for k in ("amenity", "shop", "tourism", "leisure", "historic"))
    return f"[out:json][timeout:25];({parts});out center tags 400;"


def ask(q):
    for attempt in range(4):
        for url in MIRRORS:
            res = subprocess.run(
                ["curl", "-sS", "-m", "40", "-A", UA, "--data-urlencode", f"data={q}", url],
                capture_output=True,
            )
            body = res.stdout.decode("utf-8", "replace")
            if body.lstrip().startswith("{"):
                return json.loads(body)
            print(f"  {url.split('/')[2]}: {body[:60].strip()!r}", file=sys.stderr)
        time.sleep(5 * (attempt + 1))
    return None


def main():
    route = json.loads((ROOT / "data" / "route.json").read_text())
    line = [(s["lat"], s["lon"]) for s in route["stops"] if not s.get("optional")]
    data = ask(query(line))
    if data is None:
        print("all Overpass mirrors failed; try again later", file=sys.stderr)
        return 1
    seen, places = set(), []
    for el in data.get("elements", []):
        tags = el.get("tags", {})
        c = el.get("center") or {"lat": el.get("lat"), "lon": el.get("lon")}
        if not tags.get("name") or c.get("lat") is None:
            continue
        key = tags["name"].lower()
        if key in seen:
            continue
        seen.add(key)
        places.append({"source": "osm", "name": tags["name"], "kind": kind(tags), "lat": c["lat"], "lon": c["lon"], "facts": facts(tags), "reviews": []})
    out = {"source": "OpenStreetMap contributors (ODbL)", "fetched": time.strftime("%Y-%m-%d"), "places": places}
    (ROOT / "data" / "places.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(places)} places written")
    return 0


if __name__ == "__main__":
    sys.exit(main())
