// Night, 8looming Jasmine: the page.
// One big map. You are the green dot. Jasmine is the red marker: she drifts around the neighbourhood as she talks, and the
// places she names in her sentences are where the marker goes, so her trajectory is read back out of her words and she
// keeps moving even when you stand still. Her speed is shaped (motion.js): she never flies and never lurches. She does not lead and sets no route. Position comes from GPS, or from
// tapping the map in fly mode.
import { Voice, pickVoice } from './voice.js';
import { Engine } from './engine.js';
import { paidHeaders } from './visitor.js';
import { createMap } from './map.js';
import { HeatTracker, DEFAULT_THRESHOLDS, CLASS_WEIGHT, distanceM } from './heat.js';
import { poisAround } from './tiles.js';
import { Narrator, pickCandidates, where, bearingDeg, compass } from './guide.js';
import { indexPlaces, waypointsFor, norm } from './trace.js';
import { Glider } from './motion.js';
import { Blues, moodFrom } from './blues.js';

const $ = (id) => document.getElementById(id);
const dist = (a, b) => distanceM(a.lat, a.lon, b.lat, b.lon);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const JUMP_M = 300; // a move this big is a teleport, not a step: she settles near you again
const RELOCK_MS = 20000; // at least this long between two times she is moved because you wandered off
const POI_RADIUS_M = 650; // how much of the surroundings is read from the tiles
const LEVEL_WORD = { cold: 'COLD', warm: 'WARM', hot: 'HOT' };

// Places the voice should leave alone: anywhere children or patients are the point.
const SKIP = /kindergarten|school|nursery|doctors|clinic|hospital|dentist|childcare|social facility|vape|e-cigarette|bookmaker|beauty|medispa|academy/i;

const state = {
  position: null, // you
  lastPosAt: 0,
  heading: null, // degrees, from your last real movement
  moving: 'unknown',
  started: false,
  watchId: null,
  health: { unlocked: false, model: false, tts: false },
  heat: new HeatTracker(),
  heatSeq: 0,
  heatAt: 0,
  pois: [], // named places from the tiles around you
  narrator: new Narrator(),
  placeIndex: new Map(), // names of the places around you, to read her trajectory out of her sentences
  trail: [], // where she has been, [lon, lat], oldest first
  glider: new Glider(), // her movement: a speed that eases up and down along the places she has named
  motionAt: 0,
  needLock: false, // she should settle at a hot spot as soon as the places around you are known
  lastRelock: 0,
  atNarrator: { pos: null, places: [], at: 0, busy: false }, // facts about where she is
  world: null, // weather, light, season, moon and dates, from /api/world
  worldFetch: { pos: null, at: 0, busy: false },
  grumbles: [], // what the city is really grumbling about near here (TfL), from /api/grumbles
  grumbleFetch: { pos: null, at: 0 },
  follow: false,
  fly: true, // tap the map to teleport (only while the position is faked)
  heatShow: null, // null = auto (on while flying), true/false = chosen with the HEAT button
  map: null,
};

function log(msg) {
  $('log').textContent = `${new Date().toLocaleTimeString()}  ${msg}\n` + $('log').textContent.slice(0, 4000);
}

// The hour where you are (from the place's own clock when we have it, else this device's).
function timeOfDay() {
  const local = state.world && state.world.time && state.world.time.local;
  const h = local ? Number(local.slice(11, 13)) : new Date().getHours();
  return h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night';
}

// One plain line about the world, for the menu.
function worldLine(w) {
  if (!w) return 'World: not read yet.';
  const bits = [];
  const area = w.place && (w.place.area || w.place.city);
  if (area) bits.push(area + (w.place.district ? `, ${w.place.district}` : ''));
  if (w.weather) bits.push(`${w.weather.summary} ${w.weather.temp_c}° (feels ${w.weather.feels_like_c}°), ${w.weather.wind}${w.weather.outlook ? '; ' + w.weather.outlook : ''}`);
  if (w.light) bits.push(w.light.phase + (w.light.minutes_to_sunset ? ` (${w.light.minutes_to_sunset} min to sunset)` : ''));
  if (w.air && w.air.quality) bits.push(`air ${w.air.quality}`);
  if (w.moon) bits.push(`${w.moon.phase} ${w.moon.illumination_pct}%`);
  if (w.time) bits.push(`${w.time.weekday} ${w.time.date}, ${w.time.season}`);
  const c = w.calendar || {};
  if (c.today && c.today.length) bits.push(`today: ${c.today.join(', ')}`);
  else if (c.tomorrow && c.tomorrow.length) bits.push(`tomorrow: ${c.tomorrow.join(', ')}`);
  else if (c.upcoming && c.upcoming[0]) bits.push(`${c.upcoming[0].name} in ${c.upcoming[0].in_days} days`);
  if (c.on_this_day && c.on_this_day[0]) bits.push(`${c.on_this_day[0].year}: ${c.on_this_day[0].text.slice(0, 70)}...`);
  return 'World: ' + bits.join(' · ');
}

