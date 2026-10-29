#!/usr/bin/env node
// Yasmine's mind running in the background. Same code as the page (web/session.js), no browser needed: it walks the
// simulated route (or takes real sensor windows from the ESP), learns, forgets, recalls, dreams, and keeps going while
// the page is closed. It saves its state, so it picks up where it was after a stop or a restart. The Quiet Garden page
// attaches to it (SOURCE: BACKGROUND) and shows what it is doing live.
//
//   npm install --prefix scripts/vendor            (once)
//   node scripts/mind_daemon.mjs [--rate 1] [--pace 1.4] [--seed 7] [--radius 6000] [--port 8766] [--dir data/daemon] [--knowledge data/knowledge/london.json] [--host 127.0.0.1] [--fresh]
// --radius is how far (m) from the start she may wander; 0 lets her wander off for ever, which she will (into the countryside).
//
// HTTP (CORS open, for the local page):  GET /state  GET /events (live stream)  GET /rows.csv  GET /graph.json
//   POST /control {pause, rate, pace, light, rain, source, dream, restart}   POST /sense (an ESP window)
// With ANTS_ACCESS_CODE set, POST needs the header x-ants-code. Listening on 0.0.0.0 (so the ESP can reach it) without a
// code is refused.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const RADIUS = Number(arg('radius', 6000)), RATE = Number(arg('rate', 1)), PACE = Number(arg('pace', 1.4)), SEED = Number(arg('seed', 7)), PORT = Number(arg('port', 8766)), HOST = String(arg('host', '127.0.0.1'));
const FRESH = arg('fresh', false) === true, DIR = path.resolve(String(arg('dir', path.join(root, 'data', 'daemon')))), CODE = process.env.ANTS_ACCESS_CODE || '';
if (HOST !== '127.0.0.1' && HOST !== 'localhost' && !CODE) { console.error('Refusing to listen on ' + HOST + ' without ANTS_ACCESS_CODE: the ESP endpoint would be open to the network.'); process.exit(1); }

// libraries node cannot take from a CDN
const vendor = path.join(here, 'vendor', 'node_modules');
if (!fs.existsSync(vendor)) { console.error('Run first:  npm install --prefix scripts/vendor'); process.exit(1); }
const vt = await import(pathToFileURL(path.join(vendor, '@mapbox/vector-tile/index.js')).href);
const pbf = await import(pathToFileURL(path.join(vendor, 'pbf/index.js')).href);
const { configure, poisAround } = await import('../web/tiles.js');
configure({ VectorTile: vt.VectorTile || vt.default.VectorTile, Pbf: pbf.default || pbf });
const { Session, START } = await import('../web/session.js');
const { toCSV } = await import('../web/affect.js');
const require = createRequire(import.meta.url);
const knowledge = require('../api/knowledge.js');

// Facts. If a crawled file exists (node scripts/build_knowledge_cache.mjs) she is told from it and Wikipedia is never asked;
// otherwise it is asked gently, each spot once, and the answers are kept for a day.
const KFILE = path.resolve(String(arg('knowledge', path.join(root, 'data', 'knowledge', 'london.json'))));
let klist = null;
if (fs.existsSync(KFILE)) { try { klist = JSON.parse(fs.readFileSync(KFILE, 'utf8')).articles; console.log(`facts: ${klist.length} articles from ${path.relative(root, KFILE)} (Wikipedia is not asked)`); } catch (e) { console.error('could not read ' + KFILE + ': ' + e.message); } }
else console.log('facts: no crawled file (run: node scripts/build_knowledge_cache.mjs); asking Wikipedia gently as she goes');
const kcache = new Map();
const io = {
  pois: (pos) => poisAround(pos.lon, pos.lat, 400),
  knowledge: async (pos) => {
    if (klist) return { places: knowledge.placesFromList(klist, pos.lat, pos.lon, 300) };
    const k = Math.round(pos.lat * 1000) + ',' + Math.round(pos.lon * 1000), hit = kcache.get(k);
    if (hit && Date.now() - hit.at < 86400000) return hit.value;
    const value = { places: await knowledge.articlesNear(Math.round(pos.lat * 1000) / 1000, Math.round(pos.lon * 1000) / 1000, 300) };
    kcache.set(k, { at: Date.now(), value }); if (kcache.size > 400) kcache.delete(kcache.keys().next().value);
    return value;
  },
};

fs.mkdirSync(DIR, { recursive: true });
const STATE = path.join(DIR, 'state.json'), ROWS = path.join(DIR, 'rows.csv');
let session, rowsFile = null, header = null;

function fresh(seed) {
  session = new Session({ seed, pace: PACE, io, radius: RADIUS, waitForFacts: true, knowledgeMinMs: klist ? 0 : 2500 });
  header = null; try { fs.renameSync(ROWS, path.join(DIR, `rows_${Date.now()}.csv`)); } catch { /* none */ }
}
function load() {
  if (FRESH || !fs.existsSync(STATE)) return fresh(SEED);
  try {
    session = Session.fromJSON(JSON.parse(fs.readFileSync(STATE, 'utf8')), io, { waitForFacts: true, radius: RADIUS, knowledgeMinMs: klist ? 0 : 2500 });
    // the last rows come back from the csv so a page that attaches has something to show
    console.log(`resumed at window ${session.n} (${session.mind.gng.nodes.length} concepts, ${session.mind.knowledge.total()} facts)`);
  } catch (e) { console.error('could not resume (' + e.message + '), starting fresh'); fresh(SEED); }
}
load();
let cfg = { paused: false, rate: RATE };
session.walker.speed = PACE;

