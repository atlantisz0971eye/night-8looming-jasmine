// GET /api/around?lat=..&lon=..[&radius=3000][&langs=ja,en]
// The articles with coordinates round a point (names and places, nothing else), merged across the editions of the country's languages and English: where there is something to learn.
// Yasmine's own sense of where there is food reads it, in a place that her crawled list does not cover. The point is rounded to about a kilometre; cached for a day; no keys.
const { json } = require('./_util');
const wiki = require('./_wiki');

const TTL_MS = 24 * 3600000, cache = new Map();

module.exports = async (req, res, deps = {}) => {
  const u = new URL(req.url, 'http://x'), q = (k) => { const v = u.searchParams.get(k); return v === null || v.trim() === '' ? NaN : Number(v); }, lat = q('lat'), lon = q('lon');   // an empty or missing number is not 0
  const radius = Math.min(5000, Math.max(500, Math.round(Number(u.searchParams.get('radius')) || 3000)));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return json(res, 400, { error: 'lat and lon required' });
  const rl = Math.round(lat * 100) / 100, ro = Math.round(lon * 100) / 100, langs = wiki.cleanLangs(u.searchParams.get('langs')) || (await wiki.languagesFor(rl, ro, deps.fetch));
  const key = `${rl},${ro},${radius},${langs.join('+')}`, hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return json(res, 200, hit.value, { 'cache-control': 'public, s-maxage=86400' });
  try {
    const value = { lat: rl, lon: ro, radius: radius + 700, ...(await wiki.around(rl, ro, radius + 700, langs, deps.fetch)), credit: 'Wikipedia contributors (CC BY-SA 4.0)' };
    const whole = !value.failed || !value.failed.length;   // an edition that did not answer leaves the list short: that is not kept (here or in the CDN) for a day
    if (whole) { cache.set(key, { at: Date.now(), value }); if (cache.size > 300) cache.delete(cache.keys().next().value); }
    json(res, 200, value, { 'cache-control': whole ? 'public, s-maxage=86400' : 'no-store' });
  } catch (e) { json(res, 502, { error: 'around failed: ' + (e && e.message) }); }
};
module.exports.clearCache = () => cache.clear();