// Weather, light, season, moon and dates for where you are. About a kilometre's precision, never more.
function refreshWorld(pos) {
  const f = state.worldFetch;
  const moved = f.pos ? dist(pos, f.pos) > 3000 : true;
  if (f.busy) return f.promise; // already on its way: whoever asks can wait for the same answer
  if (!moved && Date.now() - f.at < 15 * 60000) return Promise.resolve();
  f.busy = true;
  f.at = Date.now();
  f.pos = { lat: pos.lat, lon: pos.lon };
  f.promise = readWorld(pos).finally(() => {
    f.busy = false;
  });
  return f.promise;
}

async function readWorld(pos) {
  try {
    const r = await fetch(`/api/world?lat=${pos.lat.toFixed(2)}&lon=${pos.lon.toFixed(2)}`);
    if (!r.ok) throw new Error(`world ${r.status}`);
    state.world = await r.json();
    $('world-note').textContent = worldLine(state.world);
    log(`world read: ${Object.entries(state.world.sources || {}).filter(([, ok]) => ok).map(([k]) => k).join(', ') || 'nothing'}`);
  } catch (e) {
    log(`world unavailable: ${e.message}`);
  }
}

// Delays and roadworks near here, live. Refreshed every few minutes or when you have moved a good way.
async function refreshGrumbles(pos) {
  const f = state.grumbleFetch;
  if (f.pos && dist(pos, f.pos) < 800 && Date.now() - f.at < 4 * 60000) return;
  f.at = Date.now();
  f.pos = { lat: pos.lat, lon: pos.lon };
  try {
    const r = await fetch(`/api/grumbles?lat=${pos.lat.toFixed(3)}&lon=${pos.lon.toFixed(3)}`);
    if (!r.ok) throw new Error(`grumbles ${r.status}`);
    state.grumbles = (await r.json()).grumbles || [];
    log(`grumbles: ${state.grumbles.length}`);
  } catch (e) {
    state.grumbles = [];
    log(`grumbles unavailable: ${e.message}`);
  }
}

// The blues under her voice. It starts with the tap on START (browsers need that) and follows the weather,
// the light and the heat.
const blues = new Blues();
function bluesMood() {
  const w = state.world || {};
  const day = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 864e5);
  return moodFrom({
    weather: w.weather && w.weather.summary, raining: w.weather && w.weather.raining_now, light: w.light && w.light.phase,
    heat: state.heat.level, heat_score: state.heat.smoothed, temp_c: w.weather && w.weather.temp_c,
    wind_kmh: w.weather && (w.weather.gusts_kmh ?? w.weather.wind_kmh), day,
  });
}
function startBlues() {
  if (!$('blues').checked) return;
  blues.setMood(bluesMood());
  blues.start().then(() => log(blues.error ? `blues unavailable: ${blues.error.message}` : 'blues on'));
}

const getCode = () => $('code').value.trim();

// ---- the voice and the engine ----

const voice = new Voice({ getCode });
voice.onWarn = (m) => log(m);

const engine = new Engine({
  voice,
  getCode,
  hooks: { log, getContext, applyGo, onSentence },
});

async function refreshHealth() {
  try {
    state.health = await (await fetch('/api/health', { headers: paidHeaders(getCode()) })).json();
  } catch {
    state.health = { unlocked: false, model: false, tts: false };
  }
  voice.setRemote(state.health.tts);
  engine.useModel = state.health.model;
  const chip = (label, on) => `<span class="chip ${on ? 'on' : ''}">${label} ${on ? 'ON' : 'OFF'}</span>`;
  $('chips').innerHTML = chip('MODEL', state.health.model) + chip('REAL VOICE', state.health.tts);
}

