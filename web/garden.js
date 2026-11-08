// The Quiet Garden: what Yasmine thinks, drawn as it is being formed. An endless dot-matrix canvas shows the real state of
// her small learning mind (learn.js): every glyph is a concept her Growing Neural Gas grew (its pattern is the concept's own
// vector read out), every line an association; concepts fade as she forgets them and brighten as she recalls them; when she
// dreams, what she imagines appears as ghosts. The mind can run IN THIS PAGE, or in the BACKGROUND (scripts/mind_daemon.mjs,
// which keeps going when the page is closed) and this page then shows it live. The senses are simulated from the map unless the
// ESP sends real windows (INPUT, background only); the facts she is told are real Wikipedia text.
import { glyphModel, glyphCells as glyphCellsOf } from './dotgarden.js';
import { createMap } from './map.js';
import { poisAround } from './tiles.js';
import { FEATURES, toCSV } from './affect.js';
import { Session } from './session.js';
import { drawMatrix, hit, rowClock } from './matrix.js';
import { faceParams, drawFace, FACE_W, FACE_H } from './face.js';
import { drawCurve, pointAt, describePoint, timeLabel } from './curve.js';
import { DIALS } from './supervisor.js';
import { distanceM } from './heat.js';
import { initJasmine } from './jasmine_ui.js';
import { pickRule, wakeInfo, HOLD } from './jasmine_wake.js';
import { stateOf } from './agent.js';
import { twinContext } from './twin.js';
import { candidates as placeCands, nearestName, GAZETTEER, visitedPoints, visitedAt } from './places.js';

// Every control is in the terminal drawer. A control that is not on the page (the MIND select, which the switch in WORLD replaced) is a detached stand-in with the value the page starts with.
const EXHIBITION = document.body.classList.contains('exhibition');   // the drawer was closed when the page opened: a wall, not a desk, so her time runs faster
const STANDIN = { 's-source': 'local', 's-input': 'sim', 's-pace': '1.4', 's-speed': '1', 's-light': 'auto', 'c-span': 'all', 'm-mode': 'z', 'm-win': '120' }, standins = {};
const $ = (id) => document.getElementById(id) || standins[id] || (standins[id] = Object.assign(document.createElement('canvas'), { value: STANDIN[id] || '', checked: false }));
const PITCH = 6;                               // css pixels between dots
const COL = { neon: '#3dff8f', red: '#e0121f', cream: '#efe6d2', smoke: '#8d948c', edge: '#1b9a6b' };
// While she dreams the garden turns to her own colours, the blue and yellow she wears on the map and in the settings (web/style.css a.yas):
// what was green (alive) goes yellow, what was red (hurt) goes blue, the associations a dim blue, and what she imagines is yellow. Awake again, it turns back.
const DREAM = { neon: '#ffd83a', red: '#1d46d8', edge: '#2a3f9e', ghost: '#ffd83a', shade: '#01020e' };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixHex = (a, b, k) => { if (k <= 0) return a; if (k >= 1) return b; const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
const DREAM_SHOW_MS = 6000;   // a dream someone asked for (D, the button, Jasmine) colours the garden this long; a sleep (dreamBouts) as long as it lasts. The small dreams of the old schedule leave only their yellow ghosts
let dreamMix = 0, lastDreamAt = -1e9;
const DIMS = [...FEATURES, ...Array.from({ length: 32 }, () => 'facts')];
const round = (x, n = 3) => Math.round(x * 10 ** n) / 10 ** n;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private window */ } } };

let mode = 'local', playing = true, rate = EXHIBITION ? 3 : 1, map = null, timer = null, seed = 7;
let matrixOn = false, geo = null, hoverId = null, pinnedId = null, follow = true, selected = null;
const cam = { x: 0, y: 0, zoom: 1.2 };
const ghosts = [], pulses = [];

// ---------------------------------------------------------------- where the mind lives
let foodRows = null;   // where there are facts still to be told (web/data/food_index.json), so that the mind in this page can feel where there is food, as the background mind does
const io = {
  foodIndex: async () => { if (!foodRows) { const r = await fetch('data/food_index.json'); if (!r.ok) throw new Error('food index ' + r.status); foodRows = (await r.json()).map(([name, lat, lon, n]) => ({ name, lat, lon, n })); } return foodRows; },
  // where there is something to learn round a point, in any country (api/around.js): for the places her list of articles does not reach
  foodAround: async (pos, r = 3000) => { const x = await fetch(`/api/around?lat=${pos.lat.toFixed(4)}&lon=${pos.lon.toFixed(4)}&radius=${Math.round(r)}`); if (!x.ok) throw new Error('around ' + x.status); return (await x.json()).items || []; },
  pois: (pos, r = 400) => poisAround(pos.lon, pos.lat, r),
  knowledge: async (pos) => { const r = await fetch(`/api/knowledge?lat=${pos.lat.toFixed(4)}&lon=${pos.lon.toFixed(4)}&radius=300`); if (!r.ok) throw new Error('knowledge ' + r.status); return r.json(); },
};
let local = null;
// the laws the mind in this page lives by on top of the defaults: she dreams in bouts when full, and her world (the light, the rain, being moved: by a person in WORLD or by Jasmine) can wake her
const PAGE_LAWS = { dreamBouts: 1, wakeable: 1, dreamDrift: 1 };
// rescue + moveHome: a parent (the plain rule, parentIfNeeded) so that wherever she is sent, she does not starve for good
function newLocal(s = seed) { seed = s; local = new Session({ seed: s, pace: Number($('s-pace').value), io, sense: 3000, urgency: 1, waitForFacts: true, rescue: true, moveHome: true }); Object.assign(local.mind.p, PAGE_LAWS); applyLocalSettings(); ghosts.length = 0; pulses.length = 0; selected = null; $('g-dream').textContent = ''; $('g-told').innerHTML = ''; cam.x = cam.y = 0; }
function applyLocalSettings() {
  local.settings.light = $('s-light').value; local.settings.raining = $('c-rain').checked;
  if (jwake.until > local.n) Object.assign(local.settings, jwake.set);   // what Jasmine has done to her world holds for a while, whatever the switches say
}
// Jasmine against the dream, in this page (web/jasmine_wake.js, the plain rule): while she sleeps Jasmine looks every JW_EVERY windows and may turn the light up or make it rain
const JW_EVERY = 12; let jwake = { lastAt: -1e9, until: -1, set: {} };
function jasmineWake() {
  if (!local || !local.asleep || local.n - jwake.lastAt < JW_EVERY || jwake.until > local.n) return;
  jwake.lastAt = local.n;
  const r = pickRule(wakeInfo(local));
  if (r.choice === 'let') return;
  jwake = { lastAt: local.n, until: local.n + HOLD, set: r.choice === 'light' ? { light: 'day' } : { raining: true } };
  local.mark(local.n + 1, 'jasmine_wake');
  if (jas && jas.notice) jas.notice(`Jasmine ${r.choice === 'light' ? 'turns the light up' : 'makes it rain'}: ${r.reason}`);
}
// the parent: starving with nothing to eat for a while, she is put down on rich ground, the nearer the better, and that is her home ground from then on
function parentIfNeeded() {
  if (!local || !local.needsRescue()) return;
  const cands = local.rescueCandidates(4, { near: 20 }), cand = cands[0] || null;
  const rec = local.rescue(cand, { by: 'parent (rule)', reason: cand ? 'the richest ground near her' : 'nowhere with food' });
  if (cand) forgetGlide(local.trail[local.trail.length - 1]);
  if (cand && jas && jas.notice) jas.notice(`She was starving: put down where there is food (${rec.km} km)`);
}

const remote = { es: null, base: '', status: 'off', view: null, lastRowId: 0, dreamN: 0 };
function daemonBase() { return new URLSearchParams(location.search).get('daemon') || store.get('daemon', 'http://127.0.0.1:8766'); }

// Jasmine put her down somewhere: the marker does not glide there (a flight across the world in a second), it is simply there
function forgetGlide(p) { glide = { from: null, to: null, at: 0 }; mps = 0; if (p && map) { map.setTrail(local.trail.map((q) => [q.lon, q.lat])); map.setMe(p); setGlide(p); map.map.jumpTo({ center: [p.lon, p.lat] }); } }

