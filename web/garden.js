// The Quiet Garden: Yasmine's inner state drawn as a dot-matrix garden, driven by a simulated walk over the real map.
// The walk is fake (no camera or microphone: see simsense.js), everything after the senses is the real chain from
// affect.js: baselines, appraisal, mood, needs, requests, memory rows, reflections. The garden is a picture of that state.
import { createMap } from './map.js';
import { poisAround } from './tiles.js';
import { distanceM } from './heat.js';
import { Baselines, Needs, Requests, Mood, appraise, fastArousal, makeRow, memoryVector, reflect, toCSV, PARAMS, FEATURES } from './affect.js';
import { rng, lightPhaseAt, placeContext, synthFeatures, Walker } from './simsense.js';
import { gardenParams } from './gardenmap.js';
import { drawMatrix, hit, clockOf } from './matrix.js';

const $ = (id) => document.getElementById(id);
const START = { lat: 51.5102, lon: -0.2446 }; // between Acton and White City, the map's default
const W = 128, H = 72, SOIL = 14, GROUND = H - SOIL;
const COL = { neon: '#3dff8f', teal: '#1b9a6b', red: '#e0121f', cream: '#efe6d2', smoke: '#8d948c', soil: '#2a3a2a', dim: '#12301f' };
const KIND_COL = { bright: COL.neon, calm: COL.teal, tense: COL.red, heavy: COL.smoke, even: COL.neon };

// ---------------------------------------------------------------- the run
let run = null;
let playing = true;
let rate = 1; // windows per second (1 = ten times faster than real time)
let busy = false;

function hash(x, y) { let h = Math.imul(x * 374761393 + y * 668265263, 1274126177); h = (h ^ (h >>> 13)) >>> 0; return h / 4294967296; }

function newRun(seed = 7) {
  const rnd = rng(seed);
  const hour0 = 17.5;
  run = {
    seed, rnd, walker: new Walker(START, rng(seed + 1), Number($('s-pace').value)), baselines: new Baselines(), needs: new Needs(), requests: new Requests(),
    mood: new Mood(Number($('s-half').value)), rows: [], vecs: [], prevZ: null, t: 0, hour0, n: 0, pois: [], poisAt: null,
    stock: { water: 5, feed: 5 }, ask: {}, dream: { text: '', at: -1e9 }, lastRow: null, trail: [{ lon: START.lon, lat: START.lat }],
    // the garden
    events: [], prevPos: { ...START }, curPos: { ...START }, stepAt: performance.now(), stalks: [], seeds: [], rain: [], pulses: [], flash: 0, glints: [], flowersGiven: 0,
  };
  $('n-water').textContent = run.stock.water; $('n-feed').textContent = run.stock.feed;
  $('g-dream').textContent = '';
}

function lightNow() {
  const sel = $('s-light').value;
  return sel === 'auto' ? lightPhaseAt((run.hour0 + run.t / 3600) % 24) : sel;
}

async function loadPois(pos) {
  if (run.poisAt && distanceM(pos.lat, pos.lon, run.poisAt.lat, run.poisAt.lon) < 200) return;
  run.poisAt = { ...pos };
  try { run.pois = await poisAround(pos.lon, pos.lat, 400); } catch (e) { $('g-env').textContent = 'places unavailable: ' + e.message; }
}

