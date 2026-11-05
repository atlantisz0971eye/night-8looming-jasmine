#!/usr/bin/env node
// Yasmine's mind running in the background. Same code as the page (web/session.js), no browser needed: it walks the
// simulated route (or takes real sensor windows from the ESP), learns, forgets, recalls, dreams, and keeps going while
// the page is closed. It saves its state, so it picks up where it was after a stop or a restart. The Quiet Garden page
// attaches to it (SOURCE: BACKGROUND) and shows what it is doing live.
//
//   npm install --prefix scripts/vendor            (once)
//   node scripts/mind_daemon.mjs [--rate 1] [--pace 1.4] [--seed 7] [--radius 0] [--sense 3000] [--urgency 1] [--laws foodAffect=1,entropyRecall=1,buff=1,frustration=1,arousalMemory=1] [--parent off|rule|llm] [--https-key k.pem --https-cert c.pem] [--port 8766] [--dir data/daemon] [--knowledge data/knowledge/london15.json] [--host 127.0.0.1] [--fresh] [--max-windows N]
//                                [--llm off|report|apply] [--every 120 | --every-min 20] [--llm-model deepseek-chat]
// --radius is how far (m) from the start she may wander; 0 (the default) lets her go wherever hunger and the heat map take her.
// --knowledge a.json,b.json  --start lat,lon|<crawled file>  --tour a,b,c [--tour-every 3]: other places, as an audience may send her anywhere.
// --jasmine-wake off|rule|llm [--jasmine-every 12]: Jasmine against the dream (web/jasmine_wake.js). Logged in jasmine_wake.jsonl, marked on the curve.
// --move-home: with --parent and --radius, a rescue is a move house: she is put down beyond her old ground, and that is her home ground from then on (the tether goes with her).
// --laws dreamBouts=1: she dreams when full (asleep, still, told nothing) until the dreaming has made her a little hungry (web/learn.js).
// --parent: when she has starved for 90 windows (15 min of her time) with nothing to eat, a parent may put her down where there is food (at most once
//   an hour of her time). off: never. rule: the place with the most food, no model. llm: DeepSeek chooses among four places the code picked, shown numbers
//   only (never names or positions); it needs DEEPSEEK_API_KEY. Independent of --llm (the dials). Every rescue is logged in rescues.jsonl and marked on the curve.
// --sense is how far (m) she can tell where there are facts she has not been told yet (a map of what is left to learn; 0 = she cannot, and looks
// by the heat map alone, as in the first overnight run, which is how she got lost outside the crawled area). --urgency 1: starving, she walks twice as fast (0 = no change).
// --llm: a language model (DeepSeek, key in the DEEPSEEK_API_KEY environment variable, set by you in this terminal) is shown a
//   summary of how her learning has been going every --every windows (120 windows = 20 minutes of her time; --rate is windows per second, so rate 0.1 is real time and
//   rate 1 is ten times faster; --every-min 20 says the same) and answers with a report. report: it is logged, nothing changes. apply: the changes that
//   pass the checks in web/supervisor.js (known dials, in range, 20% at most, three at most) are made, each logged with its reason.
//   off: it is never called. The raw run is --llm off; the supervised run is --llm apply; same --seed and --knowledge for both.
//
// HTTP (CORS open, for the local page):  GET /state  GET /events (live stream)  GET /rows.csv  GET /graph.json
//   POST /control {paused, rate, pace, light, rain, source, dream (true, or {because} when asked through Jasmine), restart, move: {lat, lon, name, reason}}   POST /sense (an ESP window)
//   GET /twin (everything Jasmine, her twin, is told of her: how she feels, where she has been, what she was told and dreamt)
//   GET /places (the places Jasmine may choose among, with what her map of facts says about each, and where she has been)   GET /visited?lat=&lon= (has she been there?)
// move: Jasmine (the page's agent, api/jasmine.js) puts her down somewhere; each move is logged in moves.jsonl and marked on the curve. Nothing of her body or mind is touched.
// With ANTS_ACCESS_CODE set, POST needs the header x-ants-code. Listening on 0.0.0.0 (so the ESP can reach it) without a
// code is refused.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
// every law of the mind that --laws may switch (web/learn.js MIND_PARAMS). A name not in this list is refused, never silently dropped:
// until 2026-11-05 hedonic and curiosity were missing here, so the runs that "switched" them changed nothing
const LAW_NAMES = ['foodAffect', 'entropyRecall', 'buff', 'frustration', 'arousalMemory', 'hedonic', 'curiosity', 'ambient', 'dreamBouts', 'dreamHigh', 'dreamLow', 'dreamEvery', 'dreamCost', 'dreamJoy', 'wakeable', 'wakeAt', 'wakeDepth', 'startle', 'wakeRest'];   // after dreamBouts: its tuning, and wakeable with its own
const LAWS_ASKED = String(arg('laws', '')).split(',').filter(Boolean).map((kv) => kv.split('='));
for (const [k, v] of LAWS_ASKED) if (!LAW_NAMES.includes(k) || !Number.isFinite(Number(v))) { console.error(`--laws: unknown law or value "${k}=${v}" (known: ${LAW_NAMES.join(', ')})`); process.exit(1); }
const MOVE_HOME = arg('move-home', false) === true;
// --jasmine-wake off|rule|llm: while she sleeps, every --jasmine-every windows Jasmine may disturb her world to wake her (web/jasmine_wake.js); needs --laws dreamBouts=1, and wakeable=1 for it to work
const JWAKE = String(arg('jasmine-wake', 'off')), JEVERY = Math.max(1, Number(arg('jasmine-every', 12)) || 12);
if (!['off', 'rule', 'llm'].includes(JWAKE)) { console.error('--jasmine-wake must be off, rule or llm'); process.exit(1); }
if (JWAKE === 'llm' && !process.env.DEEPSEEK_API_KEY && !process.env.DEEPSEEK_BASE) { console.error('--jasmine-wake llm needs DEEPSEEK_API_KEY in the environment of this terminal'); process.exit(1); }
const RADIUS = Number(arg('radius', 0)), RATE = Number(arg('rate', 1)), PACE = Number(arg('pace', 1.4)), SENSE = Number(arg('sense', 3000)), LAWS = Object.fromEntries(String(arg('laws', '')).split(',').filter(Boolean).map((kv) => kv.split('=')).filter(([k, v]) => LAW_NAMES.includes(k) && Number.isFinite(Number(v))).map(([k, v]) => [k, Number(v)])), URGENCY = Number(arg('urgency', 1)), SEED = Number(arg('seed', 7)), PORT = Number(arg('port', 8766)), HOST = String(arg('host', '127.0.0.1'));
const FRESH = arg('fresh', false) === true, DIR = path.resolve(String(arg('dir', path.join(root, 'data', 'daemon')))), CODE = process.env.ANTS_ACCESS_CODE || '';
const MAX = Number(arg('max-windows', 0)) || 0;
const everyMin = Number(arg('every-min', 0)) || 0;
const HTTPS_KEY = arg('https-key', null), HTTPS_CERT = arg('https-cert', null), PARENT = String(arg('parent', 'off')), LLM = String(arg('llm', 'off')), EVERY = Math.max(10, Math.round(everyMin ? everyMin * 6 : Number(arg('every', 120)))), LLM_MODEL = String(arg('llm-model', process.env.DEEPSEEK_MODEL || 'deepseek-chat'));
if (!['off', 'report', 'apply'].includes(LLM)) { console.error('--llm must be off, report or apply'); process.exit(1); }
if (!['off', 'rule', 'llm'].includes(PARENT)) { console.error('--parent must be off, rule or llm'); process.exit(1); }
if (PARENT === 'llm' && !process.env.DEEPSEEK_API_KEY && !process.env.DEEPSEEK_BASE) { console.error('--parent llm needs DEEPSEEK_API_KEY in the environment of this terminal'); process.exit(1); }
if (LLM !== 'off' && !process.env.DEEPSEEK_API_KEY) { console.error('--llm ' + LLM + ' needs DEEPSEEK_API_KEY in the environment of this terminal:  export DEEPSEEK_API_KEY=...  (set it yourself; it is never printed or logged)'); process.exit(1); }
if (HOST !== '127.0.0.1' && HOST !== 'localhost' && !CODE) { console.error('Refusing to listen on ' + HOST + ' without ANTS_ACCESS_CODE: the ESP endpoint would be open to the network.'); process.exit(1); }