// one shape for both, so the drawing does not care where the mind is
function V() {
  if (mode === 'remote') return remote.view || emptyView();
  if (!local) return emptyView();
  const g = local.mind.gng;
  return {
    nodes: g.nodes, edges: [...g.edges.values()], maxAge: g.o.maxAge, winner: local.winner, rows: local.rows, events: local.events, last: local.last, stats: local.mind.stats(),
    told: local.told, clock: local.clock, simClock: local.simClock, env: local.env, placeName: local.placeName, esp: null, settings: local.settings, n: local.n, note: local.note || '',
    label: (id) => local.labelOf(id), pos: local.trail[local.trail.length - 1], cfg: null, speed: local.walker.speed,
    series: local.series, seriesEvents: local.marks, reports: local.reports, params: Object.fromEntries(Object.keys(DIALS).map((k) => [k, local.mind.p[k]])), travelling: Boolean(local.walker.target && local.walker.target.far), scout: local.lastScout, dreamReadyIn: local.dreamReadyIn(), asleep: local.asleep,
  };
}
function emptyView() { return { nodes: [], edges: [], maxAge: 40, winner: null, rows: [], events: [], last: { P: 0, A: 0, D: 0, hunger: 0, surprise: 0, nodes: 0, known: 0, energy: 0.6, mood: { P: 0, A: 0, D: 0 } }, stats: {}, told: [], clock: '', simClock: '', env: '', placeName: '', esp: null, settings: {}, n: 0, note: '', label: () => '', pos: null, cfg: null, series: [], seriesEvents: [], reports: [], params: {}, travelling: false, scout: null }; }

function connect() {
  disconnect();
  remote.base = daemonBase(); remote.status = 'connecting'; remote.view = emptyView(); remote.evKeys = new Set(); remote.lastRowId = 0; remote.dreamN = 0; ghosts.length = 0; pulses.length = 0; selected = null;
  renderPanel();
  const es = new EventSource(remote.base + '/events'); remote.es = es;
  es.onopen = () => { remote.status = 'connected'; renderPanel(); pullSeries(); clearInterval(remote.poll); remote.poll = setInterval(pullSeries, 4000); };
  es.onerror = () => { remote.status = 'cannot reach ' + remote.base + ' (is scripts/mind_daemon.mjs running? open this page from the local server)'; renderPanel(); };
  es.onmessage = (ev) => { try { onRemote(JSON.parse(ev.data)); } catch (e) { console.error(e); } };
}
function disconnect() { if (remote.es) { remote.es.close(); remote.es = null; } clearInterval(remote.poll); }
// the long curve is not in the live stream (it would be sent every window): ask for it now and then
async function pullSeries() {
  if (mode !== 'remote' || !remote.view) return;
  try { const j = await (await fetch(remote.base + '/series')).json(); remote.view.series = j.series; remote.view.seriesEvents = j.events; drawM(); } catch { /* the daemon is not there yet */ }
}

function onRemote(m) {
  const v = remote.view;
  if (m.n < remote.lastRowId || (v.seed !== undefined && v.seed !== m.seed)) { v.rows = []; v.events = []; remote.evKeys = new Set(); remote.lastRowId = 0; ghosts.length = 0; }
  const fresh = m.rows.filter((r) => r.id > remote.lastRowId);
  v.rows.push(...fresh); if (fresh.length) remote.lastRowId = fresh[fresh.length - 1].id;
  // a wall runs for days: what is kept is what the daemon itself keeps (its last 20000 rows), and the events that belong to them; the keys of the events are kept, not rebuilt every window
  if (v.rows.length > 20000) v.rows.splice(0, v.rows.length - 18000);
  const keys = remote.evKeys || (remote.evKeys = new Set(v.events.map((e) => e.id + e.type)));
  for (const e of m.events || []) if (!keys.has(e.id + e.type)) { keys.add(e.id + e.type); v.events.push(e); }
  if (v.events.length > 30000) { v.events = v.events.slice(-24000); remote.evKeys = new Set(v.events.map((e) => e.id + e.type)); }
  Object.assign(v, { seed: m.seed, n: m.n, nodes: m.graph.nodes.map((n) => ({ ...n, pos: { x: n.x, y: n.y }, w: n.w })), edges: m.graph.edges.map(([a, b, age]) => ({ a, b, age })), maxAge: m.graph.maxAge, winner: m.winner, asleep: Boolean(m.asleep), last: m.last, stats: m.stats, told: m.told, clock: m.clock, simClock: m.simClock, env: m.env, placeName: m.placeName, esp: m.esp, settings: m.settings, cfg: m.cfg, note: m.note, pos: m.pos, reports: m.reports || [], params: m.params || {}, travelling: Boolean(m.travelling), scout: m.scout, dreamReadyIn: m.dreamReadyIn });
  v.label = (id) => { const n = v.nodes.find((q) => q.id === id); return n ? n.label : 'something I have not named'; };
  if (m.dream && m.dream.n !== remote.dreamN) { remote.dreamN = m.dream.n; onDream(m.dream); }
  onNewRows(fresh);
  if (map && m.pos) { map.setTrail(m.trail.map((p) => [p.lon, p.lat])); if (pinnedId == null) map.setMe(m.pos); setGlide(m.pos); }
  syncControls(m);
  renderPanel(); drawM();
}

// ---------------------------------------------------------------- what happens when something new arrives
// Pulses and ghosts are let go by the drawing (frame), which does not run while the page is hidden; the stream from a background mind does, so they are capped here as well
const PULSES_MAX = 60, GHOSTS_MAX = 36;
function onNewRows(rows) {
  const w = V().winner;
  for (const r of rows) {
    if (r.A > 0.6 && w) pulses.push({ id: w, r: 0, col: COL.red });
    if (r.hunger > 0.6 && r.id % 4 === 0 && w) pulses.push({ id: w, r: 0, col: COL.smoke });
  }
  if (pulses.length > PULSES_MAX) pulses.splice(0, pulses.length - PULSES_MAX);
}
function onDream(d) {
  $('g-dream').textContent = d.caption || '';
  for (const it of d.items || []) ghosts.push({ ...it, vec: Float64Array.from(it.vec), born: performance.now(), life: 16000 });
  if (ghosts.length > GHOSTS_MAX) ghosts.splice(0, ghosts.length - GHOSTS_MAX);
}

// ---------------------------------------------------------------- the local loop
let busy = false;
async function localStep() {
  if (mode !== 'local' || !local || busy || !playing || document.hidden) return;   // a page that is not seen does not run her
  busy = true;
  try {
    applyLocalSettings();
    const row = await local.step(); if (!row) return;
    parentIfNeeded(); jasmineWake();
    onNewRows([row]);
    if (local.lastDream && local.lastDream.n === local.n) onDream(local.lastDream);
    const p = local.trail[local.trail.length - 1];
    if (map) { map.setTrail(local.trail.map((q) => [q.lon, q.lat])); if (pinnedId == null) map.setMe(p); setGlide(p); }
    renderPanel(); drawM();
  } finally { busy = false; }
}
function schedule() { clearInterval(timer); timer = setInterval(localStep, 1000 / rate); }

// the marker on the map glides between windows
let glide = { from: null, to: null, at: 0 };
let mps = 0;   // how fast she is going over the ground, metres a second of the page's time, smoothed: the map's zoom follows it
function setGlide(p) { const now = performance.now(); if (glide.to) { const d = distanceM(glide.to.lat, glide.to.lon, p.lat, p.lon), s = Math.max(0.02, (now - glide.at) / 1000); mps += (Math.min(5000, d / s) - mps) * 0.3; } glide = { from: glide.to || p, to: p, at: now }; }

