# Night, 8looming Jasmine

A tribute to David Lynch. Working name until 2026-10-17: ANTs.

A voice in your ear while you wander a city. Her name is Yasmine (the Arabic form of Jasmine; a nod to fakemink). She never stops talking, and she is not standing where you are: she drifts around the neighbourhood on her own, a few hundred metres at most, naming the places she passes, and the map follows her words. She does not lead and sets no route: you may wander her way or not, and if you stand still she keeps moving.

Open https://night-8looming-jasmine.vercel.app on a phone (GPS needs https), put headphones in, press START.

## Manifesto

The first thing on opening is a short manifesto (80 words, in `web/index.html`; ENTER closes it, MENU brings it back): the listener as an ant leaving traces that the machines rank and sell back; the reverse experiment, where she tells the streets as a dream; a feed collages what you filter out, a dream is what remains when the filter sleeps; after Dalí, for David Lynch. It condenses the Field Collective proposal.

## How it works

- **One big map** (`web/map.js`): MapLibre (BSD) over OpenStreetMap vector tiles served free by OpenFreeMap, restyled in black, red and green. You are the green dot, Yasmine is the red YASMINE marker with a faint dotted trail behind her. Named places are drawn from the tiles themselves: pubs and restaurants red, shops cream, landmarks green.
- **Heat** (`web/heat.js`, `web/tiles.js`): how much around you is worth talking about. The named places in the tiles are read in the page (no server, no key); each class has a weight (a history board or museum 6, a pub 2, a shop 0.3), faded to nothing at 150 m, de-duplicated, smoothed over time, with hysteresis so GPS jitter cannot flip the level. Cold below 2, warm 2 to 5, hot 5 and up (adjustable in the menu). The HEAT button draws the same weights as a glow.
- **Where Yasmine is** (`web/guide.js`, `web/trace.js`): she starts at one of a few hot spots 60 to 600 m from you (candidates c1..c5, spread out, best first, nearer counts for much more), and then her **trajectory is read back out of her sentences**: the prompt asks her to say the name of each place she passes, exactly as written in the data, and as each sentence begins the page finds those names among the places on the map and they join her path in the order they are named. She does not fly to them: her speed is shaped (`web/motion.js`). It never exceeds 3 m/s (a brisk walk), it changes by at most 0.4 m/s each second so it only eases up and down, it rises when she is further behind her words and falls smoothly to a stop at the last place, and she cuts the corner at each place a little. A name more than 220 m from the one before is not followed, and if she falls more than 150 m behind her own words the places in between are dropped and she heads for the latest. So the map follows what she says, a few seconds behind, and she keeps moving when you stand still. If you wander more than 750 m from her she settles somewhere nearer you. The model chooses where a stretch starts (`go_to`); the coordinates always come from our data; a name that matches no place on the map moves nobody.
- **One voice** (`web/engine.js`, `api/narrate.js`): a single stream of sentences. While one stretch is being spoken the next is requested, and each carries on from what was said (the model is given the last sentences and a one-line "thread" it wrote itself). The same answer says where she is now (`go_to`: `keep`, which is the usual answer, or a candidate id). Heat is just one input among others; it does not switch the voice into other modes. She never asks you to come and never gives directions, and she names only places that are in the data. When you are moved far away or wander off, what is queued is dropped and asked for again.
- **Honesty**: any specific fact must come from the places data (Wikipedia and OpenStreetMap, near where she stands); what the model invents it says is its own. Places of worship, memorials and graveyards are treated with respect; schools, nurseries and clinics are never talked about.
- **No Google.** Google Maps and Places are deliberately not used: their terms keep Google's content inside Google's own maps.

## The world around

So that she has more to draw on than the streets, the page asks `/api/world` (`api/world.js`) what the world is like where you are, and gives it to the model as colour: a little at a time, never a bulletin. All free, no keys:

- **Weather and light** (Open-Meteo): conditions, temperature and how it feels, wind, gusts, humidity, visibility, UV, whether rain is coming or going in the next few hours, sunrise and sunset, and the phase of the light (night, first light, early light, full daylight, golden hour, dusk) with minutes to sunset.
- **Air** (Open-Meteo): a plain word from the European index.
- **The moon** and the **season** (worked out in `api/world.js`, good to about a day): phase, how much is lit, days to full; the season for your hemisphere and the next equinox or solstice.
- **Important dates**: public holidays today, tomorrow and in the next 90 days (Nager.Date); observances for the day and a few things that happened on this day in history (Wikipedia, CC BY-SA), with anything about deaths, attacks, war, disasters and the like left out.
- **The name of the neighbourhood** (OpenStreetMap Nominatim).

Privacy: your position is rounded to about a kilometre before anything is asked of anyone, the questions come from our server, not from your phone, and answers are cached for ten minutes. If a source is down the rest still comes through, and the date still works from the clock.

## The blues

A twelve-bar blues plays quietly under her voice, forever (`web/blues.js`, [Tone.js](https://tonejs.github.io/) from a CDN, made in the phone, no files). It starts with the tap on START and stops with SHUT UP; the menu has a switch to leave it out. It is arranged from the world:

- **Heat** decides who is in the room, continuously from the smoothed heat score: a walking bass alone and a few lead notes in a cold place; brushes and hat, then kick and piano as it warms; a busier lead, wider piano voicings and a second voice answering it an octave up when it is hot.
- **Weather and light** decide the colour: rain slows it, makes it minor and lays rain under it; wind blows through it (gusts); a clear day is major and bright; night is slow, thin and dark; cold dulls it; the key changes with the day.
- **Form**: choruses come round as head, solo, piano swell, a breath. Within a chorus the lead plays an AAB form (one lick for four bars, the same again, a new one) and leaves the second half of each lick to the band; the last bar has a fill.
- **It keeps itself alive**: phones shut web audio when the screen locks or another sound takes over, so every four seconds (and when the page comes back) a watchdog wakes the audio, restarts the transport, and restarts the clock if it has stopped ticking.

The choices are plain functions (`moodFrom`, `layersFor`, `planBar`) tested without audio.

## Kept light for phones

Phones kill a tab that eats too much memory or CPU (the page freezes, then reloads). So: the map draws at most 1.5x pixels and keeps few tiles (`maxTileCacheSize` 40); the decoded place tiles keep the newest 24; Yasmine's pin is moved ten times a second, not twenty; the map's follow only refits when a marker is past half the padding (the fit leaves the full padding, so it cannot refit forever); the band asks the audio clock for a longer look-ahead, the rain and wind noise sources only run while there is rain or wind, the reverb is short, and the watchdog restarts the clock at most once in half a minute.

## The Quiet Garden (prototype)

`web/garden.html` (menu: THE QUIET GARDEN) is Yasmine's inner garden drawn as a dot matrix, driven by a **simulated walk** over the real map: she walks between real places (the best hot spot she has not visited, at 1.4 m/s) and, every simulated 10 seconds, a synthetic sensor model (`web/simsense.js`: no camera or microphone, constants are hypotheses) turns the places around her into the 11 vision and hearing features of the spec. From there it is the real chain (`web/affect.js`): rolling baselines and z-deviations, fast arousal, appraisal (novelty, pleasantness, need relevance, coping), PAD mood with a half-life, five needs (stimulation, calm, orientation, moisture, nutrients), requests only a person can answer, one memory row per window with provenance `simulated`, and a rule-based "dream" every 30 windows that cites the rows it stands on. `web/gardenmap.js` maps mood and needs to the picture: rain and lightning from low pleasure and high arousal, flowers from pleasure, wind from arousal, plant height from moisture and nutrients, brightness from the sense of control, a thirst or hunger glyph when a need is open; each remembered moment seeds a plant coloured by its mood quadrant. WATER and FEED buttons stand in for the person who answers her (five each); answering lifts her mood a little, a denied request lowers it. EXPORT CSV downloads the whole run as the memory matrix. **The memory matrix** (`web/matrix.js`, panel under the garden, MATRIX button to hide it): one column per 10-second window, one row per variable, grouped vision, hearing, appraisal, mood, needs. Features show as deviations from their baseline (green above, red below, black at rest) or as raw values; needs show against their set-point; a strip on top names the place she was in and marks asks, answers, denials and dreams. Hover a column to read it, click to pin it (the map then shows where it was); choose the last 60, 120, 240 or all windows (binned when they outnumber the pixels). **Slowing her down**: TIME runs from x1 (real time, one window every ten seconds) to x400, the default is x10; PACE sets her walking speed (0.8, 1.4 or 2 m/s); her marker glides between windows instead of jumping; PAUSE then STEP moves one window at a time. The mood half-life is 3 minutes for the demo (the spec says 15). Run it: `node scripts/dev_server.js`, open `/web/garden.html`. `node scripts/test_affect.mjs` checks the chain.

## The learning mind (step 1, not yet on the page)

`web/learn.js` is a small mind that actually learns, on the CPU, with no GPU and no model files: a **Predictor** that guesses the next sensory features (its miss is her surprise), a **Growing Neural Gas** that grows concepts (nodes) and associations (edges) from what she meets together with the facts she knows about the place (text turned into vectors by hashed words and letter triples, no model), a **Knowledge** store that counts only new facts, **Dynamics** that turn the state of the learning into affect (valence = learning progress, arousal = size of the surprise, dominance = predicting better than usual, hunger = a stalled intake of facts), a spring **layout** so the graph can be drawn on a canvas, and **dream()**, which imagines points between two linked concepts (marked `inferred`) and learns a little from them (generative replay). `node scripts/test_learn.mjs` checks it. It is meant to replace the hand-written pleasantness weights in `affect.js`, and the canvas is meant to draw its graph.

## Her grievances

Yasmine is a little sour and likes a petty grievance, but none of it is made up. `/api/grumbles` (`api/grumbles.js`) reads what the city's machinery is really complaining about near you, live, from TfL Open Data (London only, no key): Tube and rail lines that are not running as they should at the stations around you, and roadworks within about 900 m. The page passes them to the model as `grumbles`; her character says she may grumble only from those, in her own words, never adds a cause, time or number, and has nothing to grumble about when the list is empty. She never complains about people or ranks neighbourhoods. There is no setting for it. Powered by TfL Open Data.

## The map: the whole Earth, and keeping you both in view

The map is a globe when zoomed out (MapLibre 5 globe projection, borders and country and city names at low zoom); the WORLD button zooms out to the whole Earth. After GPS (or ME, or YASMINE) the map follows: every moment it checks that you and Yasmine are both on screen, with room for the info box, and only when one of you is about to leave it does it move and zoom to fit you both. Dragging the map stops following; ME, YASMINE or GPS start it again.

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

`node scripts/test_heat.mjs` (heat maths), `node scripts/test_guide.mjs` (candidates, where she sits), `node scripts/test_trace.mjs` (reading places out of her sentences), `node scripts/test_motion.mjs` (her speed: never above the cap, never a jump, slows to stop), `node scripts/test_world.js` (the moon against known full and new moons, the light, rain coming, history filtering, partial failures, rounding of positions), `node scripts/test_learn.mjs` (the learning mind), `node scripts/test_matrix.mjs` (matrix colours, columns, hit testing), `node scripts/test_affect.mjs` (baselines, appraisal, mood, needs, requests, memory, simulated senses, the walker, the garden mapping), `node scripts/test_blues.mjs` (the band's choices), `node scripts/test_grumbles.js` (the live grumbles, filtered), `node scripts/test_narrate.js` (the narrate endpoint against a stubbed model), `node scripts/test_speak.js` (the voice endpoint against a stub).

Compare models on the same situations (they are checked for leading, directions, greeting again, moving at the wrong time, and naming too few places for the map to follow) (keys from the environment): `GEMINI_API_KEY=... GEMINI_MODEL=... DEEPSEEK_API_KEY=... node scripts/compare_models.js`

## Credits

Map and places: OpenStreetMap contributors (ODbL). Tiles: OpenFreeMap, OpenMapTiles. Facts: Wikipedia contributors (CC BY-SA). Weather and air: Open-Meteo. Holidays: Nager.Date. Place names: Nominatim. Delays and roadworks: Powered by TfL Open Data.