function loadVoices() {
  const select = $('voice');
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'));
  if (!voices.length) return;
  select.innerHTML = '';
  voices.forEach((v, i) => select.add(new Option(`${v.name} (${v.lang})`, i)));
  select.value = Math.max(0, voices.indexOf(pickVoice(voices)));
  voice.setVoice(voices[select.value]);
  select.onchange = () => voice.setVoice(voices[select.value]);
}

// ---- what the model is told ----

function narratorContext() {
  const nar = state.narrator;
  const l = state.position;
  if (!nar.pos || !l) return { at: null };
  const w = where(l, nar.pos);
  return { at: nar.place ? nar.place.name : null, distance_to_listener_m: w.distance_m, direction_from_listener: w.direction };
}

// The places where she is: names from the tiles, with facts from Wikipedia and OpenStreetMap where we have them.
function atNarratorContext() {
  const p = state.narrator.pos;
  if (!p) return [];
  const byName = new Map();
  state.pois
    .filter((x) => x.name && dist(p, x) <= 90 && !SKIP.test(x.name))
    .sort((a, b) => dist(p, a) - dist(p, b))
    .slice(0, 6)
    .forEach((x) => byName.set(x.name.toLowerCase(), { name: x.name, kind: (x.subclass || x.class).replace(/_/g, ' '), facts: [] }));
  for (const a of state.atNarrator.places) {
    const e = byName.get(a.name.toLowerCase());
    if (e) e.facts = a.facts;
    else byName.set(a.name.toLowerCase(), { name: a.name, kind: a.kind, facts: a.facts });
  }
  return [...byName.values()].sort((a, b) => b.facts.length - a.facts.length).slice(0, 4);
}

// Named places near you or near her, best first, for her to drift through and name.
function placesAround() {
  const l = state.position;
  if (!l) return [];
  const p = state.narrator.pos || l;
  const scored = [];
  for (const x of state.pois) {
    const w = CLASS_WEIGHT[x.class];
    if (!w || !x.name || SKIP.test(x.name)) continue;
    const d = Math.min(dist(l, x), dist(p, x));
    if (d <= 350) scored.push({ x, v: w * (1 - d / 350) });
  }
  scored.sort((a, b) => b.v - a.v);
  const seen = new Set();
  const out = [];
  for (const { x } of scored) {
    const k = x.name.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ name: x.name, kind: (x.subclass || x.class).replace(/_/g, ' '), distance_m: Math.round(dist(l, x)), direction: compass(bearingDeg(l, x)) });
    if (out.length >= 28) break;
  }
  return out;
}

function getContext() {
  const l = state.position;
  const wx = state.world && state.world.weather;
  const ctx = { time_of_day: timeOfDay(), weather: wx ? `${wx.summary}, ${wx.temp_c} degrees` : 'unknown', world: state.world || null, grumbles: state.grumbles };
  if (!l) {
    return { ...ctx, listener: { heat_level: 'cold', heat_score: 0, around: [], moving: 'unknown' }, narrator: { at: null }, candidates: [], places_around: [], at_narrator: [] };
  }
  ctx.listener = {
    heat_level: state.heat.level,
    heat_score: Math.round(state.heat.smoothed * 10) / 10,
    around: state.heat.items.slice(0, 4).map((i) => i.name),
    moving: state.moving,
  };
  ctx.narrator = narratorContext();
  ctx.candidates = pickCandidates(l, state.pois);
  ctx.places_around = placesAround();
  ctx.at_narrator = atNarratorContext();
  return ctx;
}

// ---- where Jasmine is ----

function pushTrail(pos) {
  const last = state.trail[state.trail.length - 1];
  if (last && Math.abs(last[0] - pos.lon) < 1e-6 && Math.abs(last[1] - pos.lat) < 1e-6) return;
  state.trail.push([pos.lon, pos.lat]);
  if (state.trail.length > 14) state.trail.shift();
  if (state.map) state.map.setTrail(state.trail);
}

