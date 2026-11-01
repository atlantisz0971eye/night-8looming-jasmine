// GET /api/knowledge?lat=..&lon=..[&radius=250]   what can be told about the places around a point.
// Real Wikipedia text only (CC BY-SA 4.0): each article near the point, as sentences, with its short description first.
// Used by Yasmine's learning mind: facts she is told, kept apart from what she senses. No Google, no keys.
// The position is rounded to about 100 m and the answers are cached for a day.
const { json, timedFetch, UA, distanceM } = require('./_util');
const wiki = require('./_wiki');

const WIKI = 'https://en.wikipedia.org/w/api.php';
const TTL_MS = 24 * 3600000;
const cache = new Map();

// A refusal that says how long to wait (Retry-After, in seconds), so callers can back off properly.
function refused(r) {
  const ra = Number(r.headers && r.headers.get && r.headers.get('retry-after'));
  return Object.assign(new Error('wikipedia ' + r.status + (ra ? ' (retry after ' + ra + ' s)' : '')), { status: r.status, retryAfter: Number.isFinite(ra) && ra > 0 ? ra : null });
}

// sentences of an extract: whole, not too short, not too long, at most a dozen. A full stop, ! or ? ends one when a capital letter (of any script that has capitals), a digit or a quote follows;
// the full stops of the scripts written without spaces (。！？ ؟ ۔ । ॥) end one wherever they are. Scripts that pack a sentence into few letters (Chinese, Japanese, Korean, Thai) are measured shorter.
const DENSE = /[\u0e00-\u0eff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g;
function sentences(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[\p{Lu}\p{N}"'(«“„])|(?<=[。！？؟۔।॥])\s*/u)
    .map((s) => s.trim())
    .filter((s) => { const dense = (s.match(DENSE) || []).length > s.length * 0.3; return dense ? s.length >= 12 && s.length <= 160 : s.length >= 30 && s.length <= 420; })
    .slice(0, 12);
}

// The project never talks about schools, nurseries or clinics (children, health): they are not told to her either. In English by the words; in other languages by the words of the commonest
// ones (below), and by the English description Wikidata gives the same thing (see offLimits). A best effort: a language that is not listed here is not filtered by its own words.
const OFF_LIMITS = /\b(school|academy|nursery|pre-?school|kindergarten|sixth form|hospital|clinic|surgery|medical cent(?:re|er)|health cent(?:re|er))\b/i;
const MUSEUMISH = /\b(museum|gallery|heritage)\b/i;
const SPACED = ['école', 'ecole', 'collège', 'lycée', 'crèche', 'hôpital', 'clinique', 'schule', 'krankenhaus', 'klinik', 'kindergarten', 'escuela', 'colegio', 'guardería', 'clínica', 'hospital', 'scuola', 'ospedale', 'asilo nido',
  'escola', 'creche', 'школа', 'гимназия', 'лицей', 'больница', 'поликлиника', 'детский сад', 'школа', 'مدرسة', 'مستشفى', 'عيادة', 'روضة', 'okul', 'hastane', 'anaokulu', 'szkoła', 'szpital', 'przychodnia',
  'škola', 'nemocnice', 'skola', 'sjukhus', 'sykehus', 'skole', 'sairaala', 'koulu', 'σχολείο', 'νοσοκομείο', 'בית ספר', 'בית חולים', 'स्कूल', 'अस्पताल', 'โรงเรียน', 'โรงพยาบาล', 'trường', 'bệnh viện', 'sekolah', 'rumah sakit', 'shule', 'hospitali'];
const UNSPACED = ['学校', '學校', '小学', '中学', '小學', '中學', '幼儿园', '幼稚园', '幼稚園', '托儿所', '医院', '醫院', '诊所', '診所', '保育園', '病院', 'クリニック', '診療所', '학교', '병원', '유치원', '어린이집'];
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const OFF_LIMITS_ML = new RegExp(`(?<![\\p{L}])(?:${SPACED.map(esc).join('|')})(?![\\p{L}])|${UNSPACED.map(esc).join('|')}`, 'iu');
const MUSEUMISH_ML = new RegExp(`(?<![\\p{L}])(?:musée|museo|museu|muzeum|múzeum|müze|музей|متحف|museum|gallery|galerie|galleria)(?![\\p{L}])|博物馆|博物館|美術館|美术馆|ミュージアム|박물관|미술관`, 'iu');
// title, the article's own short description, and (when it is known) the English description Wikidata gives the same thing
function offLimits(title, description, english = '') {
  const t = `${title} ${description || ''}`, en = `${english || ''}`;
  if (OFF_LIMITS.test(t) && !MUSEUMISH.test(t)) return true;
  if (en && OFF_LIMITS.test(en) && !MUSEUMISH.test(en)) return true;
  return OFF_LIMITS_ML.test(t) && !MUSEUMISH_ML.test(t);
}

// What can be told of a place, in the editions asked (['en'] when none is given: as it always was). Each edition's nearest articles are read as sentences, the school/clinic filter is applied
// (by the article's own words, and by the English description Wikidata gives the same thing), and the editions are merged by Wikidata item: an article written in two of them is told once, in the first one asked.
async function wikidataEnglish(ids, fetcher) {
  const out = new Map(); if (!ids.length) return out;
  try {
    const u = new URL('https://www.wikidata.org/w/api.php');
    u.search = new URLSearchParams({ action: 'wbgetentities', ids: ids.slice(0, 50).join('|'), props: 'descriptions|labels', languages: 'en', format: 'json' });
    const j = await wiki.getJson(u, fetcher);
    for (const [id, e] of Object.entries(j.entities || {})) out.set(id, [((e.labels || {}).en || {}).value, ((e.descriptions || {}).en || {}).value].filter(Boolean).join(' '));
  } catch { /* the filter then rests on the article's own words */ }
  return out;
}
async function articlesNear(lat, lon, radius, langs = ['en'], fetcher = timedFetch) {
  const places = [], seenQ = new Set(); places.skipped = [];
  for (const lang of langs) {
    let hits = [];
    try { const u = new URL(wiki.wikiApi(lang)); u.search = new URLSearchParams({ action: 'query', list: 'geosearch', gscoord: `${lat}|${lon}`, gsradius: String(radius), gslimit: '10', format: 'json' }); hits = ((await wiki.getJson(u, fetcher)).query || {}).geosearch || []; }
    catch (e) { if (langs.length === 1) throw e; places.skipped.push(lang); continue; }
    if (!hits.length) continue;
    const e = new URL(wiki.wikiApi(lang));
    e.search = new URLSearchParams({ action: 'query', prop: 'extracts|description|pageprops', ppprop: 'wikibase_item', exintro: '1', explaintext: '1', exchars: '2200', exlimit: 'max', format: 'json', pageids: hits.map((h) => h.pageid).join('|') });
    let pages = {}; try { pages = ((await wiki.getJson(e, fetcher)).query || {}).pages || {}; } catch { /* titles only */ }
    const qid = (h) => ((pages[h.pageid] || {}).pageprops || {}).wikibase_item || null;
    const en = lang === 'en' ? new Map() : await wikidataEnglish(hits.map(qid).filter(Boolean), fetcher);
    for (const h of hits) {
      const p = pages[h.pageid] || {}, q = qid(h);
      if (q && seenQ.has(q)) continue;
      if (offLimits(h.title, p.description, q ? en.get(q) : '')) continue;
      if (q) seenQ.add(q);
      const facts = sentences(p.extract);
      if (p.description) facts.unshift(`${h.title}: ${p.description}.`);
      places.push({ name: h.title, source: 'wikipedia', kind: 'article', distance_m: Math.round(h.dist), lat: h.lat, lon: h.lon, pageid: h.pageid, lang, url: `https://${lang}.wikipedia.org/?curid=${h.pageid}`, facts });
    }
  }
  return places.sort((a, b) => a.distance_m - b.distance_m);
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
  const q = (k) => { const v = url.searchParams.get(k); return v === null || v.trim() === '' ? NaN : Number(v); };   // an empty or missing number is not 0
  const lat = q('lat');
  const lon = q('lon');
  const radius = Math.min(Math.max(Number(url.searchParams.get('radius')) || 250, 100), 600);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return json(res, 400, { error: 'lat and lon required' });
  const rl = Math.round(lat * 1000) / 1000, ro = Math.round(lon * 1000) / 1000;
  const langs = wiki.cleanLangs(url.searchParams.get('langs')) || (await wiki.languagesFor(rl, ro));
  const key = `${rl},${ro},${radius},${langs.join('+')}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return json(res, 200, hit.value, { 'cache-control': 'public, s-maxage=86400' });
  try {
    const places = await articlesNear(rl, ro, radius, langs);
    const value = { lat: rl, lon: ro, radius, langs, skipped: places.skipped || [], places: [...places], credit: 'Wikipedia contributors (CC BY-SA 4.0)' };
    cache.set(key, { at: Date.now(), value });
    json(res, 200, value, { 'cache-control': 'public, s-maxage=86400' });
  } catch (e) {
    json(res, 502, { error: 'knowledge failed: ' + (e && e.message) });
  }
}

module.exports = handler;
Object.assign(module.exports, { sentences, articlesNear, offLimits, crawlArea, gridPoints, placesFromList, clearCache: () => cache.clear() });