// libraries node cannot take from a CDN
const vendor = path.join(here, 'vendor', 'node_modules');
if (!fs.existsSync(vendor)) { console.error('Run first:  npm install --prefix scripts/vendor'); process.exit(1); }
const vt = await import(pathToFileURL(path.join(vendor, '@mapbox/vector-tile/index.js')).href);
const pbf = await import(pathToFileURL(path.join(vendor, 'pbf/index.js')).href);
const { configure, poisAround } = await import('../web/tiles.js');
configure({ VectorTile: vt.VectorTile || vt.default.VectorTile, Pbf: pbf.default || pbf });
const { Session, START } = await import('../web/session.js');
const { distanceM } = await import('../web/heat.js');
const { toCSV } = await import('../web/affect.js');
const sup = await import('../web/supervisor.js');
const parent = await import('../web/parent.js');
const jwake = await import('../web/jasmine_wake.js');
const places = await import('../web/places.js');
const twin = await import('../web/twin.js');
const require = createRequire(import.meta.url);
const knowledge = require('../api/knowledge.js');
const wiki = require('../api/_wiki.js');

// Facts. If a crawled file exists (node scripts/build_knowledge_cache.mjs) she is told from it and Wikipedia is never asked;
// otherwise it is asked gently, each spot once, and the answers are kept for a day.
const wide = path.join(root, 'data', 'knowledge', 'london15.json');
// --knowledge a.json,b.json: several crawled files at once (London and the places she may be sent to); --tour adds its files here by itself
const TOUR = String(arg('tour', '')).split(',').map((x) => x.trim()).filter(Boolean);
const TOUR_EVERY = Math.max(60, Math.round(Number(arg('tour-every', 3)) * 360)) || 1080;   // hours of her time between two sends
const kpath = (f) => path.resolve(fs.existsSync(f) ? f : path.join(root, 'data', 'knowledge', f.endsWith('.json') ? f : f + '.json'));
const KFILES = [...new Set([...String(arg('knowledge', fs.existsSync(wide) ? wide : path.join(root, 'data', 'knowledge', 'london.json'))).split(',').filter(Boolean).map(kpath), ...TOUR.map(kpath)])];
const KFILE = KFILES[0];
let klist = null; const kcenters = new Map();
for (const f of KFILES) {
  if (!fs.existsSync(f)) { if (TOUR.length) { console.error('no crawled file ' + path.relative(root, f) + ' (node scripts/build_knowledge_cache.mjs ...)'); process.exit(1); } continue; }
  try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); klist = [...(klist || []), ...j.articles]; kcenters.set(path.basename(f, '.json'), j.center); console.log(`facts: ${j.articles.length} articles from ${path.relative(root, f)} (Wikipedia is not asked there)`); }
  catch (e) { console.error('could not read ' + f + ': ' + e.message); }
}
if (!klist) console.log('facts: no crawled file (run: node scripts/build_knowledge_cache.mjs); asking Wikipedia gently as she goes');
// --start lat,lon or the name of a crawled file (she begins at its centre)
const START_ARG = arg('start', null);
const STARTAT = START_ARG && START_ARG !== true ? (/^-?[\d.]+,-?[\d.]+$/.test(String(START_ARG)) ? (([la, lo]) => ({ lat: Number(la), lon: Number(lo) }))(String(START_ARG).split(',')) : kcenters.get(String(START_ARG)) || (() => { console.error('--start: ' + START_ARG + ' is neither lat,lon nor a crawled file'); process.exit(1); })()) : null;
const kcache = new Map(); let lastLive = 0;
const io = {
  // the list of articles and how many facts each has, for her sense of where food is
  foodIndex: async () => (klist || []).map((a) => ({ name: a.name, lat: a.lat, lon: a.lon, n: (a.facts || []).length })),
  // where there is something to learn round a point, in the languages of the place: for ground her crawled list does not cover (Jasmine puts her down in Paris, in Cairo)
  foodAround: async (pos, r = 3000) => (await wiki.around(pos.lat, pos.lon, r + 700)).items,
  pois: (pos, r = 400) => poisAround(pos.lon, pos.lat, r),
  knowledge: async (pos) => {
    // Inside the crawled area she is told from the file. Put down somewhere the file does not reach (Jasmine moves her to Paris, to Edinburgh), there is nothing in it for her,
    // so there, and only there, Wikipedia is asked (gently: at most one question in 1.5 s, and the answers are kept for a day).
    if (klist) {
      const places = knowledge.placesFromList(klist, pos.lat, pos.lon, 300);
      if (places.length || klist.some((a) => distanceM(pos.lat, pos.lon, a.lat, a.lon) < 20000)) return { places };
      const wait = 1500 - (Date.now() - lastLive); if (wait > 0) await new Promise((r) => setTimeout(r, wait)); lastLive = Date.now();
    }
    const k = Math.round(pos.lat * 1000) + ',' + Math.round(pos.lon * 1000), hit = kcache.get(k);
    if (hit && Date.now() - hit.at < 86400000) return hit.value;
    const rl = Math.round(pos.lat * 1000) / 1000, ro = Math.round(pos.lon * 1000) / 1000;
    const value = { places: await knowledge.articlesNear(rl, ro, 300, await wiki.languagesFor(rl, ro)) };   // in the languages of the place, and English
    kcache.set(k, { at: Date.now(), value }); if (kcache.size > 400) kcache.delete(kcache.keys().next().value);
    return value;
  },
};

