// GET /api/probe?lat=..&lon=..[&radius=500][&langs=ja,en]
// POST /api/probe  { points: [{ id?, lat, lon }, ...], radius? }   (at most 12 points)
// How much there is to learn round a place: the number of Wikipedia articles with coordinates within `radius` metres (500 by default, at most 2000), in each edition asked (the languages of the
// country, and English), and the largest of them as `count`. Articles, not facts: an article has about five. The editions overlap, so they are not added. Cached for a day; no keys.
const { json, readBody } = require('./_util');
const wiki = require('./_wiki');

const TTL_MS = 24 * 3600000, cache = new Map();
const num = (v) => (v === null || v === '' || v === undefined || !Number.isFinite(Number(v)) ? NaN : Number(v));

async function one(p, radius, langs, fetcher) {
  const lat = num(p && p.lat), lon = num(p && p.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return { id: p && p.id, error: 'not a place' };
  const rl = Math.round(lat * 1000) / 1000, ro = Math.round(lon * 1000) / 1000, key = `${rl},${ro},${radius},${(langs || []).join('+')}`, hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return { id: p.id, ...hit.value };
  const value = { lat: rl, lon: ro, ...(await wiki.probe(rl, ro, radius, langs, fetcher)) };
  if (value.count !== null && !value.failed.length) { cache.set(key, { at: Date.now(), value }); if (cache.size > 2000) cache.delete(cache.keys().next().value); }
  return { id: p.id, ...value };
}

module.exports = async (req, res, deps = {}) => {
  const fetcher = deps.fetch;
  let points, radius = 500, langs = null;
  try {
    if (req.method === 'POST') { const b = await readBody(req); points = (Array.isArray(b.points) ? b.points : []).slice(0, 12); radius = Number(b.radius) || 500; langs = wiki.cleanLangs(b.langs); }
    else { const u = new URL(req.url, 'http://x'); points = [{ lat: u.searchParams.get('lat'), lon: u.searchParams.get('lon') }]; radius = Number(u.searchParams.get('radius')) || 500; langs = wiki.cleanLangs(u.searchParams.get('langs')); }
  } catch { return json(res, 400, { error: 'bad json' }); }
  radius = Math.min(2000, Math.max(100, Math.round(radius)));
  if (!points.length) return json(res, 400, { error: 'points required' });
  try { const results = await Promise.all(points.map((p) => one(p, radius, langs, fetcher))), whole = results.every((r) => !r.failed || !r.failed.length); json(res, 200, { radius, results, credit: 'Wikipedia contributors (CC BY-SA 4.0)' }, { 'cache-control': whole ? 'public, s-maxage=86400' : 'no-store' }); }
  catch (e) { json(res, 502, { error: 'probe failed: ' + (e && e.message) }); }
};
module.exports.clearCache = () => cache.clear();
