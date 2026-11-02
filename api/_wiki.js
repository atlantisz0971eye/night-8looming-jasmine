// Wikipedia, in whatever languages a place is written about. Not a route (the file starts with "_"); api/knowledge.js, api/probe.js and api/around.js use it, and so does the background mind.
// Which editions to ask for a place: the languages of its country (from a country-level reverse geocode, kept for a day) and English. Every edition has its own articles, so a place that is thick
// with articles in one may be bare in another (Cairo: 2 in the Arabic edition within 500 m, many in English); the editions are asked side by side and nothing is added up across them.
const { timedFetch, UA } = require('./_util');
const { offLimits } = require('./_filter');

// ISO country code -> the Wikipedia editions of its main languages (English is always added). A country that is not listed has English only.
const LANGS = {
  fr: ['fr'], de: ['de'], at: ['de'], ch: ['de', 'fr'], li: ['de'], lu: ['fr', 'de'], be: ['nl', 'fr'], nl: ['nl'], es: ['es'], mx: ['es'], ar: ['es'], cl: ['es'], co: ['es'], pe: ['es'], ve: ['es'], uy: ['es'], bo: ['es'], ec: ['es'], cu: ['es'],
  it: ['it'], pt: ['pt'], br: ['pt'], pl: ['pl'], cz: ['cs'], sk: ['sk'], hu: ['hu'], ro: ['ro'], bg: ['bg'], gr: ['el'], tr: ['tr'], ru: ['ru'], ua: ['uk'], by: ['ru'], rs: ['sr'], hr: ['hr'], si: ['sl'],
  se: ['sv'], no: ['no'], dk: ['da'], fi: ['fi'], is: ['is'], ee: ['et'], lv: ['lv'], lt: ['lt'], jp: ['ja'], cn: ['zh'], tw: ['zh'], hk: ['zh'], mo: ['zh'], kr: ['ko'], kp: ['ko'], sg: ['zh'],
  in: ['hi'], pk: ['ur'], bd: ['bn'], np: ['ne'], th: ['th'], vn: ['vi'], id: ['id'], my: ['ms'], ph: ['tl'], il: ['he'], ir: ['fa'], ge: ['ka'], am: ['hy'], az: ['az'], kz: ['kk'], uz: ['uz'], mn: ['mn'],
  iq: ['ar'], sa: ['ar'], ae: ['ar'], eg: ['ar'], ma: ['ar'], dz: ['ar'], tn: ['ar'], jo: ['ar'], lb: ['ar'], sy: ['ar'], ye: ['ar'], kw: ['ar'], qa: ['ar'], om: ['ar'], bh: ['ar'], ly: ['ar'], sd: ['ar'], ke: ['sw'], tz: ['sw'],
};
const LANG_OK = /^[a-z]{2,3}(-[a-z]{2,8})?$/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wikiApi = (lang) => `https://${lang}.wikipedia.org/w/api.php`;

// the editions to ask, local first and English last: ['ja', 'en']
function langsFromCountry(cc) {
  const local = LANGS[String(cc || '').toLowerCase()] || [];
  return [...local.filter((l) => l !== 'en'), 'en'].slice(0, 3);
}

