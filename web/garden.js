// The Quiet Garden: what Yasmine thinks, drawn as it is being formed. An endless dot-matrix canvas shows the real
// state of her small learning mind (learn.js): every glyph is a concept her Growing Neural Gas has grown, the pattern in
// it is that concept's own vector read out, every line is an association, and when she dreams the things she imagines
// (points between two linked concepts) appear as ghosts and she learns a little from them. Her mood comes out of how
// the learning is going (prediction error falling = pleasure, a big surprise = arousal, hunger = no new facts lately).
// The senses are SIMULATED from the map (simsense.js); the facts she is told are real Wikipedia text (/api/knowledge).
import { createMap } from './map.js';
import { poisAround } from './tiles.js';
import { distanceM } from './heat.js';
import { Baselines, FEATURES, toCSV } from './affect.js';
import { rng, lightPhaseAt, placeContext, synthFeatures, Walker } from './simsense.js';
import { Mind } from './learn.js';
import { drawMatrix, hit, clockOf } from './matrix.js';

const $ = (id) => document.getElementById(id);
const START = { lat: 51.5102, lon: -0.2446 }; // between Acton and White City
const PITCH = 6;                               // css pixels between dots
const COL = { neon: '#3dff8f', red: '#e0121f', cream: '#efe6d2', smoke: '#8d948c', edge: '#1b9a6b' };
const DIMS = [...FEATURES, ...Array.from({ length: 32 }, () => 'facts')];

let run = null, playing = true, rate = 1, busy = false, map = null, timer = null;
let matrixOn = true, geo = null, hoverId = null, pinnedId = null, follow = true;
const cam = { x: 0, y: 0, zoom: 1.2 };

// ---------------------------------------------------------------- one run
function newRun(seed = 7) {
  const rnd = rng(seed);
  run = {
    seed, rnd, walker: new Walker(START, rng(seed + 1), Number($('s-pace').value)), baselines: new Baselines(), mind: new Mind({ seed }),
    rows: [], events: [], t: 0, n: 0, hour0: 17.5, pois: [], poisAt: null, kfetching: new Set(), kcells: new Set(), articles: new Map(),
    told: [], labels: new Map(), ghosts: [], pulses: [], prevPos: { ...START }, curPos: { ...START }, stepAt: performance.now(),
    trail: [{ lon: START.lon, lat: START.lat }], selected: null, winner: null, last: { P: 0, A: 0, D: 0, hunger: 0, surprise: 0, nodes: 0, known: 0 }, clock: '', env: '', placeName: '',
  };
  cam.x = 0; cam.y = 0; $('g-dream').textContent = ''; $('g-told').innerHTML = '';
}

function lightNow() { const sel = $('s-light').value; return sel === 'auto' ? lightPhaseAt((run.hour0 + run.t / 3600) % 24) : sel; }

async function loadPois(pos) {
  if (run.poisAt && distanceM(pos.lat, pos.lon, run.poisAt.lat, run.poisAt.lon) < 200) return;
  run.poisAt = { ...pos };
  try { run.pois = await poisAround(pos.lon, pos.lat, 400); } catch (e) { $('g-note').textContent = 'places unavailable: ' + e.message; }
}

// real Wikipedia facts for the neighbourhood, fetched a cell at a time (about 280 m), never more than two at once
async function ensureKnowledge(pos) {
  const key = Math.round(pos.lat * 400) + ',' + Math.round(pos.lon * 400);
  if (run.kcells.has(key) || run.kfetching.has(key) || run.kfetching.size >= 2) return;
  run.kfetching.add(key);
  try {
    const r = await fetch(`/api/knowledge?lat=${pos.lat.toFixed(4)}&lon=${pos.lon.toFixed(4)}&radius=300`);
    if (!r.ok) throw new Error('knowledge ' + r.status);
    for (const p of (await r.json()).places || []) if (p.facts.length && !run.articles.has(p.name)) run.articles.set(p.name, { name: p.name, lat: p.lat, lon: p.lon, facts: p.facts, idx: 0 });
    run.kcells.add(key);
  } catch (e) { run.kcells.add(key); $('g-note').textContent = 'no facts here: ' + e.message; }
  finally { run.kfetching.delete(key); }
}

