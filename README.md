# ANTs

A GPS-triggered surreal audio narrative. The listener is the ant; places carry traces (pheromones); a language model turns facts about a place into a dream. First prototype route: Acton Central to White City, London, about 2.6 km, 30 minutes, English first.

## Layout

```
data/route.json        the route and its 7 stops (coordinates, trigger radius, source titles)
data/facts/<id>.json   one fact pack per stop, fetched from Wikipedia and Wikidata
scripts/fetch_facts.py re-run to refresh the fact packs (python3 -I scripts/fetch_facts.py)
docs/                  notes and decisions
```

## Fact packs

Each pack keeps the source title, URL, revision id and licence. Wikipedia text is CC BY-SA 4.0, so anything adapted from it must credit Wikipedia contributors. Every pack starts with `"verified": false`; set it to `true` only after a human has checked the claims that the narration will use.

The narration layer should treat packs as the only source of fact. Anything the model adds beyond them is dream, and must be marked as dream.

## Next

1. Decide the narrator.
2. Write the one-sentence version and a style guide for the surreal voice.
3. Generate a first set of passages per stop and listen to them on the route.
4. Compare TTS voices.