async function step() {
  if (!run || busy) return;
  busy = true;
  try {
    const dt = PARAMS.windowSec;
    if (!run.pois.length) await loadPois(run.walker.pos); else loadPois(run.walker.pos);
    const { pos, arrived } = run.walker.step(dt, run.pois);
    run.t += dt; run.n++;
    const light = lightNow(), raining = $('c-rain').checked;
    const ctx = placeContext(pos, run.pois, run.walker.visited);
    const feat = synthFeatures(ctx, { light, raining, speed: run.walker.speed }, run.rnd);
    const z = run.baselines.z(feat);
    const devBefore = run.needs.total();
    run.needs.step(dt, feat, ctx);
    const devAfter = run.needs.total();
    const ap = appraise({ feat, z, prevZ: run.prevZ, place: ctx, memory: run.vecs.slice(-200), devBefore, devAfter });
    const fastA = fastArousal(z);
    for (const ev of run.requests.step(run.t, run.needs)) {
      if (ev.type === 'answered') { run.mood.push(0.25, 0.1, run.t); run.pulses.push({ r: 0, kind: 'tense', good: true }); }
      else if (ev.type === 'denied') run.mood.push(-0.2, 0.15, run.t);
      run.ask[ev.need] = ev.type === 'ask'; run.events.push({ id: run.n, type: ev.type });
    }
    run.mood.halfLife = Number($('s-half').value);
    const m = run.mood.update({ appraisal: ap, fastA, totalDev: run.needs.total(), t: run.t, dt });
    run.baselines.update(feat);
    run.prevZ = z;
    const hh = Math.floor((run.hour0 + run.t / 3600) % 24), mm = Math.floor(((run.hour0 + run.t / 3600) % 1) * 60);
    const row = makeRow({ id: run.n, t: run.t, pos, place: ctx.name || (arrived ? arrived : 'street'), light, weather: raining ? 'rain' : 'clear', feat, z, appraisal: ap, mood: m, needs: run.needs.snapshot(), said: '' });
    run.rows.push(row); run.lastRow = row;
    if (run.n % 3 === 0) run.vecs.push(memoryVector(row));
    // each remembered moment may seed something
    if (run.n % 3 === 0 && run.stalks.length + run.seeds.length < 56) {
      const kind = m.P > 0.2 && m.A > 0.15 ? 'bright' : m.P > 0.2 ? 'calm' : m.P < -0.2 && m.A > 0.15 ? 'tense' : m.P < -0.2 ? 'heavy' : 'even';
      run.seeds.push({ x: 4 + Math.floor(run.rnd() * (W - 8)), y: 0, kind, id: row.id });
    }
    run.trail.push({ lon: pos.lon, lat: pos.lat }); if (run.trail.length > 400) run.trail.shift();
    if (run.n % 30 === 0) dream();
    run.clock = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
    run.env = `${light}${raining ? ', rain' : ''} · heat ${ctx.heat.toFixed(1)} · ${ctx.food} food ${ctx.shops} shops ${ctx.landmarks} landmarks`;
    render_panel(row, ctx);
    run.prevPos = run.curPos; run.curPos = { lat: pos.lat, lon: pos.lon }; run.stepAt = performance.now();
    if (map) { map.setTrail(run.trail.map((p) => [p.lon, p.lat])); if (pinnedId == null) map.setMe(pos); }
    drawM();
  } finally { busy = false; }
}

function dream() {
  const r = reflect(run.rows.slice(-60), { k: 3, t: run.t });
  run.dream = { text: `DREAM  ${r.text}  [rows ${r.cited.join(', ')}]`, at: run.t };
  $('g-dream').textContent = run.dream.text;
  run.pulses.push({ r: 0, kind: 'calm' });
  run.events.push({ id: run.n, type: 'dream' });
  for (const f of r.fragments) run.glints.push({ x: 8 + Math.floor(run.rnd() * (W - 16)), y: 6 + Math.floor(run.rnd() * 30), kind: f.kind, life: 1 });
}