function nearestArticle(pos, within = 150) {
  let best = null, bd = within;
  for (const a of run.articles.values()) { const d = distanceM(pos.lat, pos.lon, a.lat, a.lon); if (d < bd) { bd = d; best = a; } }
  return best;
}

function tally(nodeId, label) {
  if (!nodeId || !label) return;
  const m = run.labels.get(nodeId) || run.labels.set(nodeId, new Map()).get(nodeId);
  m.set(label, (m.get(label) || 0) + 1);
}
function labelOf(nodeId) {
  const m = run.labels.get(nodeId); if (!m) return 'something I have not named';
  let best = '', bc = 0; for (const [k, c] of m) if (c > bc) { bc = c; best = k; } return best;
}

const round = (x, n = 3) => Math.round(x * 10 ** n) / 10 ** n;

async function step() {
  if (!run || busy) return;
  busy = true;
  try {
    const dt = 10;
    if (!run.pois.length) await loadPois(run.walker.pos); else loadPois(run.walker.pos);
    ensureKnowledge(run.walker.pos);
    const { pos } = run.walker.step(dt, run.pois);
    run.t += dt; run.n++;
    const light = lightNow(), raining = $('c-rain').checked;
    const ctx = placeContext(pos, run.pois, run.walker.visited);
    const feat = synthFeatures(ctx, { light, raining, speed: run.walker.speed }, run.rnd);
    const z = run.baselines.z(feat); run.baselines.update(feat);
    // what she is told: the next fact of the article she is standing at, one a window
    const art = nearestArticle(pos);
    let place = { clear: true }, label = ctx.name || 'street';
    if (art) {
      label = art.name;
      const fact = art.idx < art.facts.length ? art.facts[art.idx++] : null;
      place = { name: art.name, facts: fact ? [fact] : [] };
    }
    const out = run.mind.perceive(FEATURES.map((k) => feat[k]), place, run.t);
    if (out.inserted) { const nd = run.mind.gng.node(out.inserted); if (nd) nd.tone = out.P >= 0 ? 'g' : 'r'; run.events.push({ id: run.n, type: 'concept' }); }
    for (const nd of run.mind.gng.nodes) if (!nd.tone) nd.tone = 'g';
    tally(out.winner, label); if (out.inserted) tally(out.inserted, label);
    run.winner = out.winner;
    for (const f of out.fresh) { run.told.unshift({ t: run.t, place: place.name, fact: f.text }); run.events.push({ id: run.n, type: 'told' }); }
    if (run.told.length > 24) run.told.length = 24;
    if (out.A > 0.6) run.pulses.push({ id: out.winner, r: 0, col: COL.red });
    if (out.hunger > 0.6 && run.n % 4 === 0) run.pulses.push({ id: out.winner, r: 0, col: COL.smoke });
    run.last = out; run.placeName = label;
    const row = {
      id: run.n, t: run.t, lat: round(pos.lat), lon: round(pos.lon), place: label, light, weather: raining ? 'rain' : 'clear', provenance: 'simulated senses, real wikipedia facts',
      ...Object.fromEntries(FEATURES.map((k) => [k, round(feat[k])])),
      ...Object.fromEntries(FEATURES.map((k) => ['z_' + k, round(z[k], 2)])),
      pred_err: round(out.predErr ?? 0), quant: round(out.quant), surprise: round(out.surprise), progress: round(out.progress), nodes: out.nodes, gain: round(out.gain), known: out.known,
      depth: round(run.mind.knowledge.depth(place.name || '')), P: out.P, A: out.A, D: out.D, hunger: out.hunger, told: out.fresh[0] ? out.fresh[0].text : '',
    };
    run.rows.push(row);
    run.trail.push({ lon: pos.lon, lat: pos.lat }); if (run.trail.length > 400) run.trail.shift();
    const h = (run.hour0 + run.t / 3600) % 24;
    run.clock = String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor((h % 1) * 60)).padStart(2, '0');
    run.env = `${light}${raining ? ', rain' : ''} · ${ctx.food} food ${ctx.shops} shops ${ctx.landmarks} landmarks`;
    if (run.n % 20 === 0) dream();
    run.prevPos = run.curPos; run.curPos = { lat: pos.lat, lon: pos.lon }; run.stepAt = performance.now();
    if (map) { map.setTrail(run.trail.map((p) => [p.lon, p.lat])); if (pinnedId == null) map.setMe(pos); }
    renderPanel(row); drawM();
  } finally { busy = false; }
}

