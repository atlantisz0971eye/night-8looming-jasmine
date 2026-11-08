// Offline test of api/_quota.js and of the free allowance on /api/jasmine (a fake store, a fake DeepSeek). Run: node scripts/test_quota.mjs
import assert from 'assert';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);

// a tiny Upstash stand-in: GET, SET (PX ignored), INCR, INCRBY, EXPIRE over /pipeline
const db = new Map();
const store = async (url, opts) => {
  if (!String(url).endsWith('/pipeline')) throw new Error('unexpected ' + url);
  const out = JSON.parse(opts.body).map(([op, k, v]) => {
    if (op === 'GET') return { result: db.has(k) ? String(db.get(k)) : null };
    if (op === 'SET') { db.set(k, v); return { result: 'OK' }; }
    if (op === 'INCR') { db.set(k, Number(db.get(k) || 0) + 1); return { result: db.get(k) }; }
    if (op === 'INCRBY') { db.set(k, Number(db.get(k) || 0) + Number(v)); return { result: db.get(k) }; }
    return { result: 1 };
  });
  return { ok: true, json: async () => out };
};
const req = (h = {}) => ({ headers: h, socket: { remoteAddress: '1.2.3.4' } });

(async () => {
  process.env.ANTS_ACCESS_CODE = 'owner'; process.env.DEEPSEEK_API_KEY = 'k';
  delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN;
  const q = require('../api/_quota.js');
  // without a store nothing is open, but the owner always is
  assert((await q.admit(req(), 'jasmine', { fetcher: store })).status === 401, 'no store: closed to the public');
  assert((await q.admit(req({ 'x-ants-code': 'owner' }), 'jasmine', { fetcher: store })).admin, 'the owner is let in');
  process.env.KV_REST_API_URL = 'https://store.test'; process.env.KV_REST_API_TOKEN = 't';
  process.env.PUBLIC_JASMINE_PER_DAY = '3'; process.env.PUBLIC_MIN_GAP_MS = '1000'; process.env.PUBLIC_DAILY_USD = '0.01';
  const v = { 'x-ants-visitor': 'a'.repeat(24) };
  let t = Date.parse('2026-11-08T12:00:00Z');
  for (let i = 0; i < 3; i++) { const a = await q.admit(req(v), 'jasmine', { fetcher: store, now: t += 2000 }); assert(a.ok && !a.admin && a.remaining === 2 - i, 'a visitor may talk: ' + JSON.stringify(a)); }
  let a = await q.admit(req(v), 'jasmine', { fetcher: store, now: t += 2000 }); assert(!a.ok && a.status === 429 && a.scope === 'visitor', 'then their allowance is used up');
  const w = { 'x-ants-visitor': 'b'.repeat(24) };
  assert((await q.admit(req(w), 'jasmine', { fetcher: store, now: t += 10 })).ok, 'another visitor is not affected');
  a = await q.admit(req(w), 'jasmine', { fetcher: store, now: t += 10 }); assert(!a.ok && a.scope === 'gap', 'two calls too close together: wait');
  assert((await q.admit(req(w), 'jasmine', { fetcher: store, now: t + 86400000 })).ok, 'the next day is a new allowance');
  assert((await q.admit(req(v), 'jasmine', { fetcher: store, now: t + 86400000 + 5000 })).ok, 'for everyone');
  // cost: 1000 fresh input tokens, 1000 cached, 500 out = 270 + 70 + 550 millionths of a dollar
  assert.strictEqual(q.costMicro({ prompt_tokens: 2000, prompt_cache_hit_tokens: 1000, completion_tokens: 500 }), 890);
  const T = t + 3 * 86400000;
  await q.charge({ admin: false }, { prompt_tokens: 40000, completion_tokens: 0 }, { fetcher: store, now: T });   // 0.0108 dollars: past the cap of 0.01
  a = await q.admit(req({ 'x-ants-visitor': 'c'.repeat(24) }), 'jasmine', { fetcher: store, now: T }); assert(!a.ok && a.scope === 'site', 'past the day\'s cap, nobody without the code: ' + JSON.stringify(a));
  assert((await q.admit(req({ 'x-ants-code': 'owner' }), 'jasmine', { fetcher: store, now: T })).ok, 'except the owner');
  await q.charge({ admin: true }, { prompt_tokens: 1e6 }, { fetcher: store, now: T }); assert(db.get('spend:' + q.day(T)) === 10800, 'the owner\'s use is counted apart and never caps the public');
  assert(q.visitorOf(req({ 'x-ants-visitor': 'bad id!' })).startsWith('ip:'), 'a malformed id falls back to the address');
  // the whole endpoint: a visitor without the code gets an answer, and its tokens are charged
  process.env.PUBLIC_DAILY_USD = '2'; db.clear();
  const jasmine = require('../api/jasmine.js');
  const fetcher = async (url, opts) => String(url).includes('store.test') ? store(url, opts) : { ok: true, json: async () => ({ usage: { prompt_tokens: 3000, completion_tokens: 200 }, choices: [{ message: { content: JSON.stringify({ say: 'She is asleep. Let her be.', actions: [] }) } }] }) };
  const res = { code: 0, body: null, setHeader() {}, end(b) { this.body = JSON.parse(b); }, set statusCode(c) { this.code = c; }, get statusCode() { return this.code; } };
  const r0 = { method: 'POST', headers: { 'x-ants-visitor': 'd'.repeat(24), 'content-type': 'application/json' }, socket: {}, body: { utterance: 'how is she?', candidates: [] } };
  await jasmine(r0, res, { fetch: fetcher });
  assert(res.code === 200 && res.body.say && res.body.remaining === 2, 'a visitor without the code is answered: ' + JSON.stringify(res.body));
  assert(Number(db.get('spend:' + q.day())) === 3000 * 0.27 + 200 * 1.1, 'and what it cost is counted: ' + db.get('spend:' + q.day()));
  console.log('quota: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