// ---------------------------------------------------------------- the numbers beside it
const bar = (v, lo, hi, n = 14) => { const f = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); const k = Math.round(f * n); return '▮'.repeat(k) + '▯'.repeat(n - k); };
function render_panel(row, ctx) {
  $('g-clock').textContent = run.clock + '  (simulated)';
  $('g-place').textContent = (ctx.name || 'between places') + (ctx.class ? ' · ' + ctx.class.replace(/_/g, ' ') : '');
  $('g-env').textContent = run.env;
  const m = run.mood;
  $('g-mood').textContent = `P ${bar(m.P, -1, 1)} ${m.P.toFixed(2)}\nA ${bar(m.A, -1, 1)} ${m.A.toFixed(2)}\nD ${bar(m.D, -1, 1)} ${m.D.toFixed(2)}`;
  const n = run.needs.v;
  $('g-needs').textContent = Object.keys(n).map((k) => `${k.padEnd(11)} ${bar(n[k], 0, 1, 10)} ${n[k].toFixed(2)}`).join('\n');
  const asks = Object.entries(run.ask).filter(([, v]) => v).map(([k]) => (k === 'moisture' ? 'THIRSTY: WATER?' : 'HUNGRY: FEED?'));
  $('g-ask').textContent = asks.join('  ');
  $('g-row').textContent = `#${row.id} ${row.place}: pleasantness ${row.pleasantness}, novelty ${row.novelty}, coping ${row.coping}, loudness ${row.loudness_rel}`;
}

// ---------------------------------------------------------------- the dot matrix
const dots = $('dots');
const dctx = dots.getContext('2d');
const low = document.createElement('canvas'); low.width = W; low.height = H;
const lctx = low.getContext('2d', { willReadFrequently: true });
let cell = 8, ox = 0, oy = 0, bg = null;

function layout() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (window.innerWidth < 50 || window.innerHeight < 50) return; // not laid out yet (hidden tab): try again on the next frame
  const root = document.documentElement;
  const bar = document.querySelector('.gbar'); if (bar) root.style.setProperty('--barh', bar.offsetHeight + 'px');
  const mh = matrixOn ? Math.max(280, Math.round(window.innerHeight * 0.42)) : 0;
  root.style.setProperty('--mhpx', mh + 'px'); root.style.setProperty('--mh', mh + 'px');
  const r = dots.getBoundingClientRect(); const w = r.width, h = r.height;
  if (w < 20 || h < 20) return;
  dots.width = Math.round(w * dpr); dots.height = Math.round(h * dpr);
  cell = Math.max(2, Math.floor(Math.min(dots.width / W, dots.height / H)));
  ox = Math.floor((dots.width - cell * W) / 2); oy = Math.floor((dots.height - cell * H) / 2);
  bg = document.createElement('canvas'); bg.width = dots.width; bg.height = dots.height;
  const b = bg.getContext('2d'); b.fillStyle = '#020403'; b.fillRect(0, 0, bg.width, bg.height); b.fillStyle = '#0a1a10';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { b.beginPath(); b.arc(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, cell * 0.16, 0, 6.2832); b.fill(); }
  drawM();
}