// ---------------------------------------------------------------- the numbers beside it
const bar = (v, lo, hi, n = 10) => { const f = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); const k = Math.round(f * n); return '▮'.repeat(k) + '▯'.repeat(n - k); };
function meanVec(nodes) { const dim = nodes[0] ? nodes[0].w.length : 0, m = new Float64Array(dim); for (const n of nodes) for (let i = 0; i < dim; i++) m[i] += n.w[i] / nodes.length; return m; }
function conceptInfo(id) {
  const v = V(), nd = v.nodes.find((n) => n.id === id); if (!nd) return '-';
  const mean = meanVec(v.nodes);
  const top = [...nd.w].map((x, i) => [DIMS[i], x - mean[i]]).filter(([k]) => k !== 'facts').sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 2)
    .map(([k, x]) => `${x > 0 ? 'more' : 'less'} ${k.replace(/_norm|_mean|_rel/, '')}`).join(', ');
  return `#${id} “${v.label(id)}” · met ${nd.hits}× · strength ${nd.S.toFixed ? nd.S.toFixed(2) : nd.S} · recalled ${nd.recalls || 0}× · unlike the average concept: ${top || 'nothing much'}`;
}
function espHtml(v) {
  if (mode === 'local') return 'SIMULATED in this page.<br>Real sensor windows arrive only in <b>BACKGROUND</b> mode: start <b>scripts/mind_daemon.mjs</b>, pick INPUT.';
  const e = v.esp, src = (v.settings && v.settings.source) || 'sim';
  if (!e) return 'waiting for the background mind…';
  const age = e.ageMs == null ? null : Math.round(e.ageMs / 1000);
  const head = e.count === 0
    ? `<b>reserved:</b> waiting for the ESP. It posts one window every 10 s to <b>/sense</b> (see docs/esp_protocol.md).`
    : `device <b>${esc(e.device)}</b> · ${e.count} windows · last ${age}s ago${e.battery != null ? ' · battery ' + e.battery + '%' : ''}${e.rssi != null ? ' · rssi ' + e.rssi : ''}`;
  const meters = e.features ? FEATURES.map((k) => `<span class="meter" title="${k}" style="width:${Math.round(e.features[k] * 22) + 1}px"></span>`).join('') : '';
  return `input: <b>${src === 'sim' ? 'simulated' : src === 'esp' ? 'real only' : 'real when there is'}</b><br>${head}<br>${meters}`;
}
function supHtml(v) {
  const c = v.cfg || {}, llm = c.llm || (mode === 'local' ? 'off' : 'off');
  const head = mode === 'local' ? 'In this page there is no supervisor (it runs in the background mind: <b>--llm report</b> or <b>--llm apply</b>).'
    : llm === 'off' ? '<b>off</b>: the raw run, nothing is asked of any model.'
    : `<b>${llm}</b> every ${c.every} windows (${Math.round(c.every / 6)} min of her time)${llm === 'report' ? ': it only writes reports, nothing changes' : ': its changes are made, within limits'}; next in ${c.every - (v.n % c.every)} windows.`;
  const food = v.travelling ? `<p class="ch">hungry: heading for a hot spot ${v.scout && v.scout.km ? v.scout.km + ' km away' : 'further out'} to find something new to learn.</p>` : '';
  const r = (v.reports || [])[(v.reports || []).length - 1];
  let rep = '';
  if (r) {
    const lines = (r.proposals || []).map((p) => `<span class="ch">${p.dial}</span> ${p.from} → ${p.to}${r.mode === 'apply' ? '' : ' (would)'} <i>${esc(p.reason || '')}</i>`);
    rep = `<p>report at window ${r.n}${r.ok ? '' : ' <span class="no">(no usable answer: ' + esc(r.error || '') + ')</span>'}: ${esc(r.diagnosis || '')}</p>${lines.length ? '<p>' + lines.join('<br>') + '</p>' : '<p>no changes proposed.</p>'}`;
  }
  const dials = v.params && Object.keys(v.params).length ? `<p>dials: ${Object.entries(v.params).map(([k, x]) => `${k} <b>${x}</b>`).join(' · ')}</p>` : '';
  return `<p>${head}</p>${food}${rep}${dials}`;
}
function renderPanel() {
  const v = V();
  const st = mode === 'remote' && remote.status !== 'connected' ? `BACKGROUND: ${remote.status}` : '';
  $('g-note').textContent = st || v.note || '';
  $('g-clock').textContent = (v.clock ? v.clock + ' UTC (Greenwich, real)' : '--:--') + (v.simClock ? `  ·  sped-up clock ${v.simClock}` : '') + (mode === 'remote' && v.cfg ? `  ·  background ${v.cfg.paused ? 'paused' : v.cfg.rate + ' win/s'}` : '');
  $('g-place').textContent = v.placeName || 'between places';
  $('g-env').textContent = v.env || '';
  const s = v.last, mo = s.mood || { P: 0, A: 0, D: 0 };
  $('g-mood').textContent = `P ${bar(s.P, -1, 1)} ${s.P.toFixed(2)}  mood ${mo.P.toFixed(2)}\nA ${bar(s.A, -1, 1)} ${s.A.toFixed(2)}  mood ${mo.A.toFixed(2)}\nD ${bar(s.D, -1, 1)} ${s.D.toFixed(2)}  mood ${mo.D.toFixed(2)}\nenergy ${bar(s.energy ?? 0, 0, 1)} ${(s.energy ?? 0).toFixed(2)}\nhunger ${bar(s.hunger, 0, 1)} ${s.hunger.toFixed(2)}\nconcepts ${s.nodes} · facts ${s.known} · surprise ${s.surprise.toFixed(3)}\nstrength ${v.stats.meanS ?? '-'} · recalls ${v.stats.recalls ?? '-'} · forgot ${v.stats.forgot ?? '-'} · rumination ${v.stats.rumination ?? '-'}`;
  $('g-think').textContent = selected ? 'selected ' + conceptInfo(selected) : v.winner ? conceptInfo(v.winner) : '-';
  let ago = null; for (let i = v.rows.length - 1; i >= 0 && i > v.rows.length - 3000; i--) if (v.rows[i].told) { ago = v.rows.length - 1 - i; break; }
  const since = ago == null ? (v.rows.length ? 'no fact told yet' : '') : ago < 5 ? 'a new fact just now' : `last new fact ${ago} windows ago${ago > 60 ? ' (nothing new to learn here, or Wikipedia is not answering)' : ''}`;
  $('g-told').innerHTML = (v.told.slice(0, 5).map((t) => `<p><b>${esc(t.place || '')}</b> ${esc(t.fact.slice(0, 150))}</p>`).join('') || '<p>nothing yet</p>') + (since ? `<p>${since}</p>` : '');
  $('g-esp').innerHTML = espHtml(v);
  $('g-sup').innerHTML = supHtml(v);
}

// ---------------------------------------------------------------- the endless dot canvas
const dots = $('dots'), dctx = dots.getContext('2d');
const low = document.createElement('canvas'), lctx = low.getContext('2d', { willReadFrequently: true });
let lw = 100, lh = 60, dpr = 1, bg = null;

function layout() {
  if (window.innerWidth < 50 || window.innerHeight < 50) return;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  // the terminal and the map lie over the dots and the dots are never resized by them: the stage is moved up instead (CSS, --inset)
  const r = dots.getBoundingClientRect(); if (r.width < 20 || r.height < 20) return;
  dots.width = Math.round(r.width * dpr); dots.height = Math.round(r.height * dpr);
  lw = Math.max(20, Math.floor(r.width / PITCH)); lh = Math.max(20, Math.floor(r.height / PITCH));
  low.width = lw; low.height = lh;
  bg = document.createElement('canvas'); bg.width = dots.width; bg.height = dots.height;
  const b = bg.getContext('2d'); b.fillStyle = '#020403'; b.fillRect(0, 0, bg.width, bg.height); b.fillStyle = '#0a1a10';
  for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) { b.beginPath(); b.arc((x + 0.5) * PITCH * dpr, (y + 0.5) * PITCH * dpr, PITCH * dpr * 0.14, 0, 6.2832); b.fill(); }
  drawM();
}

function put(x, y, c, a = 1) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= lw || y >= lh) return; lctx.globalAlpha = a; lctx.fillStyle = c; lctx.fillRect(x, y, 1, 1); lctx.globalAlpha = 1; }

// The pattern in a concept's glyph is its own vector read out: 25 cells, the ten sensed features first (two rows), then
// the fifteen fact dimensions that differ most between concepts (three rows). A cell is brighter the further that
// dimension is above the average concept and dark when it is below: so two concepts that differ look different.
// TIDY keeps the earlier, cruder encoding (six repeated dimensions) because its regular squares look good on a wall.
let tidy = store.get('tidy', '0') === '1';
// glyphModel and glyphCells are in web/dotgarden.js, shared with the body page
const glyphCells = (w, m) => glyphCellsOf(w, m, tidy);
function drawGlyph(x, y, w, m, col, alpha) {
  glyphCells(w, m).forEach((v, i) => { if (v > 0.18) put(x - 2 + (i % 5), y - 2 + Math.floor(i / 5), col, Math.min(1, alpha * (tidy ? 1 : 0.3 + 0.7 * v))); });
}

// the face, in the same kind of dots
const fcv = $('g-face'), fctx = fcv.getContext('2d');
const faceShown = () => { const mc = document.getElementById('mapcard'); return Boolean(mc) && (mc.dataset.state === 'wide' || (mc.dataset.state === 'card' && mc.dataset.view === 'face')); };
// her face as the page draws it now: the mood tempered by the moment
const faceNow = () => { const s = V().last, mo = s.mood || { P: 0, A: 0, D: 0 }; return faceParams({ P: 0.6 * s.P + 0.4 * mo.P, A: 0.6 * s.A + 0.4 * mo.A, D: 0.6 * s.D + 0.4 * mo.D, energy: s.energy ?? 0.6, hunger: s.hunger, surprise: s.surprise }); };
// what her expression is, coarsely: the same string while it looks the same, another when it does not (the card shows her face when this changes)
const expressionOf = (f) => [Math.round(f.mouthCurve * 2), Math.round(f.eyeOpen * 2), Math.round(f.browTilt * 2), Math.round(f.browLift * 2), f.mouthOpen > 0.5 ? 1 : 0, f.cheeks, f.tone].join(',');
function paintFace(now) {
  if (!faceShown()) return;
  const W = 256, H = Math.round((256 * FACE_H) / FACE_W);
  if (fcv.width !== W) { fcv.width = W; fcv.height = H; }
  fctx.fillStyle = '#020403'; fctx.fillRect(0, 0, W, H);
  const c = W / FACE_W;
  fctx.fillStyle = '#0a1a10'; for (let y = 0; y < FACE_H; y++) for (let x = 0; x < FACE_W; x++) { fctx.beginPath(); fctx.arc((x + 0.5) * c, (y + 0.5) * c, c * 0.14, 0, 6.2832); fctx.fill(); }
  const f = faceNow();   // the face shows the moment, tempered by the mood
  drawFace((x, y, col, a = 1) => { if (x < 0 || y < 0 || x >= FACE_W || y >= FACE_H) return; fctx.globalAlpha = a; fctx.fillStyle = col; fctx.beginPath(); fctx.arc((x + 0.5) * c, (y + 0.5) * c, c * 0.42, 0, 6.2832); fctx.fill(); fctx.globalAlpha = 1; }, f, now / 1000);
}