function clearTrail() {
  state.trail = [];
  if (state.map) state.map.setTrail([]);
}

// She has just passed a place she named: that is where she is now, and the trail marks it.
function passed(place) {
  const nar = state.narrator;
  nar.place = { id: 'named', key: norm(place.name), keys: [norm(place.name)], name: place.name };
  pushTrail(place);
  state.atNarrator.at = 0;
  refreshAtNarrator();
  renderWhere();
}

// Move her a little, many times a second. The speed is shaped (see motion.js), so she never flies or lurches
// however far apart the places in her sentences are.
function moveVoice() {
  const nar = state.narrator;
  const g = state.glider;
  const now = performance.now();
  const dt = Math.min(0.25, (now - (state.motionAt || now)) / 1000);
  state.motionAt = now;
  if (!nar.pos || !g.pos || !dt) return;
  const places = g.step(dt);
  nar.pos = { lat: g.pos.lat, lon: g.pos.lon };
  if (g.queue.length || places.length) syncVoicePin();
  places.forEach(passed);
}

// Where she is is where her glider is.
function placeVoice(pos) {
  state.glider.setPosition(pos);
  state.narrator.pos = { lat: pos.lat, lon: pos.lon };
}

// Read her trajectory out of what she has just started to say: the places it names join her path.
function followWords(text) {
  const nar = state.narrator;
  const l = state.position;
  if (!l || !nar.pos) return;
  const g = state.glider;
  const tail = g.queue[g.queue.length - 1] || nar.pos; // new places are measured from the end of her path
  const way = waypointsFor(text, state.placeIndex, { from: tail, around: l });
  if (!way.length) return;
  if (!state.trail.length) pushTrail(nar.pos);
  way.forEach((w) => g.push(w));
  if (g.catchUp()) log('Jasmine skips ahead: she was too far behind her own words');
}

// Put her at the hottest spot near you (or beside you when there is none). She is simply there.
function lockVoice(why) {
  const l = state.position;
  if (!l) return;
  const best = pickCandidates(l, state.pois)[0];
  if (best) {
    state.narrator.moveTo(best);
    placeVoice(best);
    pushTrail(best);
    log(`Jasmine settles at ${best.name} (${best.distance_m} m ${best.direction} of you): ${why}`);
  } else {
    state.narrator.beside(l, state.heading, 30);
    placeVoice(state.narrator.pos);
    log(`nothing hot near you: Jasmine stays beside you (${why})`);
  }
  state.atNarrator.at = 0;
  syncVoicePin();
  refreshAtNarrator();
}

// The model said where she starts this stretch: stay, or settle at one of the spots it was offered.
function applyGo(go, candidates) {
  if (!state.position || !state.narrator.pos || go === 'keep') return;
  const c = candidates.find((x) => x.id === go);
  if (!c) return;
  // she does not jump there: it joins her path, like any place she names
  state.glider.push({ name: c.name, lat: c.lat, lon: c.lon });
  log(`Jasmine drifts towards ${c.name} (${c.distance_m} m ${c.direction} of you)`);
}

function onSentence(text) {
  $('line').textContent = text;
  followWords(text);
  renderWhere();
}

// Facts about the place where she is, from the server, when she has moved.
async function refreshAtNarrator() {
  const p = state.narrator.pos;
  const a = state.atNarrator;
  if (!p || a.busy || Date.now() - a.at < 15000) return;
  if (a.pos && dist(p, a.pos) < 60) return;
  a.busy = true;
  a.at = Date.now();
  a.pos = { lat: p.lat, lon: p.lon };
  try {
    const data = await (await fetch(`/api/nearby?lat=${p.lat}&lon=${p.lon}&radius=120`)).json();
    a.places = (data.places || []).filter((x) => !SKIP.test(x.name) && !SKIP.test(x.kind || '')).map((x) => ({ name: x.name, kind: x.kind, facts: x.facts || [] }));
    log(`facts where she is: ${a.places.length} places`);
  } catch (e) {
    log(`facts failed: ${e.message}`);
  }
  a.busy = false;
}

function syncVoicePin() {
  const nar = state.narrator;
  if (state.map && nar.pos) state.map.setNarrator(nar.pos, Boolean(nar.place));
}