// she imagines a few things between concepts she has linked, and learns a little from them
function dream() {
  const items = run.mind.dream(3, run.rnd);
  if (!items.length) return;
  for (const it of items) run.ghosts.push({ ...it, born: performance.now(), life: 16000 });
  run.events.push({ id: run.n, type: 'dream' });
  const [a, b] = items[0].from;
  $('g-dream').textContent = `DREAM  she imagines something between “${labelOf(a)}” and “${labelOf(b)}”  (inferred: never seen)`;
}

// ---------------------------------------------------------------- the numbers beside it
const bar = (v, lo, hi, n = 14) => { const f = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); const k = Math.round(f * n); return '▮'.repeat(k) + '▯'.repeat(n - k); };
function conceptInfo(id) {
  const g = run.mind.gng, nd = g.node(id); if (!nd) return '-';
  const mean = new Float64Array(g.dim); for (const n of g.nodes) for (let i = 0; i < g.dim; i++) mean[i] += n.w[i] / g.nodes.length;
  const top = [...nd.w].map((v, i) => [DIMS[i], v - mean[i]]).filter(([k]) => k !== 'facts').sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 2)
    .map(([k, v]) => `${v > 0 ? 'more' : 'less'} ${k.replace(/_norm|_mean|_rel/, '')}`).join(', ');
  return `#${id} “${labelOf(id)}” · met ${nd.hits}× · born at window ${nd.born} · unlike the average concept: ${top || 'nothing much'}`;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function renderPanel() {
  if (!run.rows.length) return;
  $('g-clock').textContent = run.clock + '  (simulated)';
  $('g-place').textContent = run.placeName || 'between places';
  $('g-env').textContent = run.env;
  const s = run.last;
  $('g-mood').textContent = `P ${bar(s.P, -1, 1)} ${s.P.toFixed(2)}\nA ${bar(s.A, -1, 1)} ${s.A.toFixed(2)}\nD ${bar(s.D, -1, 1)} ${s.D.toFixed(2)}\nhunger ${bar(s.hunger, 0, 1, 10)} ${s.hunger.toFixed(2)}\nconcepts ${s.nodes} · facts ${s.known} · surprise ${s.surprise.toFixed(3)}`;
  $('g-think').textContent = run.selected ? 'selected ' + conceptInfo(run.selected) : run.winner ? conceptInfo(run.winner) : '-';
  $('g-told').innerHTML = run.told.slice(0, 5).map((t) => `<p><b>${esc(t.place || '')}</b> ${esc(t.fact.slice(0, 150))}</p>`).join('') || '<p>nothing yet</p>';
}

// ---------------------------------------------------------------- the endless dot canvas
const dots = $('dots'), dctx = dots.getContext('2d');
const low = document.createElement('canvas'), lctx = low.getContext('2d', { willReadFrequently: true });
let lw = 100, lh = 60, dpr = 1, bg = null;