// ---------------------------------------------------------------- the memory matrix
const mcanvas = $('mcanvas');
let matrixOn = true, geo = null, hoverId = null, pinnedId = null;
function drawM() {
  if (!run || !matrixOn) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = mcanvas.clientWidth, h = mcanvas.clientHeight;
  if (w < 50 || h < 50 || !run.rows.length) return;
  if (mcanvas.width !== Math.round(w * dpr) || mcanvas.height !== Math.round(h * dpr)) { mcanvas.width = Math.round(w * dpr); mcanvas.height = Math.round(h * dpr); }
  const c = mcanvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const win = $('m-win').value;
  geo = drawMatrix(c, w, h, run.rows, { window: win === 'all' ? 'all' : Number(win), mode: $('m-mode').value, pinned: pinnedId, hover: hoverId, events: run.events });
}
function detailFor(row, rowIndex) {
  const zs = FEATURES.map((k) => [k, row['z_' + k]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3)
    .map(([k, v]) => `${k.replace(/_norm|_mean|_rel/, '')} ${v > 0 ? '+' : ''}${v}\u03c3`).join(', ');
  return `#${row.id}  ${clockOf(row.t)}  ${row.place || 'between places'}  ·  P ${row.P}  A ${row.A}  D ${row.D}  ·  pleasantness ${row.pleasantness}, novelty ${row.novelty}, control ${row.coping}  ·  largest deviations: ${zs}`;
}
function matrixPointer(ev, click) {
  if (!geo || !run) return;
  const r = mcanvas.getBoundingClientRect();
  const h = hit(geo, run.rows, ev.clientX - r.left, ev.clientY - r.top);
  hoverId = h ? h.row.id : null;
  if (h && click) {
    pinnedId = pinnedId === h.row.id ? null : h.row.id;
    if (map && pinnedId != null) { map.setMe({ lat: h.row.lat, lon: h.row.lon }); map.map.easeTo({ center: [h.row.lon, h.row.lat], duration: 500 }); }
  }
  const row = h ? h.row : pinnedId != null ? run.rows.find((x) => x.id === pinnedId) : null;
  $('m-detail').textContent = row ? detailFor(row) + (pinnedId === row.id ? '  [pinned]' : '') : 'Hover a column to read it, click to pin it (the map shows where it was).';
  drawM();
}

const GLYPHS = {
  drop: ['...#...', '..###..', '..###..', '.#####.', '#######', '#######', '.#####.'],
  leaf: ['....###', '..#####', '.######', '######.', '#####..', '###....', '#......'],
};

function put(x, y, c, a = 1) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return; lctx.globalAlpha = a; lctx.fillStyle = c; lctx.fillRect(x, y, 1, 1); lctx.globalAlpha = 1; }
function glyph(g, x, y, c, a) { g.forEach((row, j) => [...row].forEach((ch, i) => ch === '#' && put(x + i, y + j, c, a))); }