function renderWhere() {
  const el = $('where-she');
  const nar = state.narrator;
  if (!state.started) {
    el.textContent = 'Press START. Jasmine will find you.';
    return;
  }
  if (!nar.pos || !state.position) {
    el.textContent = 'Finding you...';
    return;
  }
  const w = where(state.position, nar.pos);
  const away = w.distance_m < 40 ? 'right here' : `${w.distance_m} m ${w.direction} of you`;
  el.textContent = nar.place ? `Jasmine is at ${nar.place.name}, ${away}` : `Jasmine is ${away}`;
}

// Once a second: if you have wandered far from her she settles somewhere nearer you.
function tick() {
  const nar = state.narrator;
  if (!state.started || !state.position || !nar.pos) return;
  if (nar.isFar(state.position) && Date.now() - state.lastRelock > RELOCK_MS) {
    state.lastRelock = Date.now();
    lockVoice('you wandered off');
    engine.interrupt('you wandered off');
  }
  renderWhere();
}

// ---- heat ----

function renderHeat(r) {
  $('voice-block').dataset.heat = r.level;
  const near = r.items.slice(0, 3).map((i) => i.name).join(', ');
  $('heat').textContent = `HEAT ${LEVEL_WORD[r.level]} ${r.score.toFixed(1)}${near ? '  /  ' + near.toUpperCase() : ''}`;
}

// Read the places around a position from the tiles and work out how hot it is.
async function updateHeat(pos, jumped) {
  if (!jumped && Date.now() - state.heatAt < 1500) return;
  state.heatAt = Date.now();
  const seq = ++state.heatSeq;
  let pois;
  try {
    pois = await poisAround(pos.lon, pos.lat, POI_RADIUS_M);
  } catch (e) {
    $('heat').textContent = 'HEAT ?  (the map tiles could not be read)';
    log(`heat: ${e.message}`);
    return;
  }
  if (seq !== state.heatSeq) return; // a newer position got here first
  state.pois = pois;
  state.placeIndex = indexPlaces(pois.filter((p) => !SKIP.test(p.name)));
  if (state.needLock && state.started) {
    state.needLock = false;
    lockVoice('first look at the places around you');
  }
  renderHeat(state.heat.update(pos, pois.filter((p) => !SKIP.test(p.name) && !SKIP.test(p.class)), { jumped }));
}

// ---- position ----

// With follow on, keep you and Jasmine both on screen: the map moves only when one of you is about to leave it.
let lastFrame = 0;
function frameBoth(force = false) {
  if (!state.follow || !state.map || !state.position) return;
  const now = Date.now();
  if (!force && now - lastFrame < 1200) return;
  const points = [state.position];
  if (state.started && state.narrator.pos) points.push(state.narrator.pos);
  const sheet = $('voice-block');
  const bottom = (sheet && !sheet.hidden && sheet.offsetHeight ? sheet.offsetHeight : 70) + 30;
  if (state.map.keepInView(points, { bottom }, force)) lastFrame = now;
}

function onPosition(pos) {
  const prev = state.position;
  const now = Date.now();
  const jumped = !prev || dist(pos, prev) > JUMP_M;
  if (prev && !jumped) {
    const d = dist(pos, prev);
    const dt = (now - state.lastPosAt) / 1000;
    if (d > 8) state.heading = bearingDeg(prev, pos);
    if (dt > 0) state.moving = d / dt > 0.5 ? 'walking' : 'still';
  } else {
    state.moving = 'unknown';
  }
  state.position = pos;
  state.lastPosAt = now;
  if (state.map) {
    state.map.setMe(pos);
    frameBoth();
  }
  updateHeat(pos, jumped);
  if (state.started) {
    refreshWorld(pos);
    refreshGrumbles(pos);
    const had = Boolean(state.narrator.pos);
    if (jumped || !had) {
      // first fix, or you were moved far: she is beside you until the places here are known, then she settles
      clearTrail();
      state.narrator.beside(pos, state.heading, 30);
      placeVoice(state.narrator.pos);
      syncVoicePin();
      // the places around you are already known unless you were moved far: settle now, else when they are read
      if (!jumped && state.pois.length) lockVoice('start');
      else state.needLock = true;
      if (had) engine.interrupt('you were moved');
    }
  }
  renderWhere();
}

