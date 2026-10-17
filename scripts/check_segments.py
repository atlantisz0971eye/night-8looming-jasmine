#!/usr/bin/env python3
"""Check data/segments/*.json against the narrator guide (docs/narrator.md).

Automated checks only: tags, fact support quotes found in the stop's fact pack,
word counts and estimated reading time. Whether a slip is traceable and whether
it sounds like the guide still needs a human.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TAGS = {"fact", "trace", "slip", "dream"}
MIN_WORDS, MAX_WORDS = 40, 90
WORDS_PER_SECOND = 2.5  # slow, calm delivery
MAX_SECONDS = 35


def norm(s):
    return re.sub(r"\s+", " ", s).strip()


def main():
    problems = 0
    # skip macOS AppleDouble files (._name) that appear on non-HFS volumes
    for seg_file in sorted((ROOT / "data" / "segments").glob("[!._]*.json")):
        seg = json.loads(seg_file.read_text())
        pack = json.loads((ROOT / "data" / "facts" / seg_file.name).read_text())
        corpus = norm(" ".join(s.get("extract", "") for s in pack["sources"]))
        words = 0
        for i, s in enumerate(seg["segments"], 1):
            where = f"{seg_file.name} #{i}"
            if s["tag"] not in TAGS:
                print(f"{where}: bad tag {s['tag']!r}")
                problems += 1
            words += len(s["text"].split())
            if s["tag"] == "fact":
                if not s.get("support"):
                    print(f"{where}: fact has no support")
                    problems += 1
                for q in s.get("support", []):
                    if norm(q) not in corpus:
                        print(f"{where}: support not found in pack: {q[:70]!r}")
                        problems += 1
            elif s.get("support"):
                print(f"{where}: {s['tag']} should not carry support")
                problems += 1
        secs = words / WORDS_PER_SECOND
        flag = ""
        if not MIN_WORDS <= words <= MAX_WORDS or secs > MAX_SECONDS:
            flag = "  <-- out of range"
            problems += 1
        print(f"{seg['stop_id']}: {words} words, ~{secs:.0f}s{flag}")
    print("OK" if not problems else f"{problems} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
