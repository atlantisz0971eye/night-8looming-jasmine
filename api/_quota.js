// Who may use the paid endpoints, and how much. The owner's access code (ANTS_ACCESS_CODE, header x-ants-code) is never limited: it is for the
// exhibition and for testing. Anyone else may talk to Jasmine and hear the narration, within limits, once a shared store is configured:
//   per visitor per day   PUBLIC_JASMINE_PER_DAY (20 replies), PUBLIC_NARRATE_PER_DAY (60 stretches), and PUBLIC_MIN_GAP_MS (3000) between two calls
//   for the whole site    PUBLIC_DAILY_USD (2): what the public has cost today, metered from the model's own count of tokens; past it, everyone
//                          without the code gets the free version (offline lines, Jasmine resting) until the next day (UTC)
// The store is Upstash Redis over its REST API (KV_REST_API_URL / KV_REST_API_TOKEN with the prefix KV, STORAGE_REST_API_URL / _TOKEN with the integration's default prefix, or UPSTASH_REDIS_REST_URL / _TOKEN).
// Without a store, or with PUBLIC_OPEN=0, nothing is open to the public: as before, the code is needed. The voice (ElevenLabs) always needs the code.
// A visitor is the id the page keeps (header x-ants-visitor), else the address. A visitor can make a new id; the site's daily cap is what holds.
const { hasAccess } = require('./_util');

const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
const storeUrl = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || process.env.STORAGE_REST_API_URL || '';
const storeToken = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || process.env.STORAGE_REST_API_TOKEN || '';
const limits = () => ({ usdPerDay: num(process.env.PUBLIC_DAILY_USD, 2), jasmine: num(process.env.PUBLIC_JASMINE_PER_DAY, 20), narrate: num(process.env.PUBLIC_NARRATE_PER_DAY, 60), gapMs: num(process.env.PUBLIC_MIN_GAP_MS, 3000) });
// DeepSeek's prices, US dollars per million tokens (check them against the bill): a fresh input token, one from the cache, an output token
const prices = () => ({ in: num(process.env.DEEPSEEK_PRICE_IN, 0.27), cached: num(process.env.DEEPSEEK_PRICE_CACHED, 0.07), out: num(process.env.DEEPSEEK_PRICE_OUT, 1.1) });
const day = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
const publicOpen = () => Boolean(storeUrl() && storeToken() && process.env.DEEPSEEK_API_KEY) && process.env.PUBLIC_OPEN !== '0';

async function store(cmds, fetcher = fetch) {
  const r = await fetcher(storeUrl() + '/pipeline', { method: 'POST', headers: { authorization: 'Bearer ' + storeToken(), 'content-type': 'application/json' }, body: JSON.stringify(cmds) });
  if (!r.ok) throw new Error('store answered ' + r.status);
  return (await r.json()).map((x) => (x && 'result' in x ? x.result : null));
}

function visitorOf(req) {
  const v = String(req.headers['x-ants-visitor'] || '');
  if (/^[a-z0-9]{16,40}$/i.test(v)) return 'v:' + v;
  return 'ip:' + String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim().slice(0, 64);
}

// kind: 'jasmine' | 'narrate'. { ok: true, admin, remaining } or { ok: false, status, error, scope }
async function admit(req, kind, { fetcher = fetch, now = Date.now() } = {}) {
  if (hasAccess(req)) return { ok: true, admin: true };
  if (!publicOpen()) return { ok: false, status: 401, error: 'access code required', scope: 'closed' };
  const L = limits(), d = day(now), v = visitorOf(req), used = `use:${d}:${kind}:${v}`, gap = `gap:${kind}:${v}`;
  let spent, n, last;
  try { [spent, n, last] = await store([['GET', `spend:${d}`], ['GET', used], ['GET', gap]], fetcher); }
  catch { return { ok: false, status: 503, error: 'the free allowance cannot be checked just now', scope: 'store' }; }   // a store that cannot be read opens nothing
  if (Number(spent || 0) >= L.usdPerDay * 1e6) return { ok: false, status: 429, error: 'the free allowance for today is used up', scope: 'site' };
  if (Number(n || 0) >= L[kind]) return { ok: false, status: 429, error: 'your free allowance for today is used up', scope: 'visitor' };
  if (last && now - Number(last) < L.gapMs) return { ok: false, status: 429, error: 'too fast: wait a moment', scope: 'gap' };
  try { await store([['INCR', used], ['EXPIRE', used, 172800], ['SET', gap, String(now), 'PX', String(L.gapMs)]], fetcher); }
  catch { return { ok: false, status: 503, error: 'the free allowance cannot be checked just now', scope: 'store' }; }
  return { ok: true, admin: false, remaining: Math.max(0, L[kind] - Number(n || 0) - 1) };
}

// what a call cost, in millionths of a dollar, from DeepSeek's usage block
function costMicro(usage) {
  if (!usage) return 0;
  const P = prices(), hit = Number(usage.prompt_cache_hit_tokens || 0), prompt = Number(usage.prompt_tokens || 0), fresh = Math.max(0, prompt - hit);
  return Math.ceil(fresh * P.in + hit * P.cached + Number(usage.completion_tokens || 0) * P.out);
}
// adds a call's cost to today's count: the public's (which the cap reads) or the owner's (kept apart, never capped)
async function charge(adm, usage, { fetcher = fetch, now = Date.now() } = {}) {
  const micro = costMicro(usage); if (!micro || !storeUrl() || !storeToken()) return micro;
  const key = `${adm && adm.admin ? 'spend_owner' : 'spend'}:${day(now)}`;
  try { await store([['INCRBY', key, String(micro)], ['EXPIRE', key, 604800]], fetcher); } catch { /* a lost count is better than a lost answer */ }
  return micro;
}

// for /api/health: what the public may do today (no secrets)
async function publicStatus({ fetcher = fetch, now = Date.now() } = {}) {
  if (!publicOpen()) return { open: false };
  const L = limits();
  try { const [spent] = await store([['GET', `spend:${day(now)}`]], fetcher); return { open: Number(spent || 0) < L.usdPerDay * 1e6, jasmine_per_day: L.jasmine, narrate_per_day: L.narrate }; }
  catch { return { open: false }; }
}

module.exports = { admit, charge, costMicro, publicStatus, publicOpen, visitorOf, limits, day };
