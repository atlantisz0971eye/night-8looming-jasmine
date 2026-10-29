// GET /api/knowledge?lat=..&lon=..[&radius=250]   what can be told about the places around a point.
// Real Wikipedia text only (CC BY-SA 4.0): each article near the point, as sentences, with its short description first.
// Used by Yasmine's learning mind: facts she is told, kept apart from what she senses. No Google, no keys.
// The position is rounded to about 100 m and the answers are cached for a day.
const { json, timedFetch, UA } = require('./_util');

const WIKI = 'https://en.wikipedia.org/w/api.php';
const TTL_MS = 24 * 3600000;
const cache = new Map();

// sentences of an extract: whole, not too short, not too long, at most a dozen
function sentences(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 30 && s.length <= 420)
    .slice(0, 12);
}

// The project never talks about schools, nurseries or clinics (children, health): they are not told to her either.
const OFF_LIMITS = /\b(school|academy|nursery|pre-?school|kindergarten|sixth form|hospital|clinic|surgery|medical cent(?:re|er)|health cent(?:re|er))\b/i;
const MUSEUMISH = /\b(museum|gallery|heritage)\b/i;
function offLimits(title, description) { const t = `${title} ${description || ''}`; return OFF_LIMITS.test(t) && !MUSEUMISH.test(t); }

async function articlesNear(lat, lon, radius) {
  const g = new URL(WIKI);
  g.search = new URLSearchParams({ action: 'query', list: 'geosearch', gscoord: `${lat}|${lon}`, gsradius: String(radius), gslimit: '10', format: 'json' });
  const r = await timedFetch(g, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error('wikipedia ' + r.status);
  const hits = ((await r.json()).query || {}).geosearch || [];
  if (!hits.length) return [];
  const e = new URL(WIKI);
  e.search = new URLSearchParams({
    action: 'query', prop: 'extracts|description', exintro: '1', explaintext: '1', exchars: '2200', exlimit: 'max', format: 'json',
    pageids: hits.map((h) => h.pageid).join('|'),
  });
  const er = await timedFetch(e, { headers: { 'user-agent': UA } });
  const pages = er.ok ? ((await er.json()).query || {}).pages || {} : {};
  return hits.filter((h) => !offLimits(h.title, (pages[h.pageid] || {}).description)).map((h) => {
    const p = pages[h.pageid] || {};
    const facts = sentences(p.extract);
    if (p.description) facts.unshift(`${h.title}: ${p.description}.`);
    return { name: h.title, source: 'wikipedia', kind: 'article', distance_m: Math.round(h.dist), lat: h.lat, lon: h.lon, pageid: h.pageid, facts };
  });
}

async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  const lat = Number(url.searchParams.get('lat'));
  const lon = Number(url.searchParams.get('lon'));
  const radius = Math.min(Math.max(Number(url.searchParams.get('radius')) || 250, 100), 600);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return json(res, 400, { error: 'lat and lon required' });
  const rl = Math.round(lat * 1000) / 1000, ro = Math.round(lon * 1000) / 1000;
  const key = `${rl},${ro},${radius}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return json(res, 200, hit.value, { 'cache-control': 'public, s-maxage=86400' });
  try {
    const places = await articlesNear(rl, ro, radius);
    const value = { lat: rl, lon: ro, radius, places, credit: 'Wikipedia contributors (CC BY-SA 4.0)' };
    cache.set(key, { at: Date.now(), value });
    json(res, 200, value, { 'cache-control': 'public, s-maxage=86400' });
  } catch (e) {
    json(res, 502, { error: 'knowledge failed: ' + (e && e.message) });
  }
}

module.exports = handler;
Object.assign(module.exports, { sentences, articlesNear, offLimits, clearCache: () => cache.clear() });