let last = performance.now();
let frameN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (now - last < 33) return; // about 30 frames a second
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!dots.width || !bg || !bg.width || !bg.height) { layout(); return; }
  if (!run) return;
  const t = now / 1000;
  if (map && run.curPos) {
    const k = Math.min(1, (performance.now() - run.stepAt) / (1000 / rate));
    const gl = { lat: run.prevPos.lat + (run.curPos.lat - run.prevPos.lat) * k, lon: run.prevPos.lon + (run.curPos.lon - run.prevPos.lon) * k };
    map.setNarrator(gl, true);
    if (!(frameN++ % 30) && pinnedId == null) map.keepInView([gl], { bottom: 20, top: 20, side: 30 });
  }
  const gp = gardenParams({ mood: { P: run.mood.P, A: run.mood.A, D: run.mood.D }, needs: run.needs.v, light: lightNow(), bloomCount: run.stalks.length });
  const g = gp.glow;
  lctx.clearRect(0, 0, W, H);

  // sky: stars at night, a moon or a sun
  for (let i = 0; i < 90; i++) {
    const x = Math.floor(hash(i, 1) * W), y = Math.floor(hash(i, 2) * (GROUND - 8));
    const a = (1 - gp.sky) * (0.35 + 0.65 * Math.abs(Math.sin(t * (0.4 + hash(i, 3)) + i))) * g;
    if (a > 0.05) put(x, y, COL.cream, a);
  }
  const cx = 104, cy = 14;
  if (gp.moon) { for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) { const d = Math.hypot(x, y); if (d <= 5 && Math.hypot(x - 2.2, y - 0.5) > 4.4) put(cx + x, cy + y, COL.cream, 0.85 * g); } }
  if (gp.sun) { for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (Math.hypot(x, y) <= 4) put(cx + x, cy + y, COL.neon, g); for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283 + t * 0.2; put(cx + Math.cos(a) * 7, cy + Math.sin(a) * 7, COL.neon, 0.6 * g); } }

  // rain from the inner weather
  const want = Math.floor(gp.storm * 80);
  while (run.rain.length < want) run.rain.push({ x: Math.random() * W, y: Math.random() * GROUND, v: 40 + Math.random() * 40 });
  if (run.rain.length > want) run.rain.length = want;
  for (const d of run.rain) {
    d.y += d.v * dt; d.x += (gp.sway - 0.4) * 14 * dt;
    if (d.y >= GROUND) { put(d.x, GROUND - 1, COL.smoke, 0.8 * g); d.y = 0; d.x = Math.random() * W; d.v = 40 + Math.random() * 40; }
    put(d.x, d.y, COL.smoke, 0.8 * g); put(d.x, d.y - 1, COL.smoke, 0.35 * g);
  }
  if (gp.storm > 0.7 && Math.random() < 0.01 * gp.storm) run.flash = 4;
  if (run.flash > 0) { run.flash--; let x = 20 + Math.random() * 80; for (let y = 0; y < GROUND; y += 2) { x += (Math.random() - 0.5) * 6; put(x, y, COL.cream, 0.9); put(x, y + 1, COL.cream, 0.9); } }

  // soil: wetter is denser; dry cracks go red
  const moist = run.needs.v.moisture;
  for (let y = GROUND; y < H; y++) for (let x = 0; x < W; x++) {
    const h1 = hash(x, y); const depth = (y - GROUND) / SOIL;
    if (h1 < 0.18 + 0.55 * moist) put(x, y, COL.soil, (0.5 + 0.4 * (1 - depth)) * g);
    if (moist < 0.25 && hash(x >> 2, y >> 1) < 0.08 && h1 < 0.5) put(x, y, COL.red, 0.8 * g);
  }
  for (let x = 0; x < W; x++) put(x, GROUND, COL.teal, 0.9 * g);

  // seeds fall, then stand
  for (const s of run.seeds) { s.y += 30 * dt; put(s.x, s.y, KIND_COL[s.kind], g); put(s.x, s.y - 2, KIND_COL[s.kind], 0.4 * g); }
  for (let i = run.seeds.length - 1; i >= 0; i--) if (run.seeds[i].y >= GROUND) { const s = run.seeds.splice(i, 1)[0]; run.stalks.push({ x: s.x, g: 0, kind: s.kind, id: s.id, tall: 14 + Math.floor(hash(s.x, s.id) * 22), leaves: 2 + Math.floor(hash(s.id, s.x) * 3) }); }

  // plants: they grow with what the needs give them, and sag when they are starved
  const vig = gp.vigor;
  for (const p of run.stalks) {
    if (vig > 0.2 && p.g < 1) p.g = Math.min(1, p.g + dt * 0.12 * vig);
    const h = Math.max(2, p.tall * p.g * (0.35 + 0.65 * vig));
    const c = KIND_COL[p.kind] || COL.neon;
    for (let y = 0; y < h; y++) {
      const sway = Math.sin(t * (1 + gp.sway * 1.5) + p.x * 0.3) * gp.sway * 3 * (y / Math.max(h, 1));
      put(p.x + sway, GROUND - 1 - y, c, (0.55 + 0.45 * (y / h)) * g);
      if (y > 4 && (y + p.id) % 5 === 0 && y < h - 2) for (let l = 0; l < p.leaves; l++) { put(p.x + sway + (l % 2 ? 1 : -1) * (1 + l), GROUND - 1 - y + 1, c, 0.8 * g); put(p.x + sway + (l % 2 ? 2 : -2) * (1 + l), GROUND - 1 - y, c, 0.5 * g); }
    }
    if (gp.bloom > 0.25 && p.g > 0.8) {
      const top = GROUND - 1 - h, sway = Math.sin(t * (1 + gp.sway * 1.5) + p.x * 0.3) * gp.sway * 3;
      const fx = p.x + sway;
      [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dx, dy]) => put(fx + dx, top + dy, COL.cream, g)); put(fx, top, COL.red, g);
    }
  }

  // dream glints: remembered moments that surface
  for (let i = run.glints.length - 1; i >= 0; i--) {
    const q = run.glints[i]; q.life -= dt * 0.12; q.y -= dt * 2;
    if (q.life <= 0) { run.glints.splice(i, 1); continue; }
    const c = KIND_COL[q.kind] || COL.cream, a = Math.min(1, q.life * 1.5) * g;
    put(q.x, q.y, c, a); put(q.x - 1, q.y, c, a * 0.5); put(q.x + 1, q.y, c, a * 0.5); put(q.x, q.y - 1, c, a * 0.5); put(q.x, q.y + 1, c, a * 0.5);
  }
  // pulses: a ring when she dreams or when someone answers her
  for (let i = run.pulses.length - 1; i >= 0; i--) {
    const p = run.pulses[i]; p.r += dt * 22;
    if (p.r > 70) { run.pulses.splice(i, 1); continue; }
    const a = (1 - p.r / 70) * g, c = p.good ? COL.neon : COL.cream;
    for (let k = 0; k < 90; k++) { const an = k / 90 * 6.283; put(64 + Math.cos(an) * p.r * 1.6, 34 + Math.sin(an) * p.r * 0.8, c, a); }
  }
  // what she asks of a person
  if (gp.thirst > 0.35) glyph(GLYPHS.drop, 3, 3, gp.thirst > 0.7 ? COL.red : COL.cream, 0.4 + 0.6 * Math.abs(Math.sin(t * 3)));
  if (gp.hunger > 0.35) glyph(GLYPHS.leaf, 14, 3, gp.hunger > 0.7 ? COL.red : COL.cream, 0.4 + 0.6 * Math.abs(Math.sin(t * 2.4)));

  // paint the dots
  dctx.drawImage(bg, 0, 0);
  const img = lctx.getImageData(0, 0, W, H).data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, a = img[i + 3];
    if (a < 12) continue;
    dctx.fillStyle = `rgba(${img[i]},${img[i + 1]},${img[i + 2]},${Math.min(1, a / 255 + 0.1)})`;
    dctx.beginPath(); dctx.arc(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, cell * (0.28 + 0.2 * (a / 255)), 0, 6.2832); dctx.fill();
  }
}

