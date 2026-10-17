#!/usr/bin/env python3
"""Fetch a fact pack per stop in data/route.json from Wikipedia and Wikidata.

Output: data/facts/<stop-id>.json. Re-runnable; overwrites existing packs.
Wikipedia text is CC BY-SA 4.0, so each pack keeps title, url and revision id.
"""
import json
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UA = "ANTs-prototype/0.1 (research; contact: atlantisz0971@gmail.com)"
WIKI = "https://en.wikipedia.org/w/api.php"
WIKIDATA = "https://www.wikidata.org/w/api.php"


def get(url, params):
    # curl uses the system trust store; python.org builds on macOS often lack CA certs.
    full = url + "?" + urllib.parse.urlencode(params)
    out = subprocess.run(
        ["curl", "-sS", "--fail", "--max-time", "30", "-A", UA, full],
        check=True,
        capture_output=True,
    ).stdout
    return json.loads(out)


def wiki_page(title):
    data = get(
        WIKI,
        {
            "action": "query",
            "format": "json",
            "redirects": 1,
            "titles": title,
            "prop": "extracts|pageprops|info|coordinates",
            "explaintext": 1,
            "exsectionformat": "plain",
            "inprop": "url",
            "ppprop": "wikibase_item",
        },
    )
    page = next(iter(data["query"]["pages"].values()))
    if "missing" in page:
        return {"title": title, "missing": True}
    qid = page.get("pageprops", {}).get("wikibase_item")
    out = {
        "title": page["title"],
        "url": page.get("fullurl"),
        "revid": page.get("lastrevid"),
        "wikidata": qid,
        "coordinates": (page.get("coordinates") or [None])[0],
        "extract": (page.get("extract") or "").strip(),
        "license": "CC BY-SA 4.0 (Wikipedia contributors)",
    }
    if qid:
        out["wikidata_description"] = wikidata_description(qid)
    return out


def wikidata_description(qid):
    data = get(
        WIKIDATA,
        {
            "action": "wbgetentities",
            "format": "json",
            "ids": qid,
            "props": "labels|descriptions",
            "languages": "en",
        },
    )
    ent = data["entities"].get(qid, {})
    return {
        "label": ent.get("labels", {}).get("en", {}).get("value"),
        "description": ent.get("descriptions", {}).get("en", {}).get("value"),
    }


def main():
    route = json.loads((ROOT / "data" / "route.json").read_text())
    outdir = ROOT / "data" / "facts"
    outdir.mkdir(parents=True, exist_ok=True)
    missing = []
    for stop in route["stops"]:
        pages = []
        for title in stop["wikipedia"]:
            page = wiki_page(title)
            if page.get("missing"):
                missing.append(title)
            pages.append(page)
            time.sleep(0.3)
        pack = {
            "id": stop["id"],
            "name": stop["name"],
            "lat": stop["lat"],
            "lon": stop["lon"],
            "radius_m": stop["radius_m"],
            "sources": pages,
            "verified": False,
        }
        (outdir / f"{stop['id']}.json").write_text(
            json.dumps(pack, ensure_ascii=False, indent=2) + "\n"
        )
        print(f"{stop['id']}: {len(pages)} sources")
    if missing:
        print("MISSING:", ", ".join(missing), file=sys.stderr)


if __name__ == "__main__":
    main()
