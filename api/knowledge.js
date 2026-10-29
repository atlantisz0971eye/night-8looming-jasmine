// GET /api/knowledge?lat=..&lon=..[&radius=250]   what can be told about the places around a point.
// Real Wikipedia text only (CC BY-SA 4.0): each article near the point, as sentences, with its short description first.
// Used by Yasmine's learning mind: facts she is told, kept apart from what she senses. No Google, no keys.
// The position is rounded to about 100 m and the answers are cached for a day.
const { json, timedFetch, UA, distanceM } = require('./_util');

const WIKI = 'https://en.wikipedia.org/w/api.php';
const TTL_MS = 24 * 3600000;
const cache = new Map();

// A refusal that says how long to wait (Retry-After, in seconds), so callers can back off properly.
function refused(r) {
  const ra = Number(r.headers && r.headers.get && r.headers.get('retry-after'));
  return Object.assign(new Error('wikipedia ' + r.status + (ra ? ' (retry after ' + ra + ' s)' : '')), { status: r.status, retryAfter: Number.isFinite(ra) && ra > 0 ? ra : null });
}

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
  g.search = new URLSearchParams({ action: 'query', list: 'geosearch', gscoord: `${lat}|${lon}`, gsradius: String(radius), gslimit: '10', format: 'json', maxlag: '5' });
  const r = await timedFetch(g, { headers: { 'user-agent': UA } });
  if (!r.ok) throw refused(r);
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

// ---- the whole neighbourhood at once, for the background mind: one polite crawl, then no more requests ----
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
function gridPoints(lat, lon, radiusM, stepM) {
  const out = [], dLat = stepM / 110540, dLon = stepM / (111320 * Math.cos((lat * Math.PI) / 180)), n = Math.ceil(radiusM / stepM);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const p = { lat: lat + i * dLat, lon: lon + j * dLon };
    if (distanceM(lat, lon, p.lat, p.lon) <= radiusM + stepM / 2) out.push(p);
  }
  return out;
}
// every Wikipedia article with coordinates around a centre, as sentences. delayMs between requests; a refusal waits as told (or 30 s) and tries again.
async function crawlArea({ lat, lon, radius = 7000, step = 2500, delayMs = 1000, sleep = sleepMs, onProgress = () => {}, retries = 5 } = {}) {
  const call = async (url) => {
    for (let k = 0; ; k++) {
      await sleep(delayMs);
      const r = await timedFetch(url, { headers: { 'user-agent': UA } }, 20000);
      if (r.ok) return r.json();
      const err = refused(r);
      if (k >= retries || ![429, 503].includes(r.status)) throw err;
      onProgress({ waiting: err.retryAfter || 30, why: err.message });
      await sleep((err.retryAfter || 30) * 1000);
    }
  };
  const found = new Map(), pts = gridPoints(lat, lon, radius, step);
  for (let i = 0; i < pts.length; i++) {
    const g = new URL(WIKI);
    g.search = new URLSearchParams({ action: 'query', list: 'geosearch', gscoord: `${pts[i].lat}|${pts[i].lon}`, gsradius: String(Math.min(10000, Math.round(step * 1.2))), gslimit: '500', format: 'json', maxlag: '5' });
    const hits = ((await call(g)).query || {}).geosearch || [];
    for (const h of hits) if (!found.has(h.pageid)) found.set(h.pageid, { title: h.title, lat: h.lat, lon: h.lon });
    onProgress({ stage: 'search', done: i + 1, of: pts.length, articles: found.size });
  }
  const ids = [...found.keys()], out = [];
  for (let i = 0; i < ids.length; i += 20) {
    const e = new URL(WIKI);
    e.search = new URLSearchParams({ action: 'query', prop: 'extracts|description', exintro: '1', explaintext: '1', exchars: '2200', exlimit: 'max', format: 'json', maxlag: '5', pageids: ids.slice(i, i + 20).join('|') });
    const pages = ((await call(e)).query || {}).pages || {};
    for (const id of ids.slice(i, i + 20)) {
      const p = pages[id] || {}, f = found.get(id);
      if (offLimits(f.title, p.description)) continue;
      const facts = sentences(p.extract); if (p.description) facts.unshift(`${f.title}: ${p.description}.`);
      if (facts.length) out.push({ name: f.title, lat: f.lat, lon: f.lon, pageid: id, facts });
    }
    onProgress({ stage: 'extracts', done: Math.min(i + 20, ids.length), of: ids.length, kept: out.length });
  }
  return out;
}
// the articles of a saved list that lie within `radius` metres of a point, in the shape /api/knowledge answers
function placesFromList(list, lat, lon, radius = 300) {
  return list.map((a) => ({ ...a, source: 'wikipedia', kind: 'article', distance_m: Math.round(distanceM(lat, lon, a.lat, a.lon)) })).filter((a) => a.distance_m <= radius).sort((a, b) => a.distance_m - b.distance_m).slice(0, 10);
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
Object.assign(module.exports, { sentences, articlesNear, offLimits, crawlArea, gridPoints, placesFromList, clearCache: () => cache.clear() });
