// Night, 8looming Jasmine: the page.
// One big map. You are the green dot. The voice is somewhere else on it, walking to a place she has chosen from the
// hot spots around you, and talking all the way. Position comes from GPS, or from tapping the map in fly mode.
import { Voice, pickVoice } from './voice.js';
import { Engine } from './engine.js';
import { createMap } from './map.js';
import { HeatTracker, DEFAULT_THRESHOLDS, distanceM } from './heat.js';
import { poisAround } from './tiles.js';
import { Narrator, pickCandidates, where, bearingDeg } from './guide.js';

const $ = (id) => document.getElementById(id);
const dist = (a, b) => distanceM(a.lat, a.lon, b.lat, b.lon);

const JUMP_M = 300; // a move this big is a teleport, not a step: she catches up with you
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
  visited: new Set(), // names of places the two of you have been to
  flags: { justArrived: false, metHandled: false },
  atNarrator: { pos: null, places: [], at: 0, busy: false }, // facts about where she stands
  guide: { key: '', at: 0, busy: false, walk: null }, // the walking line from you to her place
  weather: null,
  weatherAt: 0,
  follow: false,
  fly: true, // tap the map to teleport (only while the position is faked)
  heatShow: null, // null = auto (on while flying), true/false = chosen with the HEAT button
  map: null,
};

function log(msg) {
  $('log').textContent = `${new Date().toLocaleTimeString()}  ${msg}\n` + $('log').textContent.slice(0, 4000);
}

function timeOfDay() {
  const h = new Date().getHours();
  return h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night';
}

const WEATHER = [
  [[0], 'clear'], [[1, 2, 3], 'clouds'], [[45, 48], 'fog'], [[51, 53, 55, 56, 57], 'drizzle'],
  [[61, 63, 65, 66, 67, 80, 81, 82], 'rain'], [[71, 73, 75, 77, 85, 86], 'snow'], [[95, 96, 99], 'thunder'],
];