let last = performance.now(), frameN = 0;
let dead = false;   // the page has been left: nothing is drawn any more
function frame(now) {
  if (dead) return;
  requestAnimationFrame(frame);
  if (now - last < 33) return;
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!dots.width || !bg || !bg.width || !bg.height) { layout(); return; }
  const v = V();
  // the marker on the map glides between windows
  if (map && glide.to) {
    const k = Math.min(1, (performance.now() - glide.at) / (mode === 'local' ? 1000 / rate : 1100)), a = glide.from || glide.to;
    const gl = { lat: a.lat + (glide.to.lat - a.lat) * k, lon: a.lon + (glide.to.lon - a.lon) * k };
    map.setNarrator(gl, true);
    if (pinnedId == null) map.follow(gl, mps, dt);
  }
  paintFace(now);
  // asleep (or just dreamt), the garden goes over to her blue and yellow, quickly; awake, it comes back slowly
  const dreaming = Boolean(v.asleep) || performance.now() - lastDreamAt < DREAM_SHOW_MS;
  dreamMix = dreaming ? Math.min(1, dreamMix + dt / 1.2) : Math.max(0, dreamMix - dt / 3);
  const pal = { neon: mixHex(COL.neon, DREAM.neon, dreamMix), red: mixHex(COL.red, DREAM.red, dreamMix), edge: mixHex(COL.edge, DREAM.edge, dreamMix) };
  const nodes = v.nodes, byId = new Map(nodes.map((n) => [n.id, n]));
  const att = byId.get(v.winner);
  if (follow && att) { cam.x += (att.pos.x - cam.x) * 0.06; cam.y += (att.pos.y - cam.y) * 0.06; }
  const z = cam.zoom, cx = lw / 2, cy = lh / 2;
  const sx = (p) => (p.x - cam.x) * z + cx, sy = (p) => (p.y - cam.y) * z + cy;
  lctx.clearRect(0, 0, lw, lh);

  // associations: dotted lines, fainter as they age
  for (const e of v.edges) {
    const A = byId.get(e.a), B = byId.get(e.b); if (!A || !B) continue;
    const ax = sx(A.pos), ay = sy(A.pos), bx = sx(B.pos), by = sy(B.pos);
    if ((ax < -5 && bx < -5) || (ax > lw + 5 && bx > lw + 5) || (ay < -5 && by < -5) || (ay > lh + 5 && by > lh + 5)) continue;
    const n = Math.hypot(bx - ax, by - ay), a = 0.18 + 0.5 * (1 - e.age / v.maxAge);
    for (let i = 3; i < n - 3; i += 2) put(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, pal.edge, a);
  }
  // concepts: a glyph each. A fading concept is dimmer, a recalled or hot one brighter.
  const gm = glyphModel(nodes);
  for (const n of nodes) {
    const x = sx(n.pos), y = sy(n.pos); if (x < -4 || y < -4 || x > lw + 4 || y > lh + 4) continue;
    const c = n.tone === 'r' ? pal.red : pal.neon, active = n.id === v.winner, sel = n.id === selected;
    const bright = 0.35 + 0.65 * Math.min(1, n.S ?? 0.5) + Math.min(0.25, (n.heat || 0) * 0.05);
    if (z >= 0.7) {
      drawGlyph(x, y, n.w, gm, c, Math.min(1, active ? 1 : bright));
      put(x, y, COL.cream, Math.min(0.9, 0.2 + 0.5 * (n.S ?? 0.5)));
    } else put(x, y, c, Math.min(1, bright));
    if (active) for (let k = -4; k <= 4; k++) { const a = 0.5 + 0.4 * Math.sin(now / 200); put(x + k, y - 4, COL.cream, a); put(x + k, y + 4, COL.cream, a); put(x - 4, y + k, COL.cream, a); put(x + 4, y + k, COL.cream, a); }
    if (sel) for (let k = -5; k <= 5; k++) { put(x + k, y - 5, COL.cream, 1); put(x + k, y + 5, COL.cream, 1); put(x - 5, y + k, COL.cream, 1); put(x + 5, y + k, COL.cream, 1); }
  }
  // dreams: ghosts of things she imagined, joined to the two concepts they came from
  for (let i = ghosts.length - 1; i >= 0; i--) {
    const gh = ghosts[i], age = (performance.now() - gh.born) / gh.life;
    if (age >= 1) { ghosts.splice(i, 1); continue; }
    const x = sx(gh.pos), y = sy(gh.pos), a = (1 - age) * (0.6 + 0.4 * Math.sin(now / 90 + i));
    for (const id of gh.from) { const P = byId.get(id); if (!P) continue; const px = sx(P.pos), py = sy(P.pos), n = Math.hypot(px - x, py - y); for (let k = 2; k < n; k += 3) put(x + ((px - x) * k) / n, y + ((py - y) * k) / n, DREAM.ghost, a * 0.5); }
    drawGlyph(x, y, gh.vec, gm, DREAM.ghost, a);
  }
  // pulses: surprise (red) and hunger (grey) spreading from a concept
  for (let i = pulses.length - 1; i >= 0; i--) {
    const p = pulses[i], P = byId.get(p.id); p.r += dt * 18;
    if (!P || p.r > 36) { pulses.splice(i, 1); continue; }
    const x = sx(P.pos), y = sy(P.pos), a = (1 - p.r / 36) * 0.8;
    for (let k = 0; k < 60; k++) { const an = (k / 60) * 6.283; put(x + Math.cos(an) * p.r * z, y + Math.sin(an) * p.r * z, p.col, a); }
  }

  dctx.drawImage(bg, 0, 0);
  if (dreamMix > 0) { dctx.globalAlpha = 0.55 * dreamMix; dctx.fillStyle = DREAM.shade; dctx.fillRect(0, 0, dots.width, dots.height); dctx.globalAlpha = 1; }   // the ground darkens while she dreams
  const img = lctx.getImageData(0, 0, lw, lh).data, P = PITCH * dpr;
  for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
    const i = (y * lw + x) * 4, a = img[i + 3]; if (a < 12) continue;
    dctx.fillStyle = `rgba(${img[i]},${img[i + 1]},${img[i + 2]},${Math.min(1, a / 255 + 0.1)})`;
    dctx.beginPath(); dctx.arc((x + 0.5) * P, (y + 0.5) * P, P * (0.26 + 0.2 * (a / 255)), 0, 6.2832); dctx.fill();
  }
}

