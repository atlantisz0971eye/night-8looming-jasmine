# ANTs

A GPS-triggered surreal audio narrative. The listener is the ant; places carry traces (pheromones); a language model turns facts about a place into a dream. First prototype route: Acton Central to White City, London, about 2.6 km, 30 minutes, English first.

## Layout

```
data/route.json        the route and its 7 stops (coordinates, trigger radius, source titles)
data/facts/<id>.json   one fact pack per stop, fetched from Wikipedia and Wikidata
scripts/fetch_facts.py re-run to refresh the fact packs (python3 -I scripts/fetch_facts.py)
docs/                  notes and decisions
```

## Run the web prototype

```
cd /Volumes/alex_disk/ANTs
python3 -m http.server 8765 --bind 127.0.0.1
# open http://127.0.0.1:8765/web/
```

Plain HTML and JS, no build step. Press Start, then use "Walk here" on a stop to simulate arriving. Untick "Simulate position" to use real GPS. Speech uses the browser's built-in voices; a noise bed gets louder as a stop's `reception` drops.

Phones only give GPS to pages served over HTTPS (localhost is the exception), so testing on the route needs a public HTTPS URL, for example a static deploy.

Deployed at https://ants-prototype.vercel.app (Vercel project `ants-prototype`, team alexzhaos-projects). The deploy folder `deploy/` is git-ignored: it holds `web/`, `data/route.json`, `data/segments/` with the `support` quotes stripped, and a `vercel.json` that redirects `/` to `/web/` and sends `noindex`. Refresh it by copying those files in, then `cd deploy && npx vercel deploy --prod --yes`.

`python3 -I scripts/check_segments.py` validates the segment files against the fact packs.

## Fact packs

Each pack keeps the source title, URL, revision id and licence. Wikipedia text is CC BY-SA 4.0, so anything adapted from it must credit Wikipedia contributors. Every pack starts with `"verified": false`; set it to `true` only after a human has checked the claims that the narration will use.

The narration layer should treat packs as the only source of fact. Anything the model adds beyond them is dream, and must be marked as dream.

## Next

1. Decide the narrator.
2. Write the one-sentence version and a style guide for the surreal voice.
3. Generate a first set of passages per stop and listen to them on the route.
4. Compare TTS voices.