async function refreshWeather(pos) {
  if (Date.now() - state.weatherAt < 15 * 60000) return;
  state.weatherAt = Date.now();
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${pos.lat}&longitude=${pos.lon}&current=temperature_2m,weather_code`);
    const c = (await r.json()).current;
    const word = (WEATHER.find(([codes]) => codes.includes(c.weather_code)) || [0, 'unsettled'])[1];
    state.weather = `${word}, ${Math.round(c.temperature_2m)} degrees`;
    log(`weather: ${state.weather}`);
  } catch {
    log('weather unavailable');
  }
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
    state.health = await (await fetch('/api/health', { headers: { 'x-ants-code': getCode() } })).json();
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
  if (!nar.pos || !l) return { state: 'with-you' };
  const w = where(l, nar.pos);
  return {
    state: nar.state,
    heading_to: nar.target && nar.target.id !== 'near' ? nar.target.name : null,
    distance_to_listener_m: w.distance_m,
    direction_from_listener: w.direction,
    just_arrived: state.flags.justArrived,
    listener_met: state.flags.metHandled,
  };
}

// The places where she stands: names from the tiles, with facts from Wikipedia and OpenStreetMap where we have them.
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

function getContext() {
  const l = state.position;
  const ctx = { time_of_day: timeOfDay(), weather: state.weather || 'unknown' };
  if (!l) {
    return { ...ctx, listener: { heat_level: 'cold', heat_score: 0, around: [], moving: 'unknown' }, narrator: { state: 'with-you' }, candidates: [], at_narrator: [] };
  }
  const nar = state.narrator;
  ctx.listener = {
    heat_level: state.heat.level,
    heat_score: Math.round(state.heat.smoothed * 10) / 10,
    around: state.heat.items.slice(0, 4).map((i) => i.name),
    moving: state.moving,
  };
  ctx.narrator = narratorContext();
  ctx.candidates = pickCandidates(l, state.pois, { visited: state.visited }).map((c) =>
    nar.pos ? { ...c, from_narrator_m: Math.round(dist(nar.pos, c)) } : c
  );
  ctx.at_narrator = atNarratorContext();
  return ctx;
}

// ---- what happens when she says where she is going ----

function applyGo(go, candidates) {
  state.flags.justArrived = false;
  const nar = state.narrator;
  if (!state.position || !nar.pos || go === 'keep') return;
  if (go === 'near') {
    nar.comeNear(state.position);
    state.flags.metHandled = false;
    log('she comes back to you');
  } else {
    const c = candidates.find((x) => x.id === go);
    if (!c) return;
    nar.setTarget(c);
    state.flags.metHandled = false;
    log(`she heads for ${c.name} (${c.distance_m} m ${c.direction} of you)`);
  }
  refreshGuideLine(true);
  syncGuide();
}

function onSentence(text) {
  $('line').textContent = text;
  renderWhere();
}

// Facts about where she stands, from the server, when she has moved on.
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
    log(`facts where she stands: ${a.places.length} places`);
  } catch (e) {
    log(`facts failed: ${e.message}`);
  }
  a.busy = false;
}

// The walking line from you to the place she is heading for. A straight line first so there is something at once,
// then the real streets from the OpenStreetMap foot router (a free community service, so not too often).
async function refreshGuideLine(force) {
  const nar = state.narrator;
  const l = state.position;
  if (!state.map) return;
  if (!l || !nar.target || nar.target.id === 'near') {
    state.map.setGuideLine(null);
    state.guide.key = '';
    state.guide.walk = null;
    return;
  }
  const g = state.guide;
  const key = `${nar.target.id}|${Math.round(l.lat * 1000)},${Math.round(l.lon * 1000)}`;
  if (!force && (key === g.key || g.busy || Date.now() - g.at < 20000)) return;
  g.key = key;
  g.at = Date.now();
  g.busy = true;
  const t = nar.target;
  state.map.setGuideLine([[l.lon, l.lat], [t.lon, t.lat]]);
  try {
    const r = await fetch(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${l.lon},${l.lat};${t.lon},${t.lat}?overview=full&geometries=geojson`);
    const d = await r.json();
    const route = d.routes && d.routes[0];
    if (route && key === g.key) {
      state.map.setGuideLine(route.geometry.coordinates);
      g.walk = { distance_m: Math.round(route.distance), minutes: Math.max(1, Math.round(route.duration / 60)) };
      renderWhere();
    }
  } catch {
    /* the straight line stays */
  }
  g.busy = false;
}

function syncGuide() {
  const nar = state.narrator;
  if (!state.map || !nar.pos) return;
  state.map.setNarrator(nar.pos, nar.state);
  state.map.setTarget(nar.target && nar.target.id !== 'near' ? nar.target : null);
}

function renderWhere() {
  const el = $('where-she');
  const nar = state.narrator;
  if (!state.started) {
    el.textContent = 'Press START. The voice will find you.';
    return;
  }
  if (!nar.pos || !state.position) {
    el.textContent = 'Finding you...';
    return;
  }
  const w = where(state.position, nar.pos);
  const near = w.distance_m < 60;
  const walk = state.guide.walk ? `, ${state.guide.walk.minutes} min walk` : '';
  if (nar.state === 'arrived') el.textContent = `Waiting at ${nar.target.name}: ${w.distance_m} m ${w.direction}${walk}`;
  else if (nar.state === 'walking' && nar.target && nar.target.id !== 'near')
    el.textContent = `${near ? 'Beside you' : `${w.distance_m} m ${w.direction}`}, going to ${nar.target.name}${walk}`;
  else el.textContent = near ? 'Beside you' : `${w.distance_m} m ${w.direction} of you`;
}