// ---------------------------------------------------------------- the memory matrix
const mcanvas = $('mcanvas');
let tab = store.get('tab', 'curve'), curveGeo = null, curveHover = null;
const ccanvas = $('ccanvas');
const alsoOn = () => [...document.querySelectorAll('[data-also]')].filter((c) => c.checked).map((c) => c.dataset.also);
function sizeCanvas(cv) {
  const d = Math.min(window.devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
  if (w < 50 || h < 50) return null;
  if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
  const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); return { c, w, h };
}
function drawM() {
  const v = V();
  if (!matrixOn) return;
  if (tab === 'curve') {
    const z = sizeCanvas(ccanvas); if (!z) return;
    const span = $('c-span').value;
    curveGeo = drawCurve(z.c, z.w, z.h, v.series || [], { last: span === 'all' ? 'all' : Number(span), also: alsoOn(), events: v.seriesEvents || [], hover: curveHover });
    return;
  }
  if (!v.rows.length) return;
  const z = sizeCanvas(mcanvas); if (!z) return;
  const win = $('m-win').value;
  geo = drawMatrix(z.c, z.w, z.h, v.rows, { window: win === 'all' ? 'all' : Number(win), mode: $('m-mode').value, pinned: pinnedId, hover: hoverId, events: v.events });
}
function setTab(t) {
  tab = t; store.set('tab', t);
  $('t-curve').classList.toggle('on', t === 'curve'); $('t-matrix').classList.toggle('on', t === 'matrix');
  $('ccanvas').hidden = t !== 'curve'; $('mcanvas').hidden = t !== 'matrix'; $('mh-curve').hidden = t !== 'curve'; $('mh-matrix').hidden = t !== 'matrix';
  $('m-detail').textContent = t === 'curve' ? 'Hover the curve to read it.' : 'Hover a column to read it, click to pin it (the map shows where it was).';
  drawM();
}
function curvePointer(ev) {
  const r = ccanvas.getBoundingClientRect(), p = pointAt(curveGeo, ev.clientX - r.left);
  curveHover = p ? p.n : null;
  $('m-detail').textContent = p ? describePoint(p) : 'Hover the curve to read it.';
  drawM();
}
function detailFor(row) {
  const zs = FEATURES.map((k) => [k, row['z_' + k]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3)
    .map(([k, x]) => `${k.replace(/_norm|_mean|_rel/, '')} ${x > 0 ? '+' : ''}${x}σ`).join(', ');
  return `#${row.id}  ${rowClock(row)}${Number.isFinite(row.utc) ? ' UTC' : ''}  ${row.place}  ·  P ${row.P}  A ${row.A}  D ${row.D}  energy ${row.energy}  hunger ${row.hunger}  ·  surprise ${row.surprise}, concepts ${row.nodes}, facts ${row.known}  ·  ${row.provenance.split(',')[0]}  ·  largest deviations: ${zs}${row.told ? '  ·  told: ' + row.told.slice(0, 80) : ''}`;
}
function matrixPointer(ev, click) {
  const v = V(); if (tab !== 'matrix' || !geo || !v.rows.length) return;
  const r = mcanvas.getBoundingClientRect(), h = hit(geo, v.rows, ev.clientX - r.left, ev.clientY - r.top);
  hoverId = h ? h.row.id : null;
  if (h && click) {
    pinnedId = pinnedId === h.row.id ? null : h.row.id;
    if (map && pinnedId != null) { map.setMe({ lat: h.row.lat, lon: h.row.lon }); map.map.easeTo({ center: [h.row.lon, h.row.lat], duration: 500 }); }
  }
  const row = h ? h.row : pinnedId != null ? v.rows.find((x) => x.id === pinnedId) : null;
  $('m-detail').textContent = row ? detailFor(row) + (pinnedId === row.id ? '  [pinned]' : '') : 'Hover a column to read it, click to pin it (the map shows where it was).';
  drawM();
}

// ---------------------------------------------------------------- controls
// every control goes to whichever mind is in charge
async function ctl(patch) {
  if (patch.dream) lastDreamAt = performance.now();
  if (mode === 'remote') {
    try { const r = await fetch(remote.base + '/control', { method: 'POST', headers: { 'content-type': 'application/json', ...(store.get('code', '') ? { 'x-ants-code': store.get('code', '') } : {}) }, body: JSON.stringify(patch) }); if (patch.move) forgetGlide(); return await r.json().catch(() => null); } catch (e) { $('g-note').textContent = 'control failed: ' + e.message; if (patch.move) throw e; return null; }
  }
  if (patch.rate != null) { rate = patch.rate; schedule(); }
  if (patch.pace != null) { local.walker.speed = patch.pace; local.pace = patch.pace; }
  let moved; if (patch.move) { moved = local.moveTo(patch.move, { by: 'jasmine', reason: patch.move.reason }); if (!moved.ok) throw new Error(moved.error); if (!moved.queued) forgetGlide(local.trail[local.trail.length - 1]); }
  if (patch.paused != null) playing = !patch.paused;
  let dreamt; if (patch.dream && typeof patch.dream === 'object') { dreamt = local.askDream({ by: 'audience, via Jasmine', because: patch.dream.because }); if (dreamt.ok && local.lastDream) onDream(local.lastDream); renderPanel(); }
  else if (patch.dream) { const d = local.dream(); onDream(d); renderPanel(); }
  if (patch.restart) { newLocal(seed + 1); if (map) map.setTrail([]); }
  applyLocalSettings();
  return { move: moved, dream: dreamt };
}
function syncControls(m) {
  if (mode !== 'remote' || !m.cfg) return;
  $('b-play').textContent = m.cfg.paused ? 'PLAY' : 'PAUSE';
  if (m.settings && m.settings.source) $('s-input').value = m.settings.source;
}
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }

function setMode(m) {
  mode = m; $('s-source').value = m; $('l-input').hidden = m !== 'remote'; store.set('mind', m);
  { const sw = document.getElementById('sw-bg'), lb = document.getElementById('mind-label'); if (sw) sw.checked = m === 'remote'; if (lb) lb.textContent = m === 'remote' ? 'MIND: BACKGROUND' : 'MIND: THIS PAGE'; }
  pinnedId = null; hoverId = null; selected = null; ghosts.length = 0; pulses.length = 0; glide = { from: null, to: null, at: 0 };
  if (m === 'remote') connect(); else { disconnect(); }
  if (map) map.setTrail([]);
  $('g-dream').textContent = ''; renderPanel(); drawM();
}

