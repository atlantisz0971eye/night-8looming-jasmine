# Night, 8looming Jasmine

A tribute to David Lynch. Working name until 2026-10-17: ANTs.

A voice in your ear while you wander a city. It never stops talking, and it is not standing where you are: it sits at one of the hot spots around you, somewhere on the map, and talks from there. It does not walk, does not lead and sets no route: you may wander its way or not.

Open https://night-8looming-jasmine.vercel.app on a phone (GPS needs https), put headphones in, press START.

## How it works

- **One big map** (`web/map.js`): MapLibre (BSD) over OpenStreetMap vector tiles served free by OpenFreeMap, restyled in black, red and green. You are the green dot, the voice is the red VOICE marker. Named places are drawn from the tiles themselves: pubs and restaurants red, shops cream, landmarks green.
- **Heat** (`web/heat.js`, `web/tiles.js`): how much around you is worth talking about. The named places in the tiles are read in the page (no server, no key); each class has a weight (a history board or museum 6, a pub 2, a shop 0.3), faded to nothing at 150 m, de-duplicated, smoothed over time, with hysteresis so GPS jitter cannot flip the level. Cold below 2, warm 2 to 5, hot 5 and up (adjustable in the menu). The HEAT button draws the same weights as a glow.
- **Where the voice is** (`web/guide.js`): she has her own position. From the hot spots 60 to 600 m from you, a few candidates are picked (c1..c5, spread out, best first, and nearer counts for much more than farther). She sits at one of them at once, with no walking. The model may move her to another spot when what there is to say here is said; if you wander more than 750 m from her she settles somewhere nearer you. The model chooses the place; the coordinates always come from our data.
- **One voice** (`web/engine.js`, `api/narrate.js`): a single stream of sentences. While one stretch is being spoken the next is requested, and each carries on from what was said (the model is given the last sentences and a one-line "thread" it wrote itself). The same answer says where she is now (`go_to`: `keep`, which is the usual answer, or a candidate id). Heat is just one input among others; it does not switch the voice into other modes. She never asks you to come and never gives directions. When you are moved far away or wander off, what is queued is dropped and asked for again.
- **Honesty**: any specific fact must come from the places data (Wikipedia and OpenStreetMap, near where she stands); what the model invents it says is its own. Places of worship, memorials and graveyards are treated with respect; schools, nurseries and clinics are never talked about.
- **No Google.** Google Maps and Places are deliberately not used: their terms keep Google's content inside Google's own maps.

## Testing without walking

With "Fake my position" ticked (the default), the FLY button is on and tapping the map moves you there, anywhere in the world. A move over 300 m counts as a teleport: she settles at a hot spot near the new place. The GPS button takes you back to your real position and turns fake position off; FLY switches back. VOICE shows both of you; ME goes to you.

The box at the bottom can be hidden (HIDE, or the switch in MENU): a small bar stays with start / shut up and a way back. The choice is remembered.

## Run it

```
ANTS_ACCESS_CODE=test node scripts/dev_server.js    # http://127.0.0.1:8765/
```

Plain HTML and JS, no build step. `scripts/build_deploy.sh` assembles the git-ignored `deploy/` folder; then `cd deploy && npx vercel deploy --prod --yes`. Deployed at https://night-8looming-jasmine.vercel.app (Vercel project `night-8looming-jasmine`).

### Optional services (Vercel environment variables, never committed)

Without any of these the page still works: it uses the phone's own voice and a few offline lines, and the placing can still be tried (offline she simply sits at the hottest place).

| Variable | Switches on |
|---|---|
| `ANTS_ACCESS_CODE` | Required for everything below. The paid endpoints are public URLs, so they check this code (typed into the menu). Unset = all paid features off. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | `/api/narrate` with Gemini. `GEMINI_MODEL` is the exact model id from Google AI Studio. Optional `GEMINI_THINKING_BUDGET=0` if the model allows turning thinking off. |
| `DEEPSEEK_API_KEY` | `/api/narrate` with DeepSeek. `DEEPSEEK_MODEL` overrides the model (default `deepseek-chat`). |
| `ANTHROPIC_API_KEY` | `/api/narrate` with Claude. `ANTS_MODEL` overrides the model (default `claude-haiku-5-5`). |
| `NARRATE_PROVIDER` | Optional: `gemini`, `deepseek` or `claude` to go first. Otherwise Gemini, then DeepSeek, then Claude, whichever are configured. If one fails the next is tried. |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | `/api/speak`: a real voice instead of the phone's. The key starts with `sk_`; the voice id is about 20 characters, from My Voices. `ELEVENLABS_MODEL` overrides the model (default `eleven_v4_turbo`). Each sentence is sent with its neighbours so the voice carries on. |

Cost: the voice is nearly all of it. About 750 characters per minute of speech, so roughly 45,000 characters an hour: at $0.04 per 1,000 characters that is about $1.8 an hour of walking.

## Checks

`node scripts/test_heat.mjs` (heat maths), `node scripts/test_guide.mjs` (candidates, where she sits), `node scripts/test_narrate.js` (the narrate endpoint against a stubbed model), `node scripts/test_speak.js` (the voice endpoint against a stub).

Compare models on the same situations (they are checked for leading, directions, greeting again and moving at the wrong time) (keys from the environment): `GEMINI_API_KEY=... GEMINI_MODEL=... DEEPSEEK_API_KEY=... node scripts/compare_models.js`

## Credits

Map and places: OpenStreetMap contributors (ODbL). Tiles: OpenFreeMap, OpenMapTiles. Facts: Wikipedia contributors (CC BY-SA). Weather: Open-Meteo.