function layout() {
  if (window.innerWidth < 50 || window.innerHeight < 50) return;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const root = document.documentElement;
  const bar_ = document.querySelector('.gbar'); if (bar_) root.style.setProperty('--barh', bar_.offsetHeight + 'px');
  const mh = matrixOn ? Math.max(280, Math.round(window.innerHeight * 0.42)) : 0;
  root.style.setProperty('--mhpx', mh + 'px'); root.style.setProperty('--mh', mh + 'px');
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

// the pattern in a concept's glyph is its own vector: a lit dot where it is above the average concept
function glyphBits(w, mean) { const out = []; for (let i = 0; i < 25; i++) { const k = (i * 7 + 3) % w.length; out.push(w[k] > mean[k] + 0.002); } return out; }

let last = performance.now(), frameN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (now - last < 33) return;
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!dots.width || !bg || !bg.width || !bg.height) { layout(); return; }
  if (!run) return;
  // the marker on the map glides between windows
  if (map && run.curPos) {
    const k = Math.min(1, (performance.now() - run.stepAt) / (1000 / rate));
    const gl = { lat: run.prevPos.lat + (run.curPos.lat - run.prevPos.lat) * k, lon: run.prevPos.lon + (run.curPos.lon - run.prevPos.lon) * k };
    map.setNarrator(gl, true);
    if (!(frameN++ % 30) && pinnedId == null) map.keepInView([gl], { bottom: 20, top: 20, side: 30 });
  }
  const g = run.mind.gng, nodes = g.nodes, byId = new Map(nodes.map((n) => [n.id, n]));
  // the camera drifts to what she is thinking of, unless you have taken it
  const att = byId.get(run.winner);
  if (follow && att) { cam.x += (att.pos.x - cam.x) * 0.06; cam.y += (att.pos.y - cam.y) * 0.06; }
  const z = cam.zoom, cx = lw / 2, cy = lh / 2;
  const sx = (p) => (p.x - cam.x) * z + cx, sy = (p) => (p.y - cam.y) * z + cy;
  lctx.clearRect(0, 0, lw, lh);

  // associations: dotted lines, fainter as they age
  for (const e of g.edges.values()) {
    const A = byId.get(e.a), B = byId.get(e.b); if (!A || !B) continue;
    const ax = sx(A.pos), ay = sy(A.pos), bx = sx(B.pos), by = sy(B.pos);
    if ((ax < -5 && bx < -5) || (ax > lw + 5 && bx > lw + 5) || (ay < -5 && by < -5) || (ay > lh + 5 && by > lh + 5)) continue;
    const n = Math.hypot(bx - ax, by - ay), a = 0.18 + 0.5 * (1 - e.age / g.o.maxAge);
    for (let i = 3; i < n - 3; i += 2) put(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, COL.edge, a);
  }
  // concepts: a glyph each
  const mean = new Float64Array(g.dim); for (const n of nodes) for (let i = 0; i < g.dim; i++) mean[i] += n.w[i] / Math.max(1, nodes.length);
  for (const n of nodes) {
    const x = sx(n.pos), y = sy(n.pos); if (x < -4 || y < -4 || x > lw + 4 || y > lh + 4) continue;
    const c = n.tone === 'r' ? COL.red : COL.neon, active = n.id === run.winner, sel = n.id === run.selected;
    if (z >= 0.7) {
      glyphBits(n.w, mean).forEach((on, i) => on && put(x - 2 + (i % 5), y - 2 + Math.floor(i / 5), c, active ? 1 : 0.75));
      put(x, y, COL.cream, 0.55);
    } else put(x, y, c, 0.9);
    if (active) for (let k = -4; k <= 4; k++) { const a = 0.5 + 0.4 * Math.sin(now / 200); put(x + k, y - 4, COL.cream, a); put(x + k, y + 4, COL.cream, a); put(x - 4, y + k, COL.cream, a); put(x + 4, y + k, COL.cream, a); }
    if (sel) for (let k = -5; k <= 5; k++) { put(x + k, y - 5, COL.cream, 1); put(x + k, y + 5, COL.cream, 1); put(x - 5, y + k, COL.cream, 1); put(x + 5, y + k, COL.cream, 1); }
  }
  // dreams: ghosts of things she imagined, joined to the two concepts they came from
  for (let i = run.ghosts.length - 1; i >= 0; i--) {
    const gh = run.ghosts[i], age = (performance.now() - gh.born) / gh.life;
    if (age >= 1) { run.ghosts.splice(i, 1); continue; }
    const x = sx(gh.pos), y = sy(gh.pos), a = (1 - age) * (0.6 + 0.4 * Math.sin(now / 90 + i));
    for (const id of gh.from) { const P = byId.get(id); if (!P) continue; const px = sx(P.pos), py = sy(P.pos), n = Math.hypot(px - x, py - y); for (let k = 2; k < n; k += 3) put(x + ((px - x) * k) / n, y + ((py - y) * k) / n, COL.cream, a * 0.5); }
    glyphBits(gh.vec, mean).forEach((on, k) => on && put(x - 2 + (k % 5), y - 2 + Math.floor(k / 5), COL.cream, a));
  }
  // pulses: surprise (red) and hunger (grey) spreading from a concept
  for (let i = run.pulses.length - 1; i >= 0; i--) {
    const p = run.pulses[i], P = byId.get(p.id); p.r += dt * 18;
    if (!P || p.r > 36) { run.pulses.splice(i, 1); continue; }
    const x = sx(P.pos), y = sy(P.pos), a = (1 - p.r / 36) * 0.8;
    for (let k = 0; k < 60; k++) { const an = (k / 60) * 6.283; put(x + Math.cos(an) * p.r * z, y + Math.sin(an) * p.r * z, p.col, a); }
  }

  dctx.drawImage(bg, 0, 0);
  const img = lctx.getImageData(0, 0, lw, lh).data, P = PITCH * dpr;
  for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
    const i = (y * lw + x) * 4, a = img[i + 3]; if (a < 12) continue;
    dctx.fillStyle = `rgba(${img[i]},${img[i + 1]},${img[i + 2]},${Math.min(1, a / 255 + 0.1)})`;
    dctx.beginPath(); dctx.arc((x + 0.5) * P, (y + 0.5) * P, P * (0.26 + 0.2 * (a / 255)), 0, 6.2832); dctx.fill();
  }
}