function setup() {
  try { map = createMap({ container: 'gmap', label: 'YASMINE', tone: 'blue' }); } catch (e) { $('gmap').textContent = 'map unavailable'; }
  window.addEventListener('resize', layout); layout();
  $('s-speed').value = String(rate);
  newLocal();
  $('s-source').onchange = () => setMode($('s-source').value);
  { const sw = document.getElementById('sw-bg'); if (sw) sw.onchange = () => setMode(sw.checked ? 'remote' : 'local'); }
  $('s-input').onchange = () => ctl({ source: $('s-input').value });
  $('b-play').onclick = () => { if (mode === 'remote') { const paused = $('b-play').textContent === 'PAUSE'; ctl({ paused }); $('b-play').textContent = paused ? 'PLAY' : 'PAUSE'; } else { playing = !playing; $('b-play').textContent = playing ? 'PAUSE' : 'PLAY'; } };
  $('b-step').onclick = () => { if (mode === 'local') { const p = playing; playing = true; localStep().finally(() => { playing = p; }); } };
  $('s-speed').onchange = () => ctl({ rate: Number($('s-speed').value) });
  $('s-pace').onchange = () => ctl({ pace: Number($('s-pace').value) });
  $('s-light').onchange = () => { if (mode === 'remote') ctl({ light: $('s-light').value }); else applyLocalSettings(); };
  $('c-rain').onchange = () => { if (mode === 'remote') ctl({ rain: $('c-rain').checked }); else applyLocalSettings(); };
  $('b-dream').onclick = () => ctl({ dream: true });
  $('b-follow').onclick = () => { follow = !follow; $('b-follow').textContent = 'FOLLOW: ' + (follow ? 'ON' : 'OFF'); };
  $('b-glyph').onclick = () => { tidy = !tidy; store.set('tidy', tidy ? '1' : '0'); $('b-glyph').textContent = 'GLYPHS: ' + (tidy ? 'TIDY' : 'TRUE'); };
  $('b-glyph').textContent = 'GLYPHS: ' + (tidy ? 'TIDY' : 'TRUE');
  $('m-mode').onchange = drawM; $('m-win').onchange = drawM; $('c-span').onchange = drawM;
  document.querySelectorAll('[data-also]').forEach((c) => { c.checked = store.get('also_' + c.dataset.also, '0') === '1'; c.onchange = () => { store.set('also_' + c.dataset.also, c.checked ? '1' : '0'); drawM(); }; });
  $('t-curve').onclick = () => setTab('curve'); $('t-matrix').onclick = () => setTab('matrix');
  ccanvas.addEventListener('mousemove', curvePointer); ccanvas.addEventListener('mouseleave', () => { curveHover = null; drawM(); });
  setTab(tab);
  mcanvas.addEventListener('mousemove', (e) => matrixPointer(e, false));
  mcanvas.addEventListener('mouseleave', () => { hoverId = null; drawM(); });
  mcanvas.addEventListener('click', (e) => matrixPointer(e, true));
  $('b-reset').onclick = () => {
    if (mode === 'remote') { if (confirm('Restart the background mind? Its memory is archived and a new one starts.')) ctl({ restart: true }); return; }
    ctl({ restart: true });
  };
  $('b-csv').onclick = async () => {
    if (mode === 'remote') { try { download('yasmine_mind_background.csv', await (await fetch(remote.base + '/rows.csv')).text(), 'text/csv'); } catch (e) { $('g-note').textContent = 'export failed: ' + e.message; } return; }
    download(`yasmine_mind_seed${seed}.csv`, toCSV(local.rows), 'text/csv');
  };
  $('b-graph').onclick = async () => {
    if (mode === 'remote') { try { download('yasmine_graph_background.json', await (await fetch(remote.base + '/graph.json')).text(), 'application/json'); } catch (e) { $('g-note').textContent = 'export failed: ' + e.message; } return; }
    const g = local.mind.gng;
    download(`yasmine_graph_seed${seed}.json`, JSON.stringify({
      nodes: g.nodes.map((n) => ({ id: n.id, label: local.labelOf(n.id), hits: n.hits, S: round(n.S), born: n.born, tone: n.tone, pos: n.pos, w: Array.from(n.w, (x) => round(x, 4)) })),
      edges: [...g.edges.values()], knowledge: local.mind.knowledge.items.map((i) => ({ id: i.id, place: i.place, text: i.text, t: i.t, source: i.source })),
    }), 'application/json');
  };
  // the canvas: drag to take the camera, wheel to zoom, click a concept to read it
  let drag = null;
  dots.addEventListener('pointerdown', (e) => { if (window.__fleshOrbit) return; drag = { x: e.clientX, y: e.clientY, moved: 0 }; dots.setPointerCapture(e.pointerId); dots.classList.add('drag'); });
  dots.addEventListener('pointermove', (e) => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved > 4) { follow = false; $('b-follow').textContent = 'FOLLOW: OFF'; cam.x -= dx / PITCH / cam.zoom; cam.y -= dy / PITCH / cam.zoom; }
  });
  dots.addEventListener('pointerup', (e) => {
    dots.classList.remove('drag');
    if (drag && drag.moved <= 4) {
      const r = dots.getBoundingClientRect(), wx = cam.x + ((e.clientX - r.left) / PITCH - lw / 2) / cam.zoom, wy = cam.y + ((e.clientY - r.top) / PITCH - lh / 2) / cam.zoom;
      let best = null, bd = 5 / cam.zoom; for (const n of V().nodes) { const d = Math.hypot(n.pos.x - wx, n.pos.y - wy); if (d < bd) { bd = d; best = n; } }
      selected = best ? best.id : null; renderPanel();
    }
    drag = null;
  });
  dots.addEventListener('wheel', (e) => { if (window.__fleshOrbit) return; e.preventDefault(); cam.zoom = Math.min(3, Math.max(0.3, cam.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12))); }, { passive: false });
  // the flesh: her body, grown from this same graph and drawn over the dots, whose own canvas is its background (so that the dots keep the page's own drawing, panning and zooming)
  let flesh = null; const wantFlesh = () => new URLSearchParams(location.search).get('flesh') !== '0' && store.get('flesh_all', '1') === '1';
  async function setFlesh(on) {
    store.set('flesh_all', on ? '1' : '0'); $('b-flesh').textContent = 'FLESH: ' + (on ? 'ON' : 'OFF');
    if (!on) { if (flesh) { flesh.unmount(); flesh = null; } document.body.classList.remove('body-on'); return; }
    if (flesh) return;
    try {
      const { mountBody } = await import('./embed/body-embed.js');
      flesh = mountBody($('body3d'), { getView: () => V(), background: dots, mediapipeBase: './body-app/mediapipe', orientUrl: mode === 'remote' ? remote.base : null, orbitDom: dots });
      document.body.classList.add('body-on'); window.fleshBody = flesh; if (!document.body.classList.contains('term-open')) showEnter();
    } catch (e) { $('b-flesh').textContent = 'FLESH: N/A'; console.warn('the flesh could not start:', e.message); }
  }
  $('b-flesh').onclick = () => setFlesh(!flesh);
  const startFlesh = () => { if (wantFlesh()) setFlesh(true); else $('b-flesh').textContent = 'FLESH: OFF'; };
  const wantMind = new URLSearchParams(location.search).get('mind');
  if (wantMind === 'background') setMode('remote');
  if (wantMind !== 'page' && wantMind !== 'background' && store.get('mind', '') !== 'page') { // both pages show the one that runs in the background, when there is one (so that they agree); else each runs its own in the page
    fetch(daemonBase() + '/state', { signal: AbortSignal.timeout(2500) }).then((r) => { if (r.ok) setMode('remote'); }).catch(() => {}).finally(startFlesh);
  } else startFlesh();
  jas = initJasmine(jasmineHost());
  setTimeout(() => warmProbes(), 2500);
  terminalUI(); mapUI(); bodyControls(); keys(); leaving();
  schedule();
  requestAnimationFrame(frame);
  window.garden = { mapInfo() { if (!map || !glide.to) return null; const c = map.map.getCanvas(), q = map.map.project([glide.to.lon, glide.to.lat]); return { zoom: +map.map.getZoom().toFixed(2), x: Math.round(q.x), y: Math.round(q.y), w: c.clientWidth, h: c.clientHeight, mps: Math.round(mps) }; }, glyphStats() { const ns = V().nodes, m = glyphModel(ns), q = (arr) => arr.map((v) => (v > 0.18 ? Math.round(v * 3) : 0)).join(''); const was = tidy; const out = {}; for (const t of [false, true]) { tidy = t; out[t ? 'tidy' : 'true'] = new Set(ns.map((n) => q(glyphCells(n.w, m)))).size; } tidy = was; out.nodes = ns.length; return out; }, get local() { return local; }, get view() { return V(); }, get mode() { return mode; }, step: localStep, cam, ctl, setMode };
}
// How much there is to learn at each place Jasmine may choose (api/probe.js: Wikipedia articles within 500 m, in the editions of the place's languages and English). Asked once a day for each place, kept in this
// browser, and filled in quietly after the page has started; a question put before that waits a few seconds for what is missing.
const PROBES_KEY = 'probes_v1', PROBE_TTL = 24 * 3600000;
let probes = (() => { try { return JSON.parse(store.get(PROBES_KEY, '{}')) || {}; } catch { return {}; } })(), probing = null;
const probeFresh = (id) => probes[id] && Date.now() - probes[id].at < PROBE_TTL;
function warmProbes() {
  if (probing) return probing;
  const todo = GAZETTEER.filter((p) => !probeFresh(p.id));
  if (!todo.length) return Promise.resolve();
  probing = (async () => {
    for (let i = 0; i < todo.length; i += 6) {
      const chunk = todo.slice(i, i + 6);
      try {
        const r = await fetch('/api/probe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ radius: 500, points: chunk.map((p) => ({ id: p.id, lat: p.lat, lon: p.lon })) }) });
        if (r.ok) for (const x of (await r.json()).results) if (x && x.id && Number.isFinite(x.count)) probes[x.id] = { count: x.count, counts: x.counts, langs: x.langs, at: Date.now() };
      } catch { /* the next question tries again */ }
      store.set(PROBES_KEY, JSON.stringify(probes));
      await new Promise((r) => setTimeout(r, 500));
    }
  })().finally(() => { probing = null; });
  return probing;
}
async function probesNow() { if (GAZETTEER.some((p) => !probeFresh(p.id))) await Promise.race([warmProbes(), new Promise((r) => setTimeout(r, 12000))]); return probes; }

// Jasmine's hands (web/jasmine_ui.js, web/agent.js): the places and numbers she is given, and the one thing that carries out a step.
// Nothing here reaches Yasmine's body or mind: a step moves her, or sets the light, the rain, her pace, pauses her, or has her dream.
let jas = null;
const START_AT = { lat: 51.5102, lon: -0.2446 };
const hereNow = () => (mode === 'local' && local ? local.walker.pos : V().pos) || START_AT;
let remoteVisited = []; const thinSpots = [];   // the background mind's list of where she has been; places chosen by Jasmine where Wikipedia has almost nothing (this page only)
const visitedNow = () => visitedPoints(local ? local.moves : [], hereNow(), thinSpots.map((t) => ({ ...t, why: 'tried: almost nothing written there' })));
function jasmineHost() {
  const choose = (sel, v) => { const o = [...sel.options].map((x) => Number(x.value)).filter(Number.isFinite); return String(o.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a), o[0])); };
  return {
    code: () => store.get('code', ''), setCode: (v) => store.set('code', v),
    done: () => { if (window.matchMedia('(max-width: 760px)').matches) setTimeout(() => { if (!document.getElementById('info').hidden) document.getElementById('dot').click(); }, 3500); },   // on a phone the panel gets out of the way, so that the move is seen
    cands: async () => {
      if (mode === 'remote') { try { const r = await fetch(remote.base + '/places', { signal: AbortSignal.timeout(6000) }); if (r.ok) { const j = await r.json(); remoteVisited = j.visited || []; return j.places; } } catch { /* the daemon is out of reach */ } return placeCands(null, hereNow(), [], { probes: await probesNow() }); }
      return placeCands(local && local.map ? local.map : null, hereNow(), [], { probes: await probesNow(), eatenNear: (p, r) => (local ? local.eatenNear(p, r || 500) : 0), visitedPoints: visitedNow() });
    },
    // where Yasmine has been (and the places that were tried and found bare), for Jasmine to keep away from when she chooses; check(): is a place of her own choosing one of those, and what does Wikipedia say is there
    visited: async () => (mode === 'remote' ? remoteVisited.concat(thinSpots.map((t) => ({ ...t, why: 'tried: almost nothing written there' }))) : visitedNow()),
    check: async (d) => {
      let v = { visited: false, why: '' };
      if (mode === 'remote') { try { const r = await fetch(remote.base + `/visited?lat=${d.lat}&lon=${d.lon}`, { signal: AbortSignal.timeout(4000) }); if (r.ok) v = await r.json(); } catch { /* an older mind: the points Jasmine was given have been checked on the server */ } }
      else v = visitedAt(d, visitedNow(), (p, r) => (local ? local.eatenNear(p, r) : 0));
      if (v.visited) return v;
      const tried = visitedAt(d, thinSpots.map((t) => ({ ...t, why: 'tried: almost nothing written there' })));
      if (tried.visited) return tried;
      let count = null;
      try {
        const r = await fetch('/api/probe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ radius: 500, points: [{ id: 'dest', lat: d.lat, lon: d.lon }] }), signal: AbortSignal.timeout(15000) });
        if (r.ok) { const x = ((await r.json()).results || [])[0]; if (x && Number.isFinite(x.count)) count = x.count; }
      } catch { /* not checked */ }
      const thin = count !== null && count < 3;
      if (thin) { thinSpots.push({ name: d.name, lat: d.lat, lon: d.lon }); if (thinSpots.length > 20) thinSpots.shift(); }
      return { visited: false, why: '', count, thin };
    },
    // everything Jasmine, her twin, is told of Yasmine (web/twin.js); the background mind builds the same from its own session (GET /twin)
    twin: async () => {
      const near = nearestName(hereNow()), nearTxt = near ? `${near.name}, ${near.km} km away` : '';
      if (mode === 'remote') { try { const r = await fetch(remote.base + '/twin', { signal: AbortSignal.timeout(4000) }); if (r.ok) return await r.json(); } catch { /* an older mind, or out of reach */ } return null; }
      return local ? twinContext(local.snapshot(0), { near: nearTxt }) : null;
    },
    state: () => { const v = V(), near = nearestName(hereNow()); return stateOf(v, { near: near ? `${near.name}, ${near.km} km away` : '', windows_starving: mode === 'local' && local ? local.starving : null, paused: $('b-play').textContent.trim() !== 'PAUSE' }); },
    apply: async (s) => {
      if (s.kind === 'move') {
        // a move counts only when the mind says it has made it: a background mind that is an older version ignores what it does not know and still answers ok
        const r = await ctl({ move: { ...s.dest, reason: s.why } });
        if (!r || !r.move) throw new Error(mode === 'remote' ? 'the background mind did not take the move (it is an older version: stop it and start mind_daemon.mjs again, or switch MIND off in the red dot\'s panel to use the Yasmine in this page)' : 'the move was not made');
        if (r.move.ok === false) throw new Error(r.move.error || 'the move was refused');
        return r.move.queued ? ' (when this window ends)' : '';
      }
      if (s.kind === 'light') { $('s-light').value = s.value; $('s-light').dispatchEvent(new Event('change')); }
      else if (s.kind === 'rain') { $('c-rain').checked = s.value; $('c-rain').dispatchEvent(new Event('change')); }
      else if (s.kind === 'pause' || s.kind === 'resume') { const playingNow = $('b-play').textContent.trim() === 'PAUSE'; if ((s.kind === 'resume') !== playingNow) $('b-play').click(); }
      else if (s.kind === 'dream') {
        // a dream a person asked for: the mind keeps the gap between two, records it and marks it (☾); a mind that does not know this (an older daemon) does not answer for it, and nothing is claimed
        const r = await ctl({ dream: { because: s.because } }), d = r && r.dream;
        if (!d) throw new Error(mode === 'remote' ? 'the background mind did not take the dream (it is an older version: start mind_daemon.mjs again)' : 'the dream was not had');
        if (!d.ok) throw new Error(d.error || 'the dream was refused');
      }
      return '';
    },
  };
}