function startWatching() {
  if (state.watchId !== null) {
    navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
  }
  if ($('sim').checked) {
    $('gps-status').textContent = 'Faking position. Turn FLY on and tap the map.';
    return;
  }
  if (!('geolocation' in navigator)) {
    $('gps-status').textContent = 'No geolocation in this browser.';
    return;
  }
  $('gps-status').textContent = 'Waiting for GPS...';
  state.watchId = navigator.geolocation.watchPosition(
    (p) => {
      $('gps-status').textContent = `GPS accuracy ${Math.round(p.coords.accuracy)} m`;
      onPosition({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy });
    },
    (e) => {
      $('gps-status').textContent = `GPS error: ${e.message}`;
      log(`gps error ${e.code} ${e.message}`);
    },
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 }
  );
}

// ---- the map and its buttons ----

function setupMap() {
  try {
    state.map = createMap({ container: 'map' });
  } catch (e) {
    $('map').hidden = true;
    $('map-note').hidden = false;
    $('map-note').textContent = `The map could not start (${e.message}).`;
    log(`map failed: ${e.message}`);
    return;
  }
  const map = state.map;
  const note = (text) => {
    $('map-note').hidden = !text;
    $('map-note').textContent = text || '';
  };
  map.map.on('dragstart', () => (state.follow = false));
  map.map.on('error', (e) => log(`map: ${e.error && e.error.message}`));

  $('map-her').onclick = () => {
    if (!state.position) return note('No position yet.');
    note('');
    state.follow = true;
    frameBoth(true);
  };
  $('map-me').onclick = () => {
    if (!state.position) return note('No position yet.');
    note('');
    state.follow = true;
    map.flyTo(state.position);
  };
  $('map-world').onclick = () => {
    state.follow = false;
    map.world(state.position);
  };

  // GPS: go back to where you really are. Switches the fake position off, so real GPS takes over.
  $('map-gps').onclick = () => {
    if (!('geolocation' in navigator)) return note('This browser has no geolocation.');
    note('Finding you...');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        note('');
        const pos = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy };
        $('sim').checked = false;
        $('sim').onchange();
        log(`real position ${pos.lat.toFixed(5)}, ${pos.lon.toFixed(5)} (accuracy ${Math.round(pos.accuracy)} m)`);
        onPosition(pos);
        state.follow = true;
        if (state.started && state.narrator.pos) frameBoth(true);
        else map.flyTo(pos, 16);
      },
      (e) => {
        const why = e.code === 1 ? 'permission was denied. Allow location for this site in the browser settings.' : e.code === 3 ? 'it took too long.' : 'the position is not available.';
        note(`Could not get your real position: ${why}`);
        log(`gps button error ${e.code} ${e.message}`);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
  };

  // the heat glow: on while flying unless the HEAT button was used to choose
  const applyHeatVisible = () => {
    const on = state.heatShow === null ? $('sim').checked && state.fly : state.heatShow;
    $('map-heat').classList.toggle('on', on);
    $('map-heat').setAttribute('aria-pressed', String(on));
    map.setHeatVisible(on);
  };
  $('map-heat').onclick = () => {
    state.heatShow = !$('map-heat').classList.contains('on');
    applyHeatVisible();
  };

  // fly mode: with a faked position, tapping the map puts you there
  const syncFly = () => {
    const on = $('sim').checked && state.fly;
    $('map-fly').classList.toggle('on', on);
    $('map-fly').setAttribute('aria-pressed', String(on));
    $('map-fly').textContent = on ? 'FLY: ON' : 'FLY';
    map.setFlyCursor(on);
    applyHeatVisible();
  };
  state.syncFly = syncFly;
  // always available: from real GPS it switches to a faked position and turns flying on
  $('map-fly').onclick = () => {
    if (!$('sim').checked) {
      $('sim').checked = true;
      state.fly = true;
      $('sim').onchange();
      log('fly mode on: tap the map to move');
      return;
    }
    state.fly = !state.fly;
    syncFly();
  };
  map.map.on('click', (ev) => {
    if (!($('sim').checked && state.fly)) return;
    const pos = { lat: ev.lngLat.lat, lon: ev.lngLat.lng, accuracy: 5 };
    log(`flew to ${pos.lat.toFixed(5)}, ${pos.lon.toFixed(5)}`);
    state.follow = false;
    onPosition(pos);
  });
  syncFly();
}