// ---------------------------------------------------------------- the memory matrix
const mcanvas = $('mcanvas');
function drawM() {
  if (!run || !matrixOn) return;
  const d = Math.min(window.devicePixelRatio || 1, 2), w = mcanvas.clientWidth, h = mcanvas.clientHeight;
  if (w < 50 || h < 50 || !run.rows.length) return;
  if (mcanvas.width !== Math.round(w * d) || mcanvas.height !== Math.round(h * d)) { mcanvas.width = Math.round(w * d); mcanvas.height = Math.round(h * d); }
  const c = mcanvas.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
  const win = $('m-win').value;
  geo = drawMatrix(c, w, h, run.rows, { window: win === 'all' ? 'all' : Number(win), mode: $('m-mode').value, pinned: pinnedId, hover: hoverId, events: run.events });
}
function detailFor(row) {
  const zs = FEATURES.map((k) => [k, row['z_' + k]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3)
    .map(([k, v]) => `${k.replace(/_norm|_mean|_rel/, '')} ${v > 0 ? '+' : ''}${v}σ`).join(', ');
  return `#${row.id}  ${clockOf(row.t)}  ${row.place}  ·  P ${row.P}  A ${row.A}  D ${row.D}  hunger ${row.hunger}  ·  surprise ${row.surprise}, concepts ${row.nodes}, facts ${row.known}  ·  largest deviations: ${zs}${row.told ? '  ·  told: ' + row.told.slice(0, 90) : ''}`;
}
function matrixPointer(ev, click) {
  if (!geo || !run) return;
  const r = mcanvas.getBoundingClientRect(), h = hit(geo, run.rows, ev.clientX - r.left, ev.clientY - r.top);
  hoverId = h ? h.row.id : null;
  if (h && click) {
    pinnedId = pinnedId === h.row.id ? null : h.row.id;
    if (map && pinnedId != null) { map.setMe({ lat: h.row.lat, lon: h.row.lon }); map.map.easeTo({ center: [h.row.lon, h.row.lat], duration: 500 }); }
  }
  const row = h ? h.row : pinnedId != null ? run.rows.find((x) => x.id === pinnedId) : null;
  $('m-detail').textContent = row ? detailFor(row) + (pinnedId === row.id ? '  [pinned]' : '') : 'Hover a column to read it, click to pin it (the map shows where it was).';
  drawM();
}

// ---------------------------------------------------------------- controls
function schedule() { clearInterval(timer); timer = setInterval(() => playing && step(), 1000 / rate); }
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }

function setup() {
  try { map = createMap({ container: 'gmap' }); } catch (e) { $('gmap').textContent = 'map unavailable'; }
  window.addEventListener('resize', layout); layout();
  newRun();
  $('b-play').onclick = () => { playing = !playing; $('b-play').textContent = playing ? 'PAUSE' : 'PLAY'; };
  $('b-step').onclick = () => step();
  $('s-speed').onchange = () => { rate = Number($('s-speed').value); schedule(); };
  $('s-pace').onchange = () => { run.walker.speed = Number($('s-pace').value); };
  $('b-dream').onclick = () => run && dream();
  $('b-follow').onclick = () => { follow = !follow; $('b-follow').textContent = 'FOLLOW: ' + (follow ? 'ON' : 'OFF'); };
  $('b-matrix').onclick = () => { matrixOn = !matrixOn; document.body.classList.toggle('nomatrix', !matrixOn); bg = null; layout(); };
  $('m-mode').onchange = drawM; $('m-win').onchange = drawM;
  mcanvas.addEventListener('mousemove', (e) => matrixPointer(e, false));
  mcanvas.addEventListener('mouseleave', () => { hoverId = null; drawM(); });
  mcanvas.addEventListener('click', (e) => matrixPointer(e, true));
  $('b-reset').onclick = () => { newRun(run.seed + 1); pinnedId = null; hoverId = null; if (map) map.setTrail([]); };
  $('b-csv').onclick = () => download(`yasmine_mind_seed${run.seed}.csv`, toCSV(run.rows), 'text/csv');
  $('b-graph').onclick = () => {
    const g = run.mind.gng;
    download(`yasmine_graph_seed${run.seed}.json`, JSON.stringify({
      nodes: g.nodes.map((n) => ({ id: n.id, label: labelOf(n.id), hits: n.hits, born: n.born, tone: n.tone, pos: n.pos, w: Array.from(n.w, (v) => round(v, 4)) })),
      edges: [...g.edges.values()], knowledge: run.mind.knowledge.items.map((i) => ({ id: i.id, place: i.place, text: i.text, t: i.t, source: i.source })),
    }), 'application/json');
  };
  // the canvas: drag to take the camera, wheel to zoom, click a concept to read it
  let drag = null;
  dots.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; dots.setPointerCapture(e.pointerId); dots.classList.add('drag'); });
  dots.addEventListener('pointermove', (e) => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved > 4) { follow = false; $('b-follow').textContent = 'FOLLOW: OFF'; cam.x -= dx / PITCH / cam.zoom; cam.y -= dy / PITCH / cam.zoom; }
  });
  dots.addEventListener('pointerup', (e) => {
    dots.classList.remove('drag');
    if (drag && drag.moved <= 4 && run) {
      const r = dots.getBoundingClientRect(), wx = cam.x + ((e.clientX - r.left) / PITCH - lw / 2) / cam.zoom, wy = cam.y + ((e.clientY - r.top) / PITCH - lh / 2) / cam.zoom;
      let best = null, bd = 5 / cam.zoom; for (const n of run.mind.gng.nodes) { const d = Math.hypot(n.pos.x - wx, n.pos.y - wy); if (d < bd) { bd = d; best = n; } }
      run.selected = best ? best.id : null; renderPanel();
    }
    drag = null;
  });
  dots.addEventListener('wheel', (e) => { e.preventDefault(); cam.zoom = Math.min(3, Math.max(0.3, cam.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12))); }, { passive: false });
  schedule();
  requestAnimationFrame(frame);
  window.garden = { get run() { return run; }, step, dream, cam };
}
setup();
