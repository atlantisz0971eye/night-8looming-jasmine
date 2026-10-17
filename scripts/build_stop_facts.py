#!/usr/bin/env python3
"""Boil each stop's Wikipedia fact pack down to a few safe sentences for the model: data/stop_facts.json.

Drops sentences about deaths, attacks and bombs (the voice may not riff on those), keeps the rest short.
Re-runnable after scripts/fetch_facts.py.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SENSITIVE = re.compile(r"kill|bomb|murder|death|died|dead|attack|terror|\bIRA\b|rocket|wound|injur|shot|suicide|(?<!pre-)\bwars?\b", re.I)
SKIP_SOURCES = {"2001 BBC bombing"}
MAX_CHARS = 1200  # per source
MAX_SOURCES = 3


def sentences(text):
    text = re.sub(r"\s+", " ", text).strip()
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+(?=[A-Z])", text) if s.strip()]


def main():
    route = json.loads((ROOT / "data" / "route.json").read_text())
    out = {}
    for stop in route["stops"]:
        pack = json.loads((ROOT / "data" / "facts" / f"{stop['id']}.json").read_text())
        facts = []
        for src in pack["sources"]:
            if src.get("missing") or src["title"] in SKIP_SOURCES:
                continue
            kept, size = [], 0
            for s in sentences(src.get("extract", "")):
                if SENSITIVE.search(s) or s.isupper() or len(s) < 25:
                    continue
                if size + len(s) > MAX_CHARS:
                    break
                kept.append(s)
                size += len(s)
            if kept:
                facts.append(f"{src['title']}: " + " ".join(kept))
            if len(facts) >= MAX_SOURCES:
                break
        out[stop["id"]] = {"name": stop["name"], "facts": facts}
    (ROOT / "data" / "stop_facts.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")
    for k, v in out.items():
        print(k, len(v["facts"]), "sources,", sum(len(f) for f in v["facts"]), "chars")


if __name__ == "__main__":
    main()