function save() {
  const tmp = STATE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(session.toJSON())); fs.renameSync(tmp, STATE);
}
function appendRow(row) {
  const csv = toCSV([row]).split('\n');
  if (!header || !fs.existsSync(ROWS)) { header = csv[0]; if (!fs.existsSync(ROWS)) fs.writeFileSync(ROWS, header + '\n'); }
  fs.appendFileSync(ROWS, csv[1] + '\n');
}

// ---- the loop
let timer = null, lastSent = 0; const clients = new Set();
function broadcast() {
  if (!clients.size) return;
  const snap = JSON.stringify({ ...session.snapshot(lastSent), cfg });
  lastSent = session.n;
  for (const c of clients) c.write(`data: ${snap}\n\n`);
}
async function tick() {
  if (cfg.paused) return;
  try {
    const row = await session.step();
    if (row) { appendRow(row); if (session.n % 100 === 0) save(); broadcast(); }
  } catch (e) { console.error('step failed:', e.message); }
}
function schedule() { clearInterval(timer); timer = setInterval(tick, 1000 / cfg.rate); }
schedule();
process.on('SIGINT', () => { save(); console.log('\nsaved at window ' + session.n); process.exit(0); });
process.on('SIGTERM', () => { save(); process.exit(0); });
setInterval(() => { if (!cfg.paused) save(); }, 60000);

// ---- http
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-ants-code', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { ...cors, 'content-type': type }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
const readBody = (req) => new Promise((resolve, reject) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > 20000) { reject(new Error('too large')); req.destroy(); } }); req.on('end', () => resolve(b)); });
const allowed = (req) => !CODE || req.headers['x-ants-code'] === CODE;

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') return send(res, 204, '');
  try {
    if (req.method === 'GET' && url.pathname === '/state') return send(res, 200, { ...session.snapshot(0), cfg });
    if (req.method === 'GET' && url.pathname === '/events') {
      res.writeHead(200, { ...cors, 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ ...session.snapshot(0), cfg })}\n\n`); lastSent = session.n; clients.add(res); req.on('close', () => clients.delete(res)); return;
    }
    if (req.method === 'GET' && url.pathname === '/rows.csv') return send(res, 200, fs.existsSync(ROWS) ? fs.readFileSync(ROWS, 'utf8') : '', 'text/csv');
    if (req.method === 'GET' && url.pathname === '/graph.json') {
      const g = session.mind.gng;
      return send(res, 200, { nodes: g.nodes.map((n) => ({ id: n.id, label: session.labelOf(n.id), hits: n.hits, S: n.S, born: n.born, tone: n.tone, pos: n.pos, w: Array.from(n.w) })), edges: [...g.edges.values()], knowledge: session.mind.knowledge.items.map((i) => ({ id: i.id, place: i.place, text: i.text, t: i.t })) });
    }
    if (req.method === 'POST' && url.pathname === '/sense') {
      if (!allowed(req)) return send(res, 401, { error: 'access code required' });
      const r = session.pushSense(JSON.parse(await readBody(req) || '{}'));
      return send(res, r.ok ? 200 : 400, r);
    }
    if (req.method === 'POST' && url.pathname === '/control') {
      if (!allowed(req)) return send(res, 401, { error: 'access code required' });
      const c = JSON.parse(await readBody(req) || '{}');
      if (typeof c.paused === 'boolean') cfg.paused = c.paused;
      if (Number.isFinite(c.rate) && c.rate >= 0.05 && c.rate <= 100) { cfg.rate = c.rate; schedule(); }
      if (Number.isFinite(c.pace) && c.pace >= 0.3 && c.pace <= 3) session.walker.speed = c.pace;
      if (typeof c.light === 'string' && ['auto', 'night', 'dawn', 'day', 'golden', 'dusk'].includes(c.light)) session.settings.light = c.light;
      if (typeof c.rain === 'boolean') session.settings.raining = c.rain;
      if (typeof c.source === 'string' && ['sim', 'esp', 'mixed'].includes(c.source)) session.settings.source = c.source;
      if (c.dream) session.dream();
      if (c.restart) { save(); fresh(Number.isFinite(c.seed) ? c.seed : session.seed + 1); lastSent = 0; }
      broadcast();
      return send(res, 200, { ok: true, cfg, settings: session.settings });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) { send(res, 400, { error: String(e.message || e) }); }
}).listen(PORT, HOST, () => console.log(`Yasmine's mind is running: http://${HOST}:${PORT}/state  (rate ${cfg.rate} windows/s, window ${session.n})  files in ${path.relative(root, DIR)}/`));