// The terminal: a drawer from the bottom edge, with five tabs (TALK, MIND, RUN, WORLD, SYSTEM). It has no handle: the red ring (top left) opens and closes it, and so does the key T. Open, it is as tall as it was left (half the screen at first),
// and the grip on its top edge pulls it taller or shorter. While it is out the stage is moved up (CSS, from --th), so that the body sits in the space that is left; pulled in, the stage has nothing over it but the map and her last words.
// What the page opened as is remembered: the drawer is closed in the exhibition, and open in the terminal.
function insets() {
  const root = document.documentElement, mc = document.getElementById('mapcard'), st = mc.dataset.state, phone = matchMedia('(max-width: 760px)').matches, H = window.innerHeight;
  const res = st === 'wide' ? Math.min(H * (phone ? 0.34 : 0.36), phone ? 1e9 : 320) + 12 : st === 'card' && phone ? H * 0.18 + 12 : 0;   // what the map takes from the stage (a card in a corner takes none on a desk)
  root.style.setProperty('--mapres', Math.round(res) + 'px');
  document.body.classList.toggle('map-card', st === 'card');
}
let termState = 'closed', termTab = store.get('term_tab', 'talk'), termApi = null;
function terminalUI() {
  const term = document.getElementById('term'), grip = document.getElementById('t-grip'), dot = document.getElementById('dot'), root = document.documentElement;
  const tabs = [...document.querySelectorAll('#t-tabs button')], panes = [...document.querySelectorAll('.tpane')];
  const phone = () => matchMedia('(max-width: 760px)').matches;
  const bounds = () => { const H = window.innerHeight; return { min: 170, max: Math.round(H - (phone() ? 64 : 56)), dflt: Math.round(Math.min(H * (phone() ? 0.54 : 0.46), 520)) }; };
  let want = Number(store.get('term_h', 0)) || 0;   // the height it was pulled to, and is opened at
  const openH = () => { const b = bounds(); return Math.max(b.min, Math.min(b.max, want || b.dflt)); };
  const heightNow = () => term.getBoundingClientRect().height;
  const setH = (px) => { root.style.setProperty('--th', Math.round(px) + 'px'); };
  const syncRun = () => { matrixOn = termState !== 'closed' && termTab === 'run'; if (matrixOn) requestAnimationFrame(drawM); };
  function setState(st, remember = true) {
    termState = st; term.dataset.state = st; document.body.classList.toggle('term-open', st !== 'closed'); dot.setAttribute('aria-expanded', String(st !== 'closed'));
    setH(st === 'closed' ? 0 : openH());
    if (remember) store.set('ui', st === 'closed' ? 'exhibition' : 'terminal');
    if (st !== 'closed') { const e = document.getElementById('enter'); if (e) e.hidden = true; }
    syncRun(); setTimeout(() => { if (map) map.resize(); drawM(); }, 320);
  }
  function setTermTab(t) {
    termTab = t; store.set('term_tab', t);
    tabs.forEach((b) => { const on = b.dataset.tab === t; b.setAttribute('aria-selected', String(on)); b.classList.toggle('on', on); });
    panes.forEach((p) => { p.hidden = p.dataset.pane !== t; });
    syncRun();
  }
  const toggle = () => setState(termState === 'closed' ? 'open' : 'closed');
  tabs.forEach((b) => { b.onclick = () => setTermTab(b.dataset.tab); });
  // the grip on its top edge: drag to any height (it keeps that height the next time it is opened; pulled right down, it closes)
  let drag = null;
  grip.addEventListener('pointerdown', (e) => { drag = { y: e.clientY, h: heightNow() }; try { grip.setPointerCapture(e.pointerId); } catch { /* a pointer that has gone */ } document.body.classList.add('dragging'); });
  grip.addEventListener('pointermove', (e) => { if (drag) setH(Math.max(0, Math.min(bounds().max, drag.h + drag.y - e.clientY))); });
  const release = () => { if (!drag) return; drag = null; document.body.classList.remove('dragging'); const h = heightNow(); if (h < 110) { setState('closed'); return; } want = Math.max(bounds().min, Math.round(h)); store.set('term_h', String(want)); setH(want); setTimeout(() => { drawM(); }, 50); };
  grip.addEventListener('pointerup', release); grip.addEventListener('pointercancel', release);
  dot.onclick = toggle;
  window.addEventListener('resize', () => { setH(termState === 'closed' ? 0 : openH()); insets(); });
  setTermTab(termTab); insets();
  document.body.classList.add('dragging');   // no sliding in at load: the drawer is there as it was left
  setState(document.body.classList.contains('terminal') ? 'open' : 'closed', false);   // the page opened as the terminal (?ui=terminal, or as it was left)
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove('dragging')));
  termApi = { toggle, open: (t) => { if (t) setTermTab(t); if (termState === 'closed') setState('open'); }, close: () => setState('closed'), tab: setTermTab };
}
// The map: a card on the stage that is pulled out and in. Three sizes: a tab, a card, and wide (the whole width). Drag its top edge up or down, or use the two arrows; M puts it away and brings it back.
// What it shows: the map, or her face, in turns. Unlocked, the face comes up when her expression changes and goes back to the map after three seconds in which it did not change; the lock keeps what is
// shown (tap the card's top bar to switch between the two by hand). Wide shows both, the map on the left and the face on the right.
function mapUI() {
  const mc = document.getElementById('mapcard'), head = document.getElementById('map-head'), order = ['tab', 'card', 'wide'], sw = document.getElementById('sw-map'), lockB = document.getElementById('map-lock');
  let st = store.get('map_state', null) || (store.get('map_on', '1') === '1' ? 'card' : 'tab'), last = st === 'tab' ? 'card' : st;
  let lock = store.get('map_lock', '0') === '1', view = lock && store.get('map_view', 'map') === 'face' ? 'face' : 'map', sig = null, faceUntil = 0;
  const showView = (v) => { if (v === view) return; view = v; mc.dataset.view = v; store.set('map_view', v); if (v === 'map') setTimeout(() => { if (map) map.resize(); }, 40); };
  const setLock = (on) => { lock = on; store.set('map_lock', on ? '1' : '0'); lockB.setAttribute('aria-pressed', String(on)); lockB.title = on ? 'locked: it keeps what is shown (tap to let the face and the map take turns)' : 'lock: keep what is shown'; };
  function set(next) {
    st = next; if (st !== 'tab') last = st; mc.dataset.state = st; store.set('map_state', st); store.set('map_on', st === 'tab' ? '0' : '1'); if (sw) sw.checked = st !== 'tab';
    insets(); setTimeout(() => { if (map) map.resize(); }, 320);
  }
  const step = (d) => set(order[Math.max(0, Math.min(2, order.indexOf(st) + d))]);
  document.getElementById('map-less').onclick = (e) => { e.stopPropagation(); step(-1); };
  document.getElementById('map-more').onclick = (e) => { e.stopPropagation(); step(1); };
  lockB.onclick = (e) => { e.stopPropagation(); setLock(!lock); };
  let drag = null;
  head.addEventListener('pointerdown', (e) => { if (e.target.closest('.mbtn')) return; drag = { y: e.clientY, moved: 0, done: false }; try { head.setPointerCapture(e.pointerId); } catch { /* a pointer that has gone */ } document.body.classList.add('dragging'); });
  head.addEventListener('pointermove', (e) => { if (!drag || drag.done) return; const dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.abs(dy)); if (dy < -28) { drag.done = true; step(1); } else if (dy > 28) { drag.done = true; step(-1); } });
  head.addEventListener('pointerup', () => { if (!drag) return; const d = drag; drag = null; document.body.classList.remove('dragging'); if (d.moved <= 6 && !d.done) { if (st === 'tab') set('card'); else showView(view === 'map' ? 'face' : 'map'); } });
  if (sw) sw.onchange = () => setMap(sw.checked);
  // her face takes the card when her expression changes, for as long as it keeps changing and three seconds after
  setInterval(() => {
    if (document.hidden) return;
    const now = performance.now(), cur = expressionOf(faceNow());
    if (!lock) {
      if (sig !== null && cur !== sig) { faceUntil = now + 3000; showView('face'); }
      else if (view === 'face' && now > faceUntil) showView('map');
    }
    sig = cur;
  }, 250);
  setMapImpl = (on) => set(on ? last : 'tab');
  mc.dataset.state = st; mc.dataset.view = view; setLock(lock); if (sw) sw.checked = st !== 'tab'; insets(); setTimeout(() => { if (map) map.resize(); }, 400);
}
let setMapImpl = () => {};
const mapIsOn = () => document.getElementById('mapcard').dataset.state !== 'tab';
function setMap(on) { setMapImpl(on); }