// Once a second: she walks, and we notice when she arrives and when you reach her.
function tick() {
  const nar = state.narrator;
  if (!state.started || !state.position || !nar.pos) return;
  const events = nar.step(1);
  if (events.includes('arrived') && nar.target && nar.target.id !== 'near') {
    state.flags.justArrived = true;
    log(`she has arrived at ${nar.target.name}`);
    engine.interrupt('she arrived');
  }
  if (nar.state === 'arrived' && !state.flags.metHandled && nar.met(state.position)) {
    state.flags.metHandled = true;
    (nar.target.keys || []).forEach((k) => state.visited.add(k));
    log('you reached her');
    engine.interrupt('you reached her');
  }
  syncGuide();
  refreshAtNarrator();
  refreshGuideLine(false);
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
  renderHeat(state.heat.update(pos, pois.filter((p) => !SKIP.test(p.name) && !SKIP.test(p.class)), { jumped }));
}

// ---- position ----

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
    if (state.follow) state.map.map.easeTo({ center: [pos.lon, pos.lat], duration: 600 });
  }
  updateHeat(pos, jumped);
  if (state.started) {
    refreshWeather(pos);
    const had = Boolean(state.narrator.pos);
    if (jumped || !had) {
      // first fix, or you were moved far: she is beside you again, and says nothing of it
      state.narrator.place(pos, state.heading, 30);
      state.flags = { justArrived: false, metHandled: false };
      refreshGuideLine(true);
      syncGuide();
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
    state.follow = false;
    if (state.position && state.narrator.pos) map.fit(state.position, state.narrator.pos);
    else if (state.position) map.flyTo(state.position);
  };
  $('map-me').onclick = () => {
    if (!state.position) return note('No position yet.');
    note('');
    state.follow = true;
    map.flyTo(state.position);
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
        map.flyTo(pos, 16);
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
}

// A fresh start for the guide: she is beside you again and nothing is remembered.
function resetGuide() {
  state.narrator = new Narrator();
  state.visited.clear();
  state.flags = { justArrived: false, metHandled: false };
  state.atNarrator = { pos: null, places: [], at: 0, busy: false };
  state.guide = { key: '', at: 0, busy: false, walk: null };
  if (state.map) {
    state.map.setGuideLine(null);
    state.map.setTarget(null);
  }
  if (state.started && state.position) {
    state.narrator.place(state.position, state.heading, 30);
    syncGuide();
  }
}

// ---- start ----

window.ants = { state, engine, voice }; // a handle for debugging from the browser console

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
  // tap the status bar to fold the sheet and give the map room
  $('voice-block').querySelector('.status').onclick = () => {
    const folded = $('voice-block').classList.toggle('collapsed');
    $('voice-block').dataset.folded = String(folded);
    if (state.map) setTimeout(() => state.map.resize(), 50);
  };
  $('menu').onclick = () => {
    $('panel').hidden = false;
    $('menu').setAttribute('aria-expanded', 'true');
  };
  $('panel-close').onclick = () => {
    $('panel').hidden = true;
    $('menu').setAttribute('aria-expanded', 'false');
  };
  $('start').onclick = () => {
    if (state.started) return;
    state.started = true;
    $('start').disabled = true;
    $('hush').disabled = false;
    voice.unlock();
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
    engine.start();
  };
  $('hush').onclick = () => {
    if (!state.started) return;
    if (engine.running) {
      engine.stop();
      setVoiceState('SHUT UP', false);
      $('hush').textContent = 'TALK';
    } else {
      setVoiceState('TALKING', true);
      $('hush').textContent = 'SHUT UP';
      engine.start();
    }
  };
  $('forget').onclick = () => {
    const wasRunning = engine.running;
    engine.stop();
    engine.reset();
    state.heat = new HeatTracker(state.heat.th);
    resetGuide();
    $('line').textContent = 'Forgotten. Walk somewhere.';
    log('forgot everything');
    if (state.position) updateHeat(state.position, true);
    renderWhere();
    if (wasRunning) engine.start();
  };
  $('sim').onchange = () => {
    if (state.started) startWatching();
    if (state.syncFly) state.syncFly();
  };
  setInterval(tick, 1000);
}

main().catch((e) => {
  $('line').textContent = 'Failed to load: ' + e.message;
  console.error(e);
});