fs.mkdirSync(DIR, { recursive: true });
const STATE = path.join(DIR, 'state.json'), ROWS = path.join(DIR, 'rows.csv'), REPORTS = path.join(DIR, 'supervisor.jsonl'), META = path.join(DIR, 'run.json');
let session, rowsFile = null, header = null;

function fresh(seed) {
  session = new Session({ seed, pace: PACE, io, radius: RADIUS, sense: SENSE, urgency: URGENCY, rescue: PARENT !== 'off', moveHome: MOVE_HOME, ...(STARTAT ? { start: STARTAT } : {}), waitForFacts: true, knowledgeMinMs: klist ? 0 : 2500 });
  Object.assign(session.mind.p, LAWS);
  header = null; const stamp = Date.now();
  for (const [f, name] of [[ROWS, `rows_${stamp}.csv`], [REPORTS, `supervisor_${stamp}.jsonl`]]) { try { fs.renameSync(f, path.join(DIR, name)); } catch { /* none */ } }
  writeMeta(seed);
}
// what this run is, so that two runs can be compared afterwards without remembering how each was started
function writeMeta(seed) {
  fs.writeFileSync(META, JSON.stringify({ started: new Date().toISOString(), seed, llm: LLM, every_windows: EVERY, model: LLM !== 'off' ? LLM_MODEL : null, radius_m: RADIUS, sense_m: SENSE, urgency: URGENCY, parent: PARENT, move_home: MOVE_HOME, start_at: STARTAT, tour: TOUR, tour_every_windows: TOUR.length ? TOUR_EVERY : null, knowledge_files: KFILES.map((f) => path.relative(root, f)), jasmine_wake: JWAKE, jasmine_every: JEVERY, laws: Object.fromEntries(LAW_NAMES.map((k) => [k, session.mind.p[k]])), rate: RATE, pace: PACE, clock: 'real UTC', knowledge: path.relative(root, KFILE), articles: klist ? klist.length : null, start: STARTAT || START, dials: sup.dialsNow(session.mind.p) }, null, 1));
}
function load() {
  if (FRESH || !fs.existsSync(STATE)) return fresh(SEED);
  try {
    session = Session.fromJSON(JSON.parse(fs.readFileSync(STATE, 'utf8')), io, { waitForFacts: true, radius: RADIUS, sense: SENSE, urgency: URGENCY, rescue: PARENT !== 'off', moveHome: MOVE_HOME, knowledgeMinMs: klist ? 0 : 2500 });
    Object.assign(session.mind.p, LAWS);
    // the last rows come back from the csv so a page that attaches has something to show
    console.log(`resumed at window ${session.n} (${session.mind.gng.nodes.length} concepts, ${session.mind.knowledge.total()} facts)`);
  } catch (e) { console.error('could not resume (' + e.message + '), starting fresh'); fresh(SEED); }
}
load();
if (!fs.existsSync(META)) writeMeta(session.seed);
let cfg = { paused: false, rate: RATE, llm: LLM, every: EVERY, can: ['move'] };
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