// The body's own controls, which are in SYSTEM now (they were a row of buttons over the body), and the red ring: solid while the camera is on (a camera must never be on without saying so; its notice
// stays at the top left of the stage while it is), and pulled to open the terminal.
function bodyControls() {
  const dot = document.getElementById('dot'), $b = (id) => document.getElementById(id), camB = $b('sw-cam-btn'), fakeB = $b('b-fakecam'), gyroB = $b('b-gyro'), orbitB = $b('b-orbit'), legendB = $b('b-legend');
  const flesh = () => window.fleshBody || null, noEnter = () => { const e = $b('enter'); if (e) e.hidden = true; };
  let wasOn = false, noticeTimer = null;
  setInterval(() => {
    const f = flesh(), m = f ? f.store.cam.mode : 'off', on = m !== 'off';
    dot.classList.toggle('cam-on', on); document.body.classList.toggle('cam-live', on);
    if (on && !wasOn) { document.body.classList.add('cam-notice'); clearTimeout(noticeTimer); noticeTimer = setTimeout(() => document.body.classList.remove('cam-notice'), 7000); }   // with the terminal pulled in, the notice is shown for a moment (the ring stays solid)
    wasOn = on;
    if (!f) return;
    camB.setAttribute('aria-pressed', String(m === 'camera')); camB.classList.toggle('on', m === 'camera');
    fakeB.setAttribute('aria-pressed', String(m === 'fake')); fakeB.classList.toggle('on', m === 'fake');
    gyroB.hidden = !f.gyroSupported(); gyroB.classList.toggle('on', Boolean(f.store.orient.active)); gyroB.setAttribute('aria-pressed', String(Boolean(f.store.orient.active)));
    orbitB.classList.toggle('on', Boolean(f.store.orbit)); orbitB.setAttribute('aria-pressed', String(Boolean(f.store.orbit)));
  }, 400);
  camB.onclick = () => { const f = flesh(); if (!f) return; noEnter(); if (f.store.cam.mode === 'camera') f.stopCamera(); else f.startCamera(); };
  fakeB.onclick = () => { const f = flesh(); if (!f) return; noEnter(); if (f.store.cam.mode === 'fake') f.stopCamera(); else f.startFake(); };
  gyroB.onclick = () => { const f = flesh(); if (!f) return; if (f.store.orient.active) f.stopGyro(); else f.startGyro(); };
  orbitB.onclick = () => { const f = flesh(); if (f) f.setOrbit(!f.store.orbit); };
  legendB.onclick = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l' }));
  $b('b-recentre').onclick = () => { if (flesh()) flesh().recentre(); };
}
// Leaving the page (to the map page, or anywhere): her body, the camera, the gyroscope, the microphone, her voice and the link to a background mind all stop, so that nothing goes on behind it
// (a phone keeps a page it has left in memory, and a Yasmine that is still running there is what brought one down). A page that comes back from that memory is loaded again.
function leaving() {
  // her graphics are let go with the page: the body's and the map's WebGL contexts are given up at once (a canvas taken out of the page keeps its context, and the memory of it, until it is collected), and the big canvases are made small
  const loseGL = (c) => { try { const gl = c.getContext('webgl2') || c.getContext('webgl'); const x = gl && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch { /* none */ } };
  const stopAll = () => {
    dead = true;
    document.querySelectorAll('#body3d canvas, .maplibregl-canvas').forEach(loseGL);
    try { const f = window.fleshBody; if (f) { f.stopGyro(); f.unmount(); window.fleshBody = null; } } catch { /* not running */ }
    try { if (map) map.map.remove(); } catch { /* none */ }
    try { if (jas) jas.stop(); } catch { /* none */ }
    clearInterval(timer); disconnect();
    for (const c of [dots, low, bg, fcv, mcanvas, ccanvas]) { try { if (c) { c.width = 0; c.height = 0; } } catch { /* none */ } }
  };
  window.addEventListener('pagehide', stopAll);
  window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
}
// A keyboard does what the terminal does: T the terminal, F flesh, M map, D dream now, P pause, R reset the camera, J talk to Jasmine, C camera, V fake camera, G gyroscope (L, the body's legend, is the body's own)
function keys() {
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || (e.target && e.target.closest && e.target.closest('input, select, textarea'))) return; const k = e.key.toLowerCase();
    if (k === 'f') $('b-flesh').click();
    else if (k === 'm') setMap(!mapIsOn());
    else if (k === 't' || k === 'h') termApi.toggle();
    else if (k === 'd') ctl({ dream: true });
    else if (k === 'p') $('b-play').click();
    else if (k === 'r') { follow = true; cam.zoom = 1.2; }
    else if (k === 'j' && jas) { termApi.open('talk'); jas.toggleListen(); }
    else if (k === 'c') document.getElementById('sw-cam-btn').click();
    else if (k === 'v') document.getElementById('b-fakecam').click();
    else if (k === 'g' && window.fleshBody) document.getElementById('b-gyro').click();
  });
}
setup();
