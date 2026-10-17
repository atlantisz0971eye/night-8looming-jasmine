// ANTs prototype: play a stop's tagged segments when the listener enters its radius.
// Position comes from GPS or from the simulated "walk to" buttons.

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Voice and sound treatment per tag (see docs/narrator.md).
const TAG_STYLE = {
  fact: { rate: 0.92, pitch: 1.0, volume: 1.0, lead_ms: 0, noise_boost: 0 },
  slip: { rate: 0.85, pitch: 0.9, volume: 1.0, lead_ms: 500, noise_boost: 0.02 },
  dream: { rate: 0.78, pitch: 0.7, volume: 0.85, lead_ms: 300, noise_boost: 0.05 },
};
const GAP_MS = 600;

const state = {
  route: null,
  segments: {}, // stop id -> segments file
  played: new Set(),
  queue: [],
  playing: false,
  started: false,
  position: null, // {lat, lon, accuracy}
  watchId: null,
  audio: null, // {ctx, gain}
  voice: null,
  token: 0, // bumped on reset to cancel playback
};

function log(msg) {
  const t = new Date().toLocaleTimeString();
  $('log').textContent = `${t}  ${msg}\n` + $('log').textContent;
}

function distanceM(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function load() {
  const base = new URL('../data/', import.meta.url);
  state.route = await (await fetch(new URL('route.json', base))).json();
  for (const stop of state.route.stops) {
    const res = await fetch(new URL(`segments/${stop.id}.json`, base));
    state.segments[stop.id] = await res.json();
  }
}

// ---- audio: a quiet noise bed whose level follows the stop's reception ----

function startNoise() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const len = ctx.sampleRate * 4;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    // brown noise: integrated white noise, soft and low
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

// ---- speech ----

function loadVoices() {
  const select = $('voice');
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'));
  if (!voices.length) return;
  select.innerHTML = '';
  voices.forEach((v, i) => {
    const o = document.createElement('option');
    o.value = i;
    o.textContent = `${v.name} (${v.lang})`;
    select.appendChild(o);
  });
  const prefer = voices.findIndex((v) => v.lang === 'en-GB');
  select.value = prefer >= 0 ? prefer : 0;
  state.voice = voices[select.value];
  select.onchange = () => (state.voice = voices[select.value]);
}

function speak(text, style) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) {
      // no TTS: wait roughly as long as it would take to read
      setTimeout(resolve, (text.split(/\s+/).length / 2.5) * 1000);
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    if (state.voice) u.voice = state.voice;
    u.lang = state.voice ? state.voice.lang : 'en-GB';
    u.rate = style.rate;
    u.pitch = style.pitch;
    u.volume = style.volume;
    u.onend = resolve;
    u.onerror = resolve;
    speechSynthesis.speak(u);
  });
}

// ---- playback ----

async function playStop(stop) {
  const file = state.segments[stop.id];
  const token = state.token;
  const base = 1 - file.reception;
  log(`play ${stop.id} (reception ${file.reception})`);
  $('now-meta').textContent = stop.name;
  for (const seg of file.segments) {
    if (token !== state.token) return;
    const style = TAG_STYLE[seg.tag];
    setNoise(base * 0.12 + style.noise_boost);
    $('now-meta').textContent = `${stop.name} · ${seg.tag}`;
    $('now-text').className = seg.tag;
    $('now-text').textContent = seg.text;
    if (style.lead_ms) await sleep(style.lead_ms);
    await speak(seg.text, style);
    if (token !== state.token) return;
    await sleep(seg.pause_ms ?? GAP_MS);
  }
  setNoise(base * 0.12);
}

async function drain() {
  if (state.playing) return;
  state.playing = true;
  const token = state.token;
  while (state.queue.length && token === state.token) {
    const stop = state.queue.shift();
    await playStop(stop);
  }
  // a reset in the meantime already cleared the flag and may have started a new drain
  if (token === state.token) state.playing = false;
}

function onPosition(pos) {
  state.position = pos;
  let nearest = null;
  for (const stop of state.route.stops) {
    const d = distanceM(pos, stop);
    stop._d = d;
    if (d <= stop.radius_m && !state.played.has(stop.id) && !state.queue.includes(stop)) {
      if (!nearest || d < nearest._d) nearest = stop;
    }
  }
  if (nearest && state.started) {
    state.played.add(nearest.id);
    state.queue.push(nearest);
    log(`entered ${nearest.id} at ${Math.round(nearest._d)} m`);
    drain();
  }
  renderStops();
}

function renderStops() {
  const ol = $('stops');
  ol.innerHTML = '';
  for (const stop of state.route.stops) {
    const li = document.createElement('li');
    const d = state.position ? Math.round(distanceM(state.position, stop)) : null;
    const inside = d !== null && d <= stop.radius_m;
    if (inside) li.classList.add('inside');
    if (state.played.has(stop.id)) li.classList.add('played');
    li.innerHTML =
      `<span class="name">${stop.name}${stop.optional ? ' (optional)' : ''}</span>` +
      `<span class="dist">${d === null ? '' : d + ' m'}</span>`;
    const right = document.createElement('span');
    if ($('sim').checked) {
      const b = document.createElement('button');
      b.className = 'small quiet';
      b.textContent = 'Walk here';
      b.onclick = () => onPosition({ lat: stop.lat, lon: stop.lon, accuracy: 5 });
      right.appendChild(b);
    } else {
      right.className = 'state';
      right.textContent = state.played.has(stop.id) ? 'played' : '';
    }
    li.appendChild(right);
    ol.appendChild(li);
  }
}

function startWatching() {
  if (state.watchId !== null) {
    navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
  }
  if ($('sim').checked) {
    $('gps-status').textContent = 'Simulated position. Use "Walk here" on a stop.';
    return;
  }
  if (!('geolocation' in navigator)) {
    $('gps-status').textContent = 'Geolocation is not available in this browser.';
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

function reset() {
  state.token++;
  state.queue = [];
  state.playing = false;
  state.played.clear();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  setNoise(0);
  $('now-meta').textContent = 'Waiting.';
  $('now-text').textContent = '';
  $('now-text').className = '';
  log('reset');
  renderStops();
}

async function main() {
  await load();
  renderStops();
  if ('speechSynthesis' in window) {
    loadVoices();
    speechSynthesis.onvoiceschanged = loadVoices;
  }
  $('start').onclick = () => {
    if (state.started) return;
    state.started = true;
    $('start').disabled = true;
    startNoise();
    setNoise(0.02);
    // some browsers need speech started inside a user gesture
    if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
    startWatching();
    log('started');
    if (state.position) onPosition(state.position);
  };
  $('reset').onclick = reset;
  $('sim').onchange = () => {
    if (state.started) startWatching();
    renderStops();
  };
}

main().catch((e) => {
  $('now-meta').textContent = 'Failed to load: ' + e.message;
  console.error(e);
});
