// Night, 8looming Jasmine: the page. Position in (GPS or faked), a voice that keeps talking out.
import { Voice, pickVoice, KOKORO_VOICES } from './voice.js';
import { Engine } from './engine.js';
import { createTrailMap } from './map.js';
import { HeatTracker, DEFAULT_THRESHOLDS, distanceM as heatDistance } from './heat.js';
import { poisAround } from './tiles.js';

const $ = (id) => document.getElementById(id);

const TAG_LABEL = { fact: 'FACT', trace: 'SOMEBODY WROTE', slip: 'SLIP', dream: 'DREAM' };
const NEAR_RADIUS_M = 120; // how close a place has to be before it gets talked about
const REFETCH_M = 45; // fetch nearby places again after moving this far
const REFETCH_MS = 60000;

const state = {
  route: null,
  segments: {},
  stopFacts: {},
  line: null, // walking route as a GeoJSON feature
  trailMap: null,
  follow: false,
  fly: true, // tap the map to teleport (only while the position is faked)
  heat: new HeatTracker(),
  heatSeq: 0,
  heatAt: 0,
  heatShow: null, // null = auto (on while flying), true/false = chosen with the HEAT button
  played: new Set(),
  started: false,
  position: null,
  watchId: null,
  health: { unlocked: false, model: false, tts: false },
  lastFetch: { pos: null, at: 0, busy: false },
  weather: null,
  weatherAt: 0,
  audio: null,
};

function log(msg) {
  $('log').textContent = `${new Date().toLocaleTimeString()}  ${msg}\n` + $('log').textContent.slice(0, 4000);
}