// ---- settings ----

function setupHeatSettings() {
  let th = { ...DEFAULT_THRESHOLDS };
  try {
    const saved = JSON.parse(localStorage.getItem('ants_heat') || 'null');
    if (saved && saved.warm > 0 && saved.hot > saved.warm) th = saved;
  } catch {
    /* storage blocked or bad value */
  }
  $('th-warm').value = th.warm;
  $('th-hot').value = th.hot;
  state.heat.setThresholds(th);
  const apply = () => {
    const warm = Number($('th-warm').value);
    const hot = Number($('th-hot').value);
    if (!(warm > 0 && hot > warm)) {
      $('th-note').textContent = 'Hot has to be higher than warm, and both above 0.';
      return;
    }
    $('th-note').textContent = '';
    state.heat.setThresholds({ warm, hot });
    try { localStorage.setItem('ants_heat', JSON.stringify({ warm, hot })); } catch { /* storage blocked */ }
    if (state.position) updateHeat(state.position, true);
  };
  $('th-warm').onchange = apply;
  $('th-hot').onchange = apply;
  $('th-reset').onclick = () => {
    $('th-warm').value = DEFAULT_THRESHOLDS.warm;
    $('th-hot').value = DEFAULT_THRESHOLDS.hot;
    apply();
  };
}

function setVoiceState(text, talking) {
  $('voice-state').textContent = text;
  $('voice-block').classList.toggle('talking', talking);
  syncPill();
}

// A fresh start for the voice: she is beside you again and settles when the places around you are known.
function resetGuide() {
  state.glider = new Glider();
  clearTrail();
  state.narrator = new Narrator();
  state.atNarrator = { pos: null, places: [], at: 0, busy: false };
  if (state.started && state.position) {
    state.narrator.beside(state.position, state.heading, 30);
    placeVoice(state.narrator.pos);
    state.needLock = true;
    syncVoicePin();
  }
}

// ---- the info box: it can be hidden, and a small bar keeps start/shut up and a way back ----

function syncPill() {
  const running = state.started && engine.running;
  $('pill-state').textContent = !state.started ? 'ASLEEP' : running ? 'TALKING' : 'SHUT UP';
  $('pill').classList.toggle('talking', running);
  $('pill-main').textContent = !state.started ? 'START' : running ? 'SHUT UP' : 'TALK';
}

function setSheetHidden(hidden, remember = true) {
  $('voice-block').classList.toggle('is-hidden', hidden);
  $('pill').hidden = !hidden;
  document.body.classList.toggle('sheet-hidden', hidden);
  $('show-sheet').checked = !hidden;
  syncPill();
  if (remember) {
    try { localStorage.setItem('ants_sheet', hidden ? 'hidden' : 'shown'); } catch { /* storage blocked */ }
  }
}

function setupSheet() {
  let hidden = false;
  try {
    hidden = localStorage.getItem('ants_sheet') === 'hidden';
  } catch {
    /* storage blocked */
  }
  $('sheet-hide').onclick = () => setSheetHidden(true);
  $('pill-show').onclick = () => setSheetHidden(false);
  $('show-sheet').onchange = () => setSheetHidden(!$('show-sheet').checked);
  // the bar's main button does what START and SHUT UP do
  $('pill-main').onclick = () => (state.started ? $('hush').click() : $('start').click());
  setSheetHidden(hidden, false);
}

// ---- start ----

window.ants = { state, engine, voice, blues, // a handle for debugging from the browser console
  // when she goes quiet: ants.diag() says what the talking loop, the voice and the sound are doing
  diag: () => ({ engine: engine.status(), voiceRemote: voice.remote, voiceStalled: voice.stalled, speaking: speechSynthesis.speaking, pending: speechSynthesis.pending, paused: speechSynthesis.paused, audioContext: blues.T ? blues.T.getContext().state : 'not started', blues: blues.playing, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, log: document.getElementById('log').textContent.slice(0, 700) }) };