// ---------------------------------------------------------------- controls
let map = null;
let timer = null;
function schedule() { clearInterval(timer); timer = setInterval(() => playing && step(), 1000 / rate); }

function setup() {
  try { map = createMap({ container: 'gmap' }); } catch (e) { $('gmap').textContent = 'map unavailable'; }
  window.addEventListener('resize', layout); layout();
  newRun();
  $('b-play').onclick = () => { playing = !playing; $('b-play').textContent = playing ? 'PAUSE' : 'PLAY'; };
  $('b-step').onclick = () => step();
  $('s-pace').onchange = () => { run.walker.speed = Number($('s-pace').value); };
  $('b-matrix').onclick = () => { matrixOn = !matrixOn; document.body.classList.toggle('nomatrix', !matrixOn); bg = null; layout(); };
  $('m-mode').onchange = drawM; $('m-win').onchange = drawM;
  mcanvas.addEventListener('mousemove', (e) => matrixPointer(e, false));
  mcanvas.addEventListener('mouseleave', () => { hoverId = null; drawM(); });
  mcanvas.addEventListener('click', (e) => matrixPointer(e, true));
  $('s-speed').onchange = () => { rate = Number($('s-speed').value); schedule(); };
  $('b-dream').onclick = () => run && dream();
  $('b-reset').onclick = () => { newRun(run.seed + 1); pinnedId = null; hoverId = null; if (map) map.setTrail([]); };
  $('s-half').onchange = () => run && (run.mood.halfLife = Number($('s-half').value));
  $('b-csv').onclick = () => {
    const blob = new Blob([toCSV(run.rows)], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `yasmine_garden_walk_seed${run.seed}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const give = (need, stockKey, label) => { if (run.stock[stockKey] <= 0) return; run.stock[stockKey]--; run.needs.answer(need, 0.35); $('n-' + stockKey).textContent = run.stock[stockKey]; run.ask[need] = false; };
  $('b-water').onclick = () => give('moisture', 'water');
  $('b-feed').onclick = () => give('nutrients', 'feed');
  schedule();
  requestAnimationFrame(frame);
  window.garden = { get run() { return run; }, step, dream, FEATURES, drawM };
}
setup();