// How much there is to learn at each place Jasmine may choose (the same probe as the page's: Wikipedia articles within 500 m, in the editions of the place's languages and English), once a day each
const probes = {}; let probing = null;
const probeFresh = (id) => probes[id] && Date.now() - probes[id].at < 24 * 3600000;
function warmProbes() {
  if (probing) return probing;
  const todo = places.GAZETTEER.filter((p) => !probeFresh(p.id));
  if (!todo.length) return Promise.resolve();
  probing = (async () => {
    for (const p of todo) { try { const r = await wiki.probe(p.lat, p.lon, 500); if (r.count !== null && !r.failed.length) probes[p.id] = { count: r.count, counts: r.counts, langs: r.langs, at: Date.now() }; } catch { /* the next question tries again */ } await new Promise((x) => setTimeout(x, 400)); }
  })().finally(() => { probing = null; });
  return probing;
}
setTimeout(() => warmProbes(), 30000);

// ---- the loop
let timer = null, lastSent = 0; const clients = new Set();
// A viewer that stops reading (a phone asleep with the stream still open) would have every snapshot buffered here for it, for days: past a few megabytes it is let go, and its page reconnects when it wakes
const CLIENT_BUFFER_MAX = 4 * 1024 * 1024;
function broadcast() {
  if (!clients.size) return;
  const snap = JSON.stringify({ ...session.snapshot(lastSent), cfg });
  lastSent = session.n;
  for (const c of clients) {
    if (c.destroyed || c.writableLength > CLIENT_BUFFER_MAX) { clients.delete(c); try { c.destroy(); } catch { /* gone */ } continue; }
    c.write(`data: ${snap}\n\n`);
  }
}
// a comment line every 25 s keeps the stream open through proxies and lets a dead connection be found while she is paused
setInterval(() => { for (const c of clients) { if (c.destroyed) clients.delete(c); else c.write(': ping\n\n'); } }, 25000);
// ---- the supervisor (see web/supervisor.js). The mind waits while the model is asked, so a change lands at exactly the same
// window however long the answer took.
let evaluating = false;
async function callDeepSeek(system, user) {
  const r = await fetch((process.env.DEEPSEEK_BASE || 'https://api.deepseek.com') + '/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(45000),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
    body: JSON.stringify({ model: LLM_MODEL, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], temperature: 0.2, max_tokens: 700, response_format: { type: 'json_object' } }),
  });
  if (!r.ok) throw new Error('DeepSeek answered ' + r.status);
  const data = await r.json();
  return (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
}
async function evaluate() {
  evaluating = true;
  try {
    const inp = session.evaluationInput(EVERY);
    if (!inp.latest || inp.latest.windows < Math.min(EVERY, 20)) return;
    const prompt = sup.promptFor(inp);
    let raw = '', error = null;
    try { raw = await callDeepSeek(sup.SYSTEM, prompt); } catch (e) { error = String(e.message || e); }
    const adv = error ? { ok: false, error } : sup.parseAdvice(raw);
    const proposals = adv.ok ? sup.vet(adv.proposals, session.mind.p) : [];
    const applied = LLM === 'apply' ? sup.applyChanges(session.mind.p, proposals) : [];
    const rep = { n: session.n, t: session.t, at: new Date().toISOString(), mode: LLM, ok: adv.ok, error: adv.error || null, diagnosis: adv.diagnosis || '', concerns: adv.concerns || [], proposals, applied, summary: inp.latest, dials_before: inp.params };
    session.recordReport(rep);
    fs.appendFileSync(REPORTS, JSON.stringify({ ...rep, prompt, raw }) + '\n');
    console.log(`supervisor @${session.n} (${LLM}): ${adv.ok ? (adv.diagnosis.slice(0, 110) + '...') : 'no usable answer: ' + adv.error}; ${LLM === 'apply' ? 'changed' : 'would change'} ${proposals.map((c) => `${c.dial} ${c.from}->${c.to}`).join(', ') || 'nothing'}`);
  } catch (e) { console.error('supervisor failed:', e.message); } finally { evaluating = false; }
}
const RESCUES = path.join(DIR, 'rescues.jsonl');
async function rescueIfNeeded() {
  if (PARENT === 'off' || !session.needsRescue()) return;
  evaluating = true;
  try {
    const cands = session.rescueCandidates(4), info = session.rescueInfo();
    let r, prompt = '', raw = '';
    if (!cands.length) r = { ok: true, choice: 0, reason: 'no place with food is left' };
    else if (PARENT === 'rule') r = parent.pickRule(cands);
    else {
      prompt = parent.rescuePrompt(info, cands);
      try { raw = await callDeepSeek(parent.SYSTEM, prompt); r = parent.parseChoice(raw, cands.map((c) => c.id)); } catch (e) { r = { ok: false, error: String(e.message || e) }; }
    }
    const cand = r.ok && r.choice ? cands.find((c) => c.id === r.choice) : null;
    const rec = session.rescue(cand, { by: PARENT, reason: r.ok ? r.reason : 'no usable answer: ' + r.error });
    fs.appendFileSync(RESCUES, JSON.stringify({ ...rec, info, places: cands, prompt, raw }) + '\n');
    console.log(`parent @${session.n} (${PARENT}): ${cand ? `put her down ${rec.km} km away, ${rec.left} facts within 500 m (${rec.place})` : 'left her'}; ${rec.reason}`);
  } catch (e) { console.error('parent failed:', e.message); } finally { evaluating = false; }
}
const JWAKES = path.join(DIR, 'jasmine_wake.jsonl');
let jw = { lastAt: -1e9, restoreAt: null, before: null };
async function jasmineWakeIfNeeded() {
  if (JWAKE === 'off') return;
  if (jw.restoreAt !== null && session.n >= jw.restoreAt) { Object.assign(session.settings, jw.before); jw = { ...jw, restoreAt: null, before: null }; }   // her world put back
  if (!session.asleep || jw.restoreAt !== null || session.n - jw.lastAt < JEVERY) return;
  jw.lastAt = session.n; evaluating = true;
  try {
    const info = jwake.wakeInfo(session);
    let r, prompt = '', raw = '';
    if (JWAKE === 'rule') r = jwake.pickRule(info);
    else { prompt = JSON.stringify(info, null, 1); try { raw = await callDeepSeek(jwake.SYSTEM, prompt); r = jwake.parseChoice(raw); } catch (e) { r = { ok: false, error: String(e.message || e) }; } }
    const choice = r.ok ? r.choice : 'let';
    if (choice !== 'let') { jw.before = jwake.apply(session, choice); jw.restoreAt = session.n + jwake.HOLD; session.mark(session.n + 1, 'jasmine_wake'); }
    fs.appendFileSync(JWAKES, JSON.stringify({ n: session.n, by: JWAKE, choice, reason: r.ok ? r.reason : 'no usable answer: ' + r.error, info, prompt, raw }) + '\n');
  } catch (e) { console.error('jasmine (wake) failed:', e.message); } finally { evaluating = false; }
}
// --tour paris,cairo,moreton [--tour-every 3]: an audience asks Jasmine to send her somewhere every few hours of her time; she is put down at the
// centre of each crawled place in turn (the order turned by the seed), as Jasmine does when asked, and finds what is there by walking
let tourNext = 0;
function tourIfDue() {
  if (!TOUR.length || session.n === 0 || session.n % TOUR_EVERY) return;
  const names = TOUR.filter((t) => kcenters.has(path.basename(kpath(t), '.json'))); if (!names.length) return;
  const name = names[(tourNext++ + session.seed) % names.length], c = kcenters.get(path.basename(kpath(name), '.json'));
  const rec = session.moveTo({ lat: c.lat, lon: c.lon, name }, { by: 'audience (simulated), via Jasmine', reason: 'tour' });
  if (rec.ok) { fs.appendFileSync(path.join(DIR, 'moves.jsonl'), JSON.stringify({ ...rec, at: new Date().toISOString() }) + '\n'); console.log(`tour @${session.n}: sent to ${name}`); }
}
async function tick() {
  if (cfg.paused || evaluating) return;
  try {
    const row = await session.step();
    if (row) { appendRow(row); if (session.n % 100 === 0) save(); await rescueIfNeeded(); await jasmineWakeIfNeeded(); tourIfDue(); broadcast(); if (LLM !== 'off' && session.n % EVERY === 0) { await evaluate(); broadcast(); } if (MAX && session.n >= MAX) finish(); }
  } catch (e) { console.error('step failed:', e.message); }
}
// --max-windows: stop at exactly this window, so runs that are to be compared all end at the same place
function finish() { clearInterval(timer); cfg.paused = true; save(); console.log(`reached window ${session.n}; saved and stopped`); process.exit(0); }
function schedule() { clearInterval(timer); timer = setInterval(tick, 1000 / cfg.rate); }
schedule();
process.on('SIGINT', () => { save(); console.log('\nsaved at window ' + session.n); process.exit(0); });
process.on('SIGTERM', () => { save(); process.exit(0); });
// Left alone for days: a stray rejected promise is logged and she goes on; an exception nothing caught leaves the process in a state nobody knows, so she is saved and it ends (exit 1),
// for whatever keeps it running (launchd, a shell loop: see README) to start it again from the saved state
process.on('unhandledRejection', (e) => console.error(new Date().toISOString(), 'unhandled rejection (going on):', (e && e.stack) || e));
process.on('uncaughtException', (e) => { console.error(new Date().toISOString(), 'uncaught exception, saving and stopping:', (e && e.stack) || e); try { save(); } catch (x) { console.error('could not save: ' + x.message); } process.exit(1); });
setInterval(() => { if (!cfg.paused) save(); }, 60000);