function distanceM(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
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
    const r = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${pos.lat}&longitude=${pos.lon}&current=temperature_2m,weather_code`
    );
    const c = (await r.json()).current;
    const word = (WEATHER.find(([codes]) => codes.includes(c.weather_code)) || [0, 'unsettled'])[1];
    state.weather = `${word}, ${Math.round(c.temperature_2m)} degrees`;
    log(`weather: ${state.weather}`);
  } catch (e) {
    log('weather unavailable');
  }
}

// ---- data ----

async function load() {
  const base = new URL('../data/', import.meta.url);
  state.route = await (await fetch(new URL('route.json', base))).json();
  try {
    state.line = await (await fetch(new URL('route_line.geojson', base))).json();
  } catch {
    state.line = null;
  }
  try {
    state.stopFacts = await (await fetch(new URL('stop_facts.json', base))).json();
  } catch {
    state.stopFacts = {};
  }
  for (const stop of state.route.stops) {
    state.segments[stop.id] = await (await fetch(new URL(`segments/${stop.id}.json`, base))).json();
  }
}

function getCode() {
  return $('code').value.trim();
}

async function refreshHealth() {
  try {
    const r = await fetch('/api/health', { headers: { 'x-ants-code': getCode() } });
    state.health = await r.json();
  } catch {
    state.health = { unlocked: false, model: false, tts: false };
  }
  voice.setRemote(state.health.tts);
  engine.useModel = state.health.model;
  renderChips();
}

function renderChips() {
  const chip = (label, on) => `<span class="chip ${on ? 'on' : ''}">${label} ${on ? 'ON' : 'OFF'}</span>`;
  $('chips').innerHTML =
    chip('MODEL', state.health.model) +
    chip('REAL VOICE', state.health.tts)
    + ($('lab').hidden ? '' : chip('FREE VOICE', voice.kokoro.state === 'ready'));
}

// ---- audio bed: low room noise, a little louder when a curated stop has weak "reception" ----

function startNoise() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const len = ctx.sampleRate * 4;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = last * 3.5;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(gain).connect(ctx.destination);
  src.start();
  state.audio = { ctx, gain };
}

function setNoise(level) {
  if (!state.audio) return;
  const { ctx, gain } = state.audio;
  gain.gain.cancelScheduledValues(ctx.currentTime);
  gain.gain.linearRampToValueAtTime(Math.min(level, 0.25), ctx.currentTime + 0.8);
}

// ---- nearby places and heat ----

// Places the voice should leave alone: anywhere children or patients are the point, and private businesses
// that say nothing about the street.
const SKIP_KINDS = /kindergarten|school|nursery|doctors|clinic|hospital|dentist|childcare|social facility|vape|e-cigarette|bookmaker|beauty|medispa/i;

// Extra facts for what is nearby (Wikipedia, plus OpenStreetMap tags when its server answers). The places
// themselves, and the heat, come from the map tiles (see updateHeat).
async function maybeFetchNearby(pos) {
  const f = state.lastFetch;
  const moved = f.pos ? distanceM(pos, f.pos) : Infinity;
  // a cold stretch has little to look up, so look less often
  const cold = state.heat.level === 'cold';
  const minMove = cold ? 150 : REFETCH_M;
  const minWait = cold ? 120000 : REFETCH_MS;
  if (f.busy || (moved < minMove && Date.now() - f.at < minWait)) return;
  f.busy = true;
  f.pos = pos;
  f.at = Date.now();
  let places = [];
  try {
    const r = await fetch(`/api/nearby?lat=${pos.lat}&lon=${pos.lon}&radius=${NEAR_RADIUS_M}`);
    const data = await r.json();
    places = (data.places || []).filter(
      (p) =>
        (p.distance_m === null || p.distance_m <= NEAR_RADIUS_M) &&
        !SKIP_KINDS.test(p.kind) &&
        !/nursery|school|academy/i.test(p.name)
    );
    if (data.errors && data.errors.length) log(`nearby partial: ${data.errors.join(', ')}`);
    log(`nearby facts: ${places.length} places`);
  } catch (e) {
    log(`nearby failed: ${e.message}`);
  }
  engine.setPool('api', places);
  f.busy = false;
}

const LEVEL_WORD = { cold: 'COLD', warm: 'WARM', hot: 'HOT' };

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
    pois = await poisAround(pos.lon, pos.lat, 200);
  } catch (e) {
    $('heat').textContent = 'HEAT ?  (the map tiles could not be read)';
    log(`heat: ${e.message}`);
    return;
  }
  if (seq !== state.heatSeq) return; // a newer position got here first
  const r = state.heat.update(pos, pois, { jumped });
  const usable = r.items.filter((i) => !SKIP_KINDS.test(i.class) && !/nursery|school|academy/i.test(i.name));
  engine.setPool(
    'tiles',
    usable.map((i) => ({
      source: 'osm', name: i.name, kind: (i.subclass || i.class).replace(/_/g, ' '), class: i.class,
      lat: i.lat, lon: i.lon, distance_m: i.distance_m, contribution: i.contribution, facts: [], reviews: [],
    }))
  );
  engine.setHeat(r);
  renderHeat(r);
}

// ---- position ----

function onPosition(pos) {
  const jumped = !state.position || distanceM(pos, state.position) > 150;
  state.position = pos;
  if (state.trailMap) {
    state.trailMap.setMe(pos);
    if (state.follow) state.trailMap.map.easeTo({ center: [pos.lon, pos.lat], duration: 600 });
  }
  updateHeat(pos, jumped);
  if (state.started) {
    for (const stop of state.route.stops) {
      if (!state.played.has(stop.id) && distanceM(pos, stop) <= stop.radius_m) {
        state.played.add(stop.id);
        // the curated stop already covers these pages: don't have the voice read them out again
        for (const t of stop.wikipedia || []) engine.told.add(t.toLowerCase());
        const sf = state.stopFacts[stop.id];
        // the stop's own facts, plus what the tiles say is around it (those places are not talked about again)
        const around = state.heat.items.slice(0, 4).map((i) => `${i.name} (${i.class.replace(/_/g, ' ')})`);
        const place = sf && sf.facts.length
          ? {
              key: `stop:${stop.id}`, source: 'wikipedia', name: sf.name, kind: 'stop on the walk',
              facts: around.length ? [...sf.facts, `Also here: ${around.join(', ')}.`] : sf.facts, reviews: [],
            }
          : null;
        engine.addAnchor(stop, state.segments[stop.id].segments, place);
      }
    }
    maybeFetchNearby(pos);
    refreshWeather(pos);
  }
  renderStops();
}

function renderStops() {
  if (state.trailMap) {
    const near = new Set(
      state.position ? state.route.stops.filter((s) => distanceM(state.position, s) <= s.radius_m).map((s) => s.id) : []
    );
    state.trailMap.setStopStates({ near, played: state.played });
  }
  const ol = $('stops');
  ol.innerHTML = '';
  state.route.stops.forEach((stop, i) => {
    const d = state.position ? Math.round(distanceM(state.position, stop)) : null;
    const li = document.createElement('li');
    if (d !== null && d <= stop.radius_m) li.classList.add('near');
    if (state.played.has(stop.id)) li.classList.add('played');
    li.innerHTML =
      `<span class="n">${i + 1}</span><span class="name">${stop.name}${stop.optional ? ' (maybe)' : ''}</span>` +
      `<span class="dist">${d === null ? '' : d + ' m'}</span>`;
    if ($('sim').checked) {
      const b = document.createElement('button');
      b.className = 'small go';
      b.textContent = 'WALK HERE';
      b.onclick = () => {
        const pos = { lat: stop.lat, lon: stop.lon, accuracy: 5 };
        onPosition(pos);
        if (state.trailMap) state.trailMap.flyToMe(pos);
      };
      li.appendChild(b);
    }
    ol.appendChild(li);
  });
}

function startWatching() {
  if (state.watchId !== null) {
    navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
  }
  if ($('sim').checked) {
    $('gps-status').textContent = 'Faking position. Use WALK HERE on a stop.';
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

// ---- wiring ----

const voice = new Voice({ getCode });
voice.onWarn = (m) => log(m);
const engine = new Engine({
  voice,
  getCode,
  hooks: {
    log: (m) => {
      const sp = voice.kokoroSpeed();
      log(sp ? `${m}  [kokoro ${sp.toFixed(1)}x realtime]` : m);
    },
    getContext: () => ({ time_of_day: timeOfDay(), weather: state.weather || 'unknown' }),
    onSegment(seg, { job }) {
      $('tag').dataset.tag = seg.tag;
      $('tag').textContent = TAG_LABEL[seg.tag] || seg.tag.toUpperCase();
      $('line').className = seg.tag;
      $('line').textContent = seg.text;
      const where =
        job.kind === 'anchor' ? job.stop.name : job.place ? `${job.place.name} (${job.place.kind})` : 'DRIFTING';
      const how = { model: 'LIVE', offline: 'OFFLINE LINES', scripted: 'SCRIPTED' }[job.source] || '';
      $('where').textContent = `${where.toUpperCase()}${how ? ' / ' + how : ''}`;
      const reception = job.kind === 'anchor' ? state.segments[job.stop.id].reception : 0.7;
      setNoise((1 - reception) * 0.12 + 0.015);
    },
  },
});

function setupKokoro() {
  // the on-device voice model makes phones lag: it only exists behind ?lab=1
  if (!new URLSearchParams(location.search).has('lab')) return;
  $('lab').hidden = false;
  const sel = $('kvoice');
  for (const [id, label] of KOKORO_VOICES) sel.add(new Option(label, id));
  let saved = {};
  try {
    saved = { on: localStorage.getItem('ants_kokoro') === '1', voice: localStorage.getItem('ants_kvoice'), engine: localStorage.getItem('ants_kengine') };
  } catch {
    /* storage blocked */
  }
  if (saved.voice && KOKORO_VOICES.some(([id]) => id === saved.voice)) sel.value = saved.voice;
  voice.setKokoroVoice(sel.value);
  voice.onKokoroStatus = (status, pct, err) => {
    $('kstatus').textContent =
      status === 'loading' ? `Downloading the voice... ${pct}% (${err === 'webgpu' ? 'GPU' : 'CPU'} version)` :
      status === 'ready' ? `Free voice ready on the ${err === 'webgpu' ? 'GPU' : 'CPU'}. It is cached on this phone now.` :
      status === 'failed' ? `Free voice failed: ${err || 'unknown error'}. Using the system voice.` : '';
    renderChips();
  };
  if (saved.engine === 'cpu') $('kengine').value = 'cpu';
  const turnOn = () => {
    try { localStorage.setItem('ants_kokoro', '1'); } catch { /* storage blocked */ }
    voice.enableKokoro($('kengine').value);
  };
  $('kengine').onchange = () => {
    try { localStorage.setItem('ants_kengine', $('kengine').value); } catch { /* storage blocked */ }
    $('kstatus').textContent = 'Engine changes apply after you reload the page.';
  };
  $('kokoro').onchange = () => {
    if ($('kokoro').checked) turnOn();
    else {
      try { localStorage.setItem('ants_kokoro', '0'); } catch { /* storage blocked */ }
      voice.disableKokoro();
    }
  };
  sel.onchange = () => {
    voice.setKokoroVoice(sel.value);
    try { localStorage.setItem('ants_kvoice', sel.value); } catch { /* storage blocked */ }
  };
  // once ticked, load it on later visits too (from the browser cache, so it is quick)
  if (saved.on) {
    $('kokoro').checked = true;
    turnOn();
  }
}

function setupMap() {
  const meta = $('trail-meta');
  if (state.line) {
    const p = state.line.properties;
    meta.textContent = `west to east, ${(p.distance_m / 1000).toFixed(1)} km, about ${Math.round(p.duration_s / 600) * 10} min`;
  }
  const stops = state.route.stops;
  try {
    if (!state.line) throw new Error('no route line');
    state.trailMap = createTrailMap({
      container: 'map',
      line: state.line,
      stops,
      onStopTap: (stop) => log(`stop ${stop.id}: ${stop.name}`),
    });
    state.trailMap.map.on('dragstart', () => (state.follow = false));
    $('map-route').onclick = () => {
      state.follow = false;
      state.trailMap.fitRoute();
    };
    $('map-me').onclick = () => {
      if (!state.position) return;
      state.follow = true;
      state.trailMap.flyToMe(state.position);
    };
    // GPS: go back to where you really are. Switches the fake position off, so real GPS takes over.
    $('map-gps').onclick = () => {
      const note = (text) => {
        $('map-note').hidden = !text;
        $('map-note').textContent = text || '';
      };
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
          state.trailMap.flyToMe(pos, 16);
        },
        (e) => {
          const why = e.code === 1 ? 'permission was denied. Allow location for this site in the browser settings.' : e.code === 3 ? 'it took too long.' : 'the position is not available.';
          note(`Could not get your real position: ${why}`);
          log(`gps button error ${e.code} ${e.message}`);
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
      );
    };
    // fly mode: with a faked position, tapping the map puts "me" there
    // the heat glow: on while flying unless the HEAT button was used to choose
    const applyHeatVisible = () => {
      const on = state.heatShow === null ? $('sim').checked && state.fly : state.heatShow;
      $('map-heat').classList.toggle('on', on);
      $('map-heat').setAttribute('aria-pressed', String(on));
      state.trailMap.setHeatVisible(on);
    };
    $('map-heat').onclick = () => {
      const current = $('map-heat').classList.contains('on');
      state.heatShow = !current;
      applyHeatVisible();
    };
    const syncFly = () => {
      const on = $('sim').checked && state.fly;
      $('map-fly').classList.toggle('on', on);
      $('map-fly').setAttribute('aria-pressed', String(on));
      $('map-fly').textContent = on ? 'FLY: ON' : 'FLY';
      state.trailMap.setFlyCursor(on);
      state.trailMap.setBounded(!on);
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
    state.trailMap.map.on('click', (ev) => {
      if (!($('sim').checked && state.fly)) return;
      const pos = { lat: ev.lngLat.lat, lon: ev.lngLat.lng, accuracy: 5 };
      log(`flew to ${pos.lat.toFixed(5)}, ${pos.lon.toFixed(5)}`);
      state.follow = false;
      onPosition(pos);
    });
    syncFly();
    state.trailMap.map.on('error', (e) => log(`map: ${e.error && e.error.message}`));
  } catch (e) {
    $('map').hidden = true;
    document.querySelector('.mapbtns').hidden = true;
    $('map-note').hidden = false;
    $('map-note').textContent = `The map could not start (${e.message}). The list below still works.`;
    log(`map failed: ${e.message}`);
  }
}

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

function loadVoices() {
  const select = $('voice');
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'));
  if (!voices.length) return;
  select.innerHTML = '';
  voices.forEach((v, i) => select.add(new Option(`${v.name} (${v.lang})`, i)));
  const best = pickVoice(voices);
  select.value = Math.max(0, voices.indexOf(best));
  voice.setVoice(voices[select.value]);
  select.onchange = () => voice.setVoice(voices[select.value]);
}

// handle for debugging from the browser console
window.ants = { voice, engine, state };

async function main() {
  const bars = $('bars');
  for (let i = 0; i < 16; i++) {
    const el = document.createElement('i');
    el.style.animationDelay = `${(Math.random() * 0.7).toFixed(2)}s`;
    el.style.animationDuration = `${(0.35 + Math.random() * 0.6).toFixed(2)}s`;
    bars.appendChild(el);
  }
  try {
    $('code').value = localStorage.getItem('ants_code') || '';
  } catch {
    /* storage blocked */
  }
  await load();
  setupMap();
  setupHeatSettings();
  renderStops();
  setupKokoro();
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
  $('start').onclick = () => {
    if (state.started) return;
    state.started = true;
    $('start').disabled = true;
    $('hush').disabled = false;
    startNoise();
    setNoise(0.03);
    voice.setContext(state.audio.ctx);
    voice.unlock();
    if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
    startWatching();
    setVoiceState('TALKING', true);
    log('started');
    engine.start();
    if (state.position) onPosition(state.position);
  };
  $('hush').onclick = () => {
    if (!state.started) return;
    if (engine.running) {
      engine.stop();
      setVoiceState('SHUT UP', false);
      $('hush').textContent = 'TALK';
      setNoise(0);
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
    state.played.clear();
    $('tag').textContent = 'NOTHING YET';
    $('tag').dataset.tag = '';
    $('line').textContent = 'Forgotten. Walk somewhere.';
    $('line').className = '';
    $('where').textContent = '';
    log('forgot everything');
    renderStops();
    if (wasRunning) engine.start();
  };
  $('sim').onchange = () => {
    if (state.started) startWatching();
    if (state.syncFly) state.syncFly();
    renderStops();
  };
}

main().catch((e) => {
  $('line').textContent = 'Failed to load: ' + e.message;
  console.error(e);
});