// ---- which country is this? (Nominatim, country level; one question per degree, remembered for a day; nothing found means English only)
const countryCache = new Map();
async function countryOf(lat, lon, fetcher = timedFetch) {
  const key = Math.round(lat) + ',' + Math.round(lon), hit = countryCache.get(key);
  if (hit && Date.now() - hit.at < 86400000) return hit.cc;
  let cc = null;
  try {
    const r = await fetcher(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&zoom=3&format=jsonv2&addressdetails=1&accept-language=en`, { headers: { 'user-agent': UA } }, 6000);
    if (r.ok) { const j = await r.json(); cc = j && j.address && j.address.country_code ? String(j.address.country_code).toLowerCase() : null; }
  } catch { /* out of reach: English only */ }
  countryCache.set(key, { at: Date.now(), cc }); if (countryCache.size > 500) countryCache.delete(countryCache.keys().next().value);
  return cc;
}
async function languagesFor(lat, lon, fetcher) { return langsFromCountry(await countryOf(lat, lon, fetcher)); }
// a list given by the caller (?langs=ja,en), cleaned; null when there is none
function cleanLangs(v) {
  const l = String(v || '').toLowerCase().split(',').map((x) => x.trim()).filter((x) => LANG_OK.test(x));
  return l.length ? [...new Set(l)].slice(0, 3) : null;
}

// ---- asking an edition politely: a few at a time, and "too busy" or a refusal is waited out (at most twice)
let inflight = 0; const queue = [];
async function slot() { if (inflight >= 3) await new Promise((r) => queue.push(r)); inflight++; }
function release() { inflight--; const n = queue.shift(); if (n) n(); }
async function getJson(url, fetcher = timedFetch, tries = 4) {
  await slot();
  try {
    for (let i = 0; i < tries; i++) {
      let r;
      try { r = await fetcher(url, { headers: { 'user-agent': UA } }, 12000); } catch (e) { if (i === tries - 1) throw e; await sleep(700 * (i + 1)); continue; }
      if (r.status === 429 || r.status === 503) { const ra = Number(r.headers && r.headers.get && r.headers.get('retry-after')); if (i < tries - 1) { await sleep(Math.min(5000, (ra > 0 ? ra * 1000 : 900 * (i + 1)))); continue; } throw Object.assign(new Error('wikipedia ' + r.status), { status: r.status }); }
      if (!r.ok) throw Object.assign(new Error('wikipedia ' + r.status), { status: r.status });
      const j = await r.json();
      if (j && j.error && /too-busy|maxlag|ratelimit/i.test(String(j.error.code)) && i < tries - 1) { await sleep(900 * (i + 1)); continue; }
      if (j && j.error) throw new Error('wikipedia: ' + j.error.code);
      return j;
    }
  } finally { release(); }
  throw new Error('wikipedia did not answer');
}

// the articles with coordinates round a point in one edition: [{ pageid, title, lat, lon, dist }] nearest first
async function geosearch(lang, lat, lon, radius, limit, fetcher) {
  const u = new URL(wikiApi(lang));
  u.search = new URLSearchParams({ action: 'query', list: 'geosearch', gscoord: `${lat}|${lon}`, gsradius: String(Math.min(10000, Math.max(10, Math.round(radius)))), gslimit: String(Math.min(500, limit)), format: 'json' });
  const j = await getJson(u, fetcher);
  return ((j.query || {}).geosearch || []).map((h) => ({ pageid: h.pageid, title: h.title, lat: h.lat, lon: h.lon, dist: h.dist }));
}

// how many articles lie within `radius` of a point, in each edition asked: { counts: { ja: 48, en: 342 }, count: 342 } (count: the most any one edition has; the editions overlap, so they are not added).
// An edition that does not answer is left out and named in `failed` (the count is then a lower bound); if none does, count is null.
async function probe(lat, lon, radius = 500, langs = null, fetcher) {
  const ls = langs || (await languagesFor(lat, lon, fetcher)), counts = {}, failed = [];
  await Promise.all(ls.map(async (l) => { try { counts[l] = (await geosearch(l, lat, lon, radius, 500, fetcher)).length; } catch { failed.push(l); } }));
  const v = Object.values(counts);
  return { counts, count: v.length ? Math.max(...v) : null, langs: ls, failed };
}

// the articles round a point, for her sense of where there is something to learn: names and places only. One request to each edition gives the Wikidata item, the place and the short description
// of up to 500 articles; an article written in two editions is one (the same item), and what is never told to her (schools, clinics: see api/_filter.js) is left out here as well, so that she
// does not smell food that she will not be given. Without an item, two articles within about 10 m of one another are taken for one.
async function around(lat, lon, radius = 3000, langs = null, fetcher) {
  const ls = langs || (await languagesFor(lat, lon, fetcher)), seenQ = new Set(), seenP = new Set(), items = [], failed = [];
  for (const l of ls) {
    let pages = [];
    try {
      const u = new URL(wikiApi(l));
      u.search = new URLSearchParams({ action: 'query', generator: 'geosearch', ggscoord: `${lat}|${lon}`, ggsradius: String(Math.min(10000, Math.max(10, Math.round(radius)))), ggslimit: '500', prop: 'coordinates|pageprops|description', ppprop: 'wikibase_item', colimit: 'max', format: 'json' });
      pages = Object.values(((await getJson(u, fetcher)).query || {}).pages || {});
    } catch { failed.push(l); continue; }
    for (const p of pages) {
      const c = p.coordinates && p.coordinates[0]; if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lon)) continue;
      const q = p.pageprops && p.pageprops.wikibase_item, k = c.lat.toFixed(4) + ',' + c.lon.toFixed(4);
      if (q ? seenQ.has(q) : seenP.has(k)) continue;
      if (offLimits(p.title, p.description)) continue;
      if (q) seenQ.add(q); seenP.add(k);
      items.push({ name: p.title, lat: c.lat, lon: c.lon, lang: l });
    }
  }
  return { items, langs: ls, failed };
}

module.exports = { LANGS, langsFromCountry, countryOf, languagesFor, cleanLangs, getJson, geosearch, probe, around, wikiApi, clearCache: () => countryCache.clear() };