// ---- http
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-ants-code', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { ...cors, 'content-type': type }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
const readBody = (req) => new Promise((resolve, reject) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > 20000) { reject(new Error('too large')); req.destroy(); } }); req.on('end', () => resolve(b)); });
const allowed = (req) => !CODE || req.headers['x-ants-code'] === CODE;
const sendFile = (res, file, type) => {
  if (!fs.existsSync(file)) return send(res, 200, '', type);
  res.writeHead(200, { ...cors, 'content-type': type });
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
};

// a phone's orientation, relayed to the body page: the phone page (GET /phone, served from here so that it is one address) POSTs it, the body page GETs it.
// A phone only gives a page its sensors in a secure context, so the phone page needs HTTPS: give --https-key and --https-cert (see docs/phone_gyro.md).
const orient = { alpha: 0, beta: 90, gamma: 0, at: 0, seq: 0 };
const handle = async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') return send(res, 204, '');
  if (req.method === 'GET' && url.pathname === '/phone') return send(res, 200, fs.readFileSync(path.join(root, 'web', 'phone.html'), 'utf8'), 'text/html; charset=utf-8');
  if (req.method === 'GET' && url.pathname === '/orient') return send(res, 200, orient.at ? orient : null);
  if (req.method === 'POST' && url.pathname === '/orient') {
    if (!allowed(req)) return send(res, 401, { error: 'access code required' });
    try {
      const j = JSON.parse(await readBody(req) || '{}'), n = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v)));
      if (j.recentre) orient.seq++;
      if (j.recentre && j.alpha === undefined) return send(res, 200, { ok: true });
      if (![j.alpha, j.beta, j.gamma].every((v) => v !== null && v !== '' && Number.isFinite(Number(v)))) return send(res, 400, { ok: false, error: 'bad orientation' });
      orient.alpha = n(j.alpha, 0, 360); orient.beta = n(j.beta, -180, 180); orient.gamma = n(j.gamma, -90, 90); orient.at = Date.now();
      return send(res, 200, { ok: true });
    } catch { return send(res, 400, { ok: false, error: 'bad orientation' }); }
  }
  try {
    if (req.method === 'GET' && url.pathname === '/state') return send(res, 200, { ...session.snapshot(0), cfg });
    if (req.method === 'GET' && url.pathname === '/events') {
      res.writeHead(200, { ...cors, 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ ...session.snapshot(0), cfg })}\n\n`); lastSent = session.n; clients.add(res); req.on('close', () => clients.delete(res)); return;
    }
    if (req.method === 'GET' && url.pathname === '/series') return send(res, 200, { stride: session.stride, cols: ['n', 'energy', 'strength', 'nodes', 'known', 'hunger', 'rumination', 'km_from_start', 'mood_P'], series: session.series, events: session.marks });
    if (req.method === 'GET' && url.pathname === '/twin') { const near = places.nearestName(session.walker.pos); return send(res, 200, twin.twinContext(session.snapshot(0), { near: near ? `${near.name}, ${near.km} km away` : '' })); }
    if (req.method === 'GET' && url.pathname === '/places') {
      if (places.GAZETTEER.some((p) => !probeFresh(p.id))) await Promise.race([warmProbes(), new Promise((r) => setTimeout(r, 5000))]);
      const visited = places.visitedPoints(session.moves, session.walker.pos);
      return send(res, 200, { here: session.walker.pos, near: places.nearestName(session.walker.pos), visited, places: places.candidates(session.map || null, session.walker.pos, [], { probes, eatenNear: (p, r) => session.eatenNear(p, r || 500), visitedPoints: visited }) });
    }
    if (req.method === 'GET' && url.pathname === '/visited') {   // has she been at this point? (a place Jasmine chose out of her own knowledge)
      const lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
      if (url.searchParams.get('lat') === null || url.searchParams.get('lon') === null || !Number.isFinite(lat) || !Number.isFinite(lon)) return send(res, 400, { error: 'lat and lon required' });
      return send(res, 200, places.visitedAt({ lat, lon }, places.visitedPoints(session.moves, session.walker.pos), (p, r) => session.eatenNear(p, r)));
    }
    // these files grow by tens of megabytes a day: streamed from the disk, never read whole into memory
    if (req.method === 'GET' && url.pathname === '/reports') return sendFile(res, REPORTS, 'application/x-ndjson');
    if (req.method === 'GET' && url.pathname === '/rows.csv') return sendFile(res, ROWS, 'text/csv');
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
      let moved = null;
      if (c.move && typeof c.move === 'object') {
        moved = session.moveTo(c.move, { by: 'jasmine', reason: c.move.reason });
        if (moved.ok) { fs.appendFileSync(path.join(DIR, 'moves.jsonl'), JSON.stringify({ ...moved, at: new Date().toISOString() }) + '\n'); console.log(`jasmine @${session.n}: put her down ${moved.queued ? '(after this window) ' : ''}at ${moved.place || (c.move.lat + ',' + c.move.lon)}`); }
      }
      // a dream asked for: { dream: true } is the DREAM button (the audience at the page); { dream: { because } } is a person who asked Jasmine for one in words: gated (one in
      // DREAM_ASK_GAP windows), recorded in dreams.jsonl and marked on the curve, and the answer says whether it was done
      let dreamt = null;
      if (c.dream && typeof c.dream === 'object') {
        dreamt = session.askDream({ by: 'audience, via Jasmine', because: String(c.dream.because || '') });
        if (dreamt.ok) { fs.appendFileSync(path.join(DIR, 'dreams.jsonl'), JSON.stringify({ ...dreamt, at: new Date().toISOString() }) + '\n'); console.log(`jasmine @${session.n}: a dream, asked for ("${String(c.dream.because || '').slice(0, 60)}")`); }
      } else if (c.dream) session.dream();
      if (c.restart) { save(); fresh(Number.isFinite(c.seed) ? c.seed : session.seed + 1); lastSent = 0; }
      broadcast();
      return send(res, 200, { ok: true, cfg, settings: session.settings, move: moved, dream: dreamt });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) { send(res, 400, { error: String(e.message || e) }); }
};
const PROTO = HTTPS_KEY && HTTPS_CERT ? 'https' : 'http';
(PROTO === 'https' ? https.createServer({ key: fs.readFileSync(HTTPS_KEY), cert: fs.readFileSync(HTTPS_CERT) }, handle) : http.createServer(handle)).listen(PORT, HOST, () => console.log(`Yasmine's mind is running: ${PROTO}://${HOST}:${PORT}/state  (rate ${cfg.rate} windows/s, window ${session.n}, radius ${RADIUS || 'none'}, supervisor ${LLM}${LLM !== 'off' ? ' every ' + EVERY + ' windows = ' + Math.round(EVERY / 6) + ' min of her time' : ''})  files in ${path.relative(root, DIR)}/`));