async function main() {
  setupMap();
  setupHeatSettings();
  try {
    $('code').value = localStorage.getItem('ants_code') || '';
  } catch {
    /* storage blocked */
  }
  await refreshHealth();
  if ('speechSynthesis' in window) {
    loadVoices();
    speechSynthesis.onvoiceschanged = loadVoices;
  }
  $('code').onchange = () => {
    try {
      localStorage.setItem('ants_code', getCode());
    } catch {
      /* storage blocked */
    }
    refreshHealth();
  };
  // the opening page: the manifesto, until ENTER (reachable again from the menu)
  const manifesto = $('manifesto');
  $('manifesto-enter').onclick = () => (manifesto.hidden = true);
  $('manifesto-open').onclick = () => {
    $('panel').hidden = true;
    $('menu').setAttribute('aria-expanded', 'false');
    manifesto.hidden = false;
  };
  setupSheet();
  $('menu').onclick = () => {
    $('panel').hidden = false;
    $('menu').setAttribute('aria-expanded', 'true');
  };
  $('panel-close').onclick = () => {
    $('panel').hidden = true;
    $('menu').setAttribute('aria-expanded', 'false');
  };
  $('start').onclick = async () => {
    if (state.started) return;
    state.started = true;
    $('start').disabled = true;
    $('hush').disabled = false;
    voice.unlock();
    startBlues();
    if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
    startWatching();
    setVoiceState('TALKING', true);
    log('started');
    // with a faked position and nowhere chosen yet, begin at the middle of the map
    if (!state.position && $('sim').checked && state.map) {
      const c = state.map.map.getCenter();
      onPosition({ lat: c.lat, lon: c.lng, accuracy: 50 });
    } else if (state.position) {
      onPosition(state.position);
    }
    // let the places and the weather arrive before she opens her mouth, but never keep her waiting long
    if (state.position) {
      await Promise.race([Promise.all([refreshWorld(state.position), refreshGrumbles(state.position), updateHeat(state.position, true)]), sleep(2500)]);
    }
    if (!state.started) return; // forgotten or stopped meanwhile
    engine.start();
    syncPill();
  };
  $('blues').onchange = () => {
    if (!$('blues').checked) blues.stop();
    else if (state.started && engine.running) startBlues();
  };
  $('hush').onclick = () => {
    if (!state.started) return;
    if (engine.running) {
      blues.stop();
      engine.stop();
      setVoiceState('SHUT UP', false);
      $('hush').textContent = 'TALK';
      syncPill();
    } else {
      setVoiceState('TALKING', true);
      $('hush').textContent = 'SHUT UP';
      startBlues();
      engine.start();
      syncPill();
    }
  };
  $('forget').onclick = () => {
    const wasRunning = engine.running;
    blues.stop();
    engine.stop();
    engine.reset();
    state.heat = new HeatTracker(state.heat.th);
    resetGuide();
    $('line').textContent = 'Forgotten. Walk somewhere.';
    log('forgot everything');
    if (state.position) updateHeat(state.position, true);
    renderWhere();
    if (wasRunning) {
      startBlues();
      engine.start();
    }
  };
  $('sim').onchange = () => {
    if (state.started) startWatching();
    if (state.syncFly) state.syncFly();
  };
  setInterval(() => {
    blues.setMood(bluesMood());
    blues.ensure().then((fixed) => fixed && log('blues woken'));
  }, 4000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && blues.ensure());
  // leaving the page (to Yasmine, or anywhere): the voice, the blues and the position watch stop, so that nothing goes on behind it; a page that comes back from the browser's cache starts again clean
  window.addEventListener('pagehide', () => {
    try { engine.stop(); } catch { /* not running */ }
    try { blues.dispose(); } catch { /* not running */ }
    try { speechSynthesis.cancel(); } catch { /* none */ }
    if (state.watchId != null && navigator.geolocation) navigator.geolocation.clearWatch(state.watchId);
    try { state.map.map.remove(); } catch { /* none */ }   // the map's graphics are let go with the page, not kept in the browser's memory with it
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
  setInterval(() => frameBoth(), 1500);
  setInterval(tick, 1000);
  setInterval(moveVoice, 100);
}

main().catch((e) => {
  $('line').textContent = 'Failed to load: ' + e.message;
  console.error(e);
});
