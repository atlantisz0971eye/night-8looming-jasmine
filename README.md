# Night, 8looming Jasmine

A tribute to David Lynch. Working name until 2026-10-17: ANTs (the repo, the Vercel project and the live URL were renamed the same day).

A GPS-triggered surreal audio walk. The listener is the ant; places carry traces (pheromones); a language model turns facts about a place into a dream. First prototype route: Acton Central to White City, London, about 4.5 km on foot, about an hour, English first.

## The map

`web/map.js` draws the trail with MapLibre (BSD) over OpenStreetMap vector tiles served free by OpenFreeMap, restyled in black, red and green. No keys. The walking line in `data/route_line.geojson` comes from `python3 -I scripts/fetch_route_line.py` (OpenStreetMap foot router, one request per run). Google Maps and Google Places are deliberately not used: their terms keep Google's content inside Google's own maps. The map draws the tiles' own named places (pubs and restaurants red, shops cream, landmarks green: stations, museums, cinemas, theatres, places of worship, monuments, history boards), leaving out gates, bins, bike racks and the like. Credits for OpenStreetMap (ODbL), OpenFreeMap/OpenMapTiles and Wikipedia (CC BY-SA) are in the page footer and the map's attribution button.

Fly mode (for testing): the FLY button on the map is always there. Pressing it from real GPS switches to a faked position and turns flying on; with it on, tapping anywhere on the map moves "you" there, anywhere in the world: stops trigger, nearby places are looked up, the voice talks. Turn FLY off to pan and zoom normally. The GPS button on the map takes you back to where you really are: it asks the browser for your position, turns the fake position off, and follows you.

## Heat

How much around you is worth talking about decides how the voice behaves (`web/heat.js`, `web/tiles.js`, `web/engine.js`).

- **Where it comes from:** the named places in the OpenStreetMap vector tiles, read in the page itself (no server, no key). Each class has a weight (a history board or museum 6, a pub 2, a shop 0.3), faded to nothing at 150 m, de-duplicated, then smoothed over time. The level changes with hysteresis so GPS jitter cannot flip it.
- **Cold** (default below 2): drift only, longer and stranger, and the nearby-facts lookup runs less often. **Warm** (2 to 5): drift, with a place slipping in at most every second job. **Hot** (5 and up): the ramble is left at the next break and the voice stays on the best place around, then the next.
- Chosen on the Acton to White City route: about 72% of it is cold, 17% warm, 11% hot. The thresholds can be changed in SETTINGS and are remembered.
- On the map: the HEAT button shows the same weights as a glow (on by default while flying). The voice panel shows the level, the score and the strongest places.
- Places of worship, memorials and the like get a respectful register; schools, nurseries and clinics are never talked about.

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

Deployed at https://night-8looming-jasmine.vercel.app (Vercel project `night-8looming-jasmine`, team alexzhaos-projects). `scripts/build_deploy.sh` assembles the git-ignored `deploy/` folder (page, `api/` functions, route, segments without `support` quotes, `vercel.json`); then `cd deploy && npx vercel deploy --prod --yes`.

Local run with the API: `ANTS_ACCESS_CODE=test node scripts/dev_server.js` (same URL as above).

### Optional services (set as Vercel environment variables, never committed)

Without any of these the page still works: it talks from the curated lines and `web/fallback.js`.

| Variable | Switches on |
|---|---|
| `ANTS_ACCESS_CODE` | Required for everything below. The paid endpoints are public URLs, so they check this code (typed into SETTINGS on the page). Unset = all paid features off. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | `/api/narrate` with Gemini. `GEMINI_MODEL` is the exact model id from Google AI Studio (not guessed here). Optional `GEMINI_THINKING_BUDGET=0` if the model allows turning thinking off. |
| `DEEPSEEK_API_KEY` | `/api/narrate` with DeepSeek. `DEEPSEEK_MODEL` overrides the model (default `deepseek-chat`). |
| `ANTHROPIC_API_KEY` | `/api/narrate` with Claude. `ANTS_MODEL` overrides the model (default `claude-haiku-5-5`). |
| `NARRATE_PROVIDER` | Optional: `gemini`, `deepseek` or `claude` to pick which goes first. Otherwise Gemini, then DeepSeek, then Claude, whichever are configured. If one fails the next is tried. |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | `/api/speak`: a designed voice instead of the phone's. `ELEVENLABS_MODEL` overrides the model (default `eleven_v4_turbo`; `eleven_turbo_v2_5` is deprecated). |

Voice: the browser's own voices, tuned in `web/voice.js` (pitch down, short phrases, breaths). Kokoro (an open-source voice model) is still in the code but only loads with `?lab=1` in the URL, because running a model on a phone makes the page lag. ElevenLabs works through `/api/speak` if keys are set.

Compare models on the same scenarios (keys from the environment): `GEMINI_API_KEY=... GEMINI_MODEL=... DEEPSEEK_API_KEY=... node scripts/compare_models.js`

Checks: `node scripts/test_narrate.js` (the narrate endpoint against a stubbed model), `node scripts/test_heat.mjs` (the heat maths), `node scripts/test_speak.js` (the voice endpoint against a stub).

`python3 -I scripts/check_segments.py` validates the segment files against the fact packs.

## Fact packs

Each pack keeps the source title, URL, revision id and licence. Wikipedia text is CC BY-SA 4.0, so anything adapted from it must credit Wikipedia contributors. Every pack starts with `"verified": false`; set it to `true` only after a human has checked the claims that the narration will use.

The narration layer should treat packs as the only source of fact. Anything the model adds beyond them is dream, and must be marked as dream.

## Next

1. Decide the narrator.
2. Write the one-sentence version and a style guide for the surreal voice.
3. Generate a first set of passages per stop and listen to them on the route.
4. Compare TTS voices.
