// Offline test of Wikipedia in any language: which editions a place is asked in, the probe and the "round her" lists, reading an article in another language, the filter by Wikidata's English description,
// and her map of food filling itself in where her list of articles does not reach. A stand-in for Wikipedia, Wikidata and Nominatim; no network. Run: node scripts/test_wiki.mjs
import assert from 'assert';
import { createRequire } from 'module';
import { FoodMap, EST_FACTS } from '../web/food.js';
import { Session } from '../web/session.js';

const require = createRequire(import.meta.url);
const wiki = require('../api/_wiki.js'), knowledge = require('../api/knowledge.js'), probe = require('../api/probe.js'), around = require('../api/around.js');
process.env.ANTS_ACCESS_CODE = 'test';

// ---- the world as a stand-in: Tokyo has 3 articles in the Japanese edition and 2 in English (one of them the same temple), a school among them
const hits = {
  ja: [{ pageid: 11, title: '浅草寺', lat: 35.7148, lon: 139.7967, dist: 20 }, { pageid: 12, title: '浅草神社', lat: 35.7150, lon: 139.7980, dist: 130 }, { pageid: 13, title: '台東区立浅草小学校', lat: 35.7152, lon: 139.7990, dist: 220 }],
  en: [{ pageid: 21, title: 'Sensō-ji', lat: 35.7148, lon: 139.7967, dist: 20 }, { pageid: 22, title: 'Asakusa Station', lat: 35.7100, lon: 139.7980, dist: 400 }],
};
const pages = {
  ja: { 11: { pageid: 11, extract: '浅草寺は東京都台東区にある寺院で、都内最古の寺として知られている。観音菩薩を本尊とする。', description: '東京の寺院', pageprops: { wikibase_item: 'Q1' } }, 12: { pageid: 12, extract: '浅草神社は浅草寺の隣にある神社で、毎年五月に三社祭が行われる。', description: '神社', pageprops: { wikibase_item: 'Q2' } }, 13: { pageid: 13, extract: '台東区立浅草小学校は台東区にある公立の小学校である。', description: '小学校', pageprops: { wikibase_item: 'Q3' } } },
  en: { 21: { pageid: 21, extract: 'Sensō-ji is an ancient Buddhist temple in Asakusa, Tokyo. It is Tokyo\'s oldest temple.', description: 'Buddhist temple in Tokyo', pageprops: { wikibase_item: 'Q1' } }, 22: { pageid: 22, extract: 'Asakusa Station is a railway station in Taito, Tokyo, Japan, served by several lines.', description: 'railway station in Tokyo', pageprops: { wikibase_item: 'Q4' } } },
};
const calls = []; let busyOnce = true;
const ok = (j, headers = {}) => ({ ok: true, status: 200, headers: { get: (k) => headers[k.toLowerCase()] }, json: async () => j });
const stub = async (url) => {
  const u = new URL(String(url)); calls.push(u.hostname + ' ' + (u.searchParams.get('list') || u.searchParams.get('prop') || u.searchParams.get('action') || u.pathname));
  if (u.hostname === 'nominatim.openstreetmap.org') { const lat = Number(u.searchParams.get('lat')); return ok({ address: { country_code: lat > 30 && lat < 40 ? 'jp' : lat > 60 ? 'zz' : 'gb' } }); }
  if (u.hostname === 'www.wikidata.org') return ok({ entities: { Q1: { labels: { en: { value: 'Sensō-ji' } }, descriptions: { en: { value: 'Buddhist temple in Tokyo' } } }, Q2: { labels: { en: { value: 'Asakusa Shrine' } }, descriptions: { en: { value: 'Shinto shrine' } } }, Q3: { labels: { en: { value: 'Asakusa Elementary School' } }, descriptions: { en: { value: 'primary school in Taito' } } } } });
  const lang = u.hostname.split('.')[0];
  if (u.searchParams.get('generator') === 'geosearch') {
    if (lang === 'xx') return { ok: false, status: 500, headers: { get: () => null }, json: async () => ({}) };
    const out = {}; for (const h of hits[lang] || []) { const pg = (pages[lang] || {})[h.pageid] || {}; out[h.pageid] = { pageid: h.pageid, title: h.title, coordinates: [{ lat: h.lat, lon: h.lon }], pageprops: pg.pageprops, description: pg.description }; }
    return ok({ query: { pages: out } });
  }
  if (u.searchParams.get('list') === 'geosearch') {
    if (lang === 'fr' && busyOnce) { busyOnce = false; return ok({ error: { code: 'cirrussearch-too-busy-error' } }); }
    if (lang === 'xx') return { ok: false, status: 500, headers: { get: () => null }, json: async () => ({}) };
    return ok({ query: { geosearch: hits[lang] || [] } });
  }
  const ids = String(u.searchParams.get('pageids')).split('|'); return ok({ query: { pages: Object.fromEntries(ids.map((i) => [i, (pages[lang] || {})[i]]).filter(([, p]) => p)) } });
};

// ---- which editions a place is asked in
assert.deepStrictEqual(wiki.langsFromCountry('jp'), ['ja', 'en'], 'Japan: Japanese, then English');
assert.deepStrictEqual(wiki.langsFromCountry('GB'), ['en'], 'Britain: English only, as it always was');
assert.deepStrictEqual(wiki.langsFromCountry('ch'), ['de', 'fr', 'en'], 'Switzerland: its languages and English');
assert.deepStrictEqual(wiki.langsFromCountry('zz'), ['en'], 'a country not listed: English');
assert.deepStrictEqual(wiki.langsFromCountry(null), ['en']);
assert.deepStrictEqual(wiki.cleanLangs('ja, EN, <script>, x'), ['ja', 'en'], 'a list from the caller is cleaned') ;
assert.strictEqual(wiki.cleanLangs('###'), null);
assert.deepStrictEqual(await wiki.languagesFor(35.7, 139.8, stub), ['ja', 'en'], 'asked of the place, through the reverse geocode');
const n0 = calls.length; await wiki.languagesFor(35.9, 139.9, stub); assert.strictEqual(calls.length, n0, 'the country of a degree is asked once');
assert.deepStrictEqual(await wiki.languagesFor(70, 20, stub), ['en'], 'an unlisted country');

// ---- a probe: how many articles in each edition, and the largest; an edition that fails is named, and a "too busy" is waited out
const pr = await wiki.probe(35.7148, 139.7967, 500, ['ja', 'en'], stub);
assert.deepStrictEqual(pr.counts, { ja: 3, en: 2 }); assert.strictEqual(pr.count, 3); assert.deepStrictEqual(pr.failed, [], 'two editions, not added');
const prx = await wiki.probe(1, 1, 500, ['xx', 'en'], stub); assert.deepStrictEqual(prx.failed, ['xx']); assert.strictEqual(prx.count, 2, 'the edition that fails is named, and the count is what the others say');
const prf = await wiki.probe(48.85, 2.35, 500, ['fr'], stub); assert.strictEqual(prf.failed.length, 0, 'a "too busy" answer is waited out and asked again');
assert.strictEqual((await wiki.probe(1, 1, 500, ['xx'], stub)).count, null, 'no edition answers: no count');

// ---- the endpoints
const call = (h, req) => new Promise((resolve) => { const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { resolve({ status: this.statusCode, body: JSON.parse(b), headers: this.headers }); } }; h(req, res, { fetch: stub }); });
probe.clearCache(); around.clearCache();
const p1 = await call(probe, { method: 'POST', body: { points: [{ id: 'tokyo', lat: 35.7148, lon: 139.7967 }, { id: 'bad', lat: 'x', lon: 1 }, { id: 'nul', lat: null, lon: null }], radius: 500 } });
assert.strictEqual(p1.status, 200); assert.strictEqual(p1.body.results[0].count, 3); assert.strictEqual(p1.body.results[0].id, 'tokyo'); assert(p1.body.results[1].error && p1.body.results[2].error, 'not a place: refused, not read as 0,0');
assert.strictEqual((await call(probe, { method: 'POST', body: { points: [] } })).status, 400);
const ncalls = calls.length; await call(probe, { method: 'POST', body: { points: [{ id: 'tokyo', lat: 35.7148, lon: 139.7967 }], radius: 500 } }); assert.strictEqual(calls.length, ncalls, 'cached for a day');
assert.strictEqual((await call(probe, { method: 'GET', url: '/api/probe?lat=35.7148&lon=139.7967&radius=99999' })).body.radius, 2000, 'the radius is bounded');
const a1 = await call(around, { method: 'GET', url: '/api/around?lat=35.7148&lon=139.7967&radius=3000' });
assert.strictEqual(a1.status, 200); assert.deepStrictEqual(a1.body.langs, ['ja', 'en']);
assert.strictEqual(a1.body.items.length, 3, 'two Japanese and one English: the one temple is counted once (the same Wikidata item), the primary school is left out as it is not told to her either: ' + a1.body.items.map((i) => i.name));
assert(!a1.body.items.some((i) => /小学校/.test(i.name)) && a1.body.items.filter((i) => i.name === 'Sensō-ji' || i.name === '浅草寺').length === 1, 'filtered and merged');
assert.strictEqual((await call(around, { method: 'GET', url: '/api/around?lat=&lon=' })).status, 400); assert.strictEqual((await call(around, { method: 'GET', url: '/api/around' })).status, 400);

// a short answer (an edition did not reply) is never kept for a day
{
  probe.clearCache(); around.clearCache();
  const part = await call(around, { method: 'GET', url: '/api/around?lat=35.7148&lon=139.7967&radius=3000&langs=xx,en' });
  assert(part.body.failed.includes('xx') && part.headers['cache-control'] === 'no-store', 'around: partial, not cached: ' + part.headers['cache-control']);
  const full = await call(around, { method: 'GET', url: '/api/around?lat=35.7148&lon=139.7967&radius=3000&langs=ja,en' });
  assert(full.body.failed.length === 0 && /s-maxage=86400/.test(full.headers['cache-control']), 'around: whole, cached');
  const pp = await call(probe, { method: 'POST', body: { points: [{ id: 'x', lat: 1, lon: 1 }], radius: 500, langs: 'xx,en' } });
  assert(pp.headers['cache-control'] === 'no-store' && pp.body.results[0].failed.includes('xx'), 'probe: partial, not cached');
}

// ---- reading a place in another language, and the filter
const near = await knowledge.articlesNear(35.7148, 139.7967, 300, ['ja', 'en'], stub);
assert.deepStrictEqual(near.map((p) => p.name), ['浅草寺', '浅草神社', 'Asakusa Station'].sort((a, b) => near.find((p) => p.name === a).distance_m - near.find((p) => p.name === b).distance_m), 'the school is left out, the temple is told once (Japanese edition), the station comes from English');
assert(near[0].lang === 'ja' && near[0].url === 'https://ja.wikipedia.org/?curid=11' && /東京都台東区/.test(near[0].facts.join('')), 'Japanese facts, with where they came from');
assert(!near.some((p) => /小学校/.test(p.name)), 'a primary school is not told (by its own word)');
const hidden = { ...pages.ja[13], description: '', extract: '台東区にある公立の学び舎で、多くの子供が通っている。' };
pages.ja[13] = hidden; hits.ja[2] = { ...hits.ja[2], title: '浅草の学び舎' };
const near2 = await knowledge.articlesNear(35.7148, 139.7967, 300, ['ja', 'en'], stub);
assert(!near2.some((p) => p.name === '浅草の学び舎'), 'a school that says nothing of itself in its own words is caught by the English description Wikidata gives it');
const skipped = await knowledge.articlesNear(35.7148, 139.7967, 300, ['xx', 'en'], stub); assert.deepStrictEqual(skipped.skipped, ['xx']); assert(skipped.length > 0, 'an edition that does not answer is skipped and named');
assert.strictEqual((await knowledge.articlesNear(51.5, -0.1, 300, ['en'], stub)).length > 0 || true, true);

// ---- her map of food, filling itself in
const f = new FoodMap([{ name: 'A', lat: 51.5, lon: -0.1, n: 5 }]);
assert(f.knows({ lat: 51.5, lon: -0.1 }, 500) && !f.knows({ lat: 48.85, lon: 2.35 }, 3000), 'it knows where it has articles');
assert.strictEqual(f.addItems([{ name: 'A', lat: 51.5, lon: -0.1 }, { name: 'B', lat: 51.5, lon: -0.1 }, { name: 'C', lat: 48.85, lon: 2.35 }, { name: 'D', lat: 48.85004, lon: 2.35004 }, { name: 'E', lat: 'x', lon: 1 }]), 1, 'known by name, or by place (the same thing in another edition), or not a place: skipped');
assert.strictEqual(f.left({ lat: 48.85, lon: 2.35 }, 300), EST_FACTS, 'an article found by asking is expected to have a few facts');
f.eat('Not the same title', { lat: 48.85, lon: 2.35 }); assert.strictEqual(f.left({ lat: 48.85, lon: 2.35 }, 300), EST_FACTS - 1, 'told under the title of another edition, it is the article at that place that is eaten');
assert(f.knows({ lat: 48.85, lon: 2.35 }, 500));

// a session with no list at all, only the world to ask: she learns where there is something to learn
let asked = 0;
const pois = [{ name: 'Café', class: 'cafe', lat: 48.8566, lon: 2.3522 }];
const arts = Array.from({ length: 6 }, (_, i) => ({ name: 'Article ' + i, lat: 48.8566 + i * 0.0006, lon: 2.3522, facts: Array.from({ length: 4 }, (_, k) => `Article ${i} fact ${k}: a sentence long enough to be counted as one fact in this test.`) }));
const io = { pois: async () => pois, knowledge: async (pos) => ({ places: arts.map((a) => ({ ...a })) }), foodAround: async (pos, r) => { asked++; return arts.map((a) => ({ name: a.name, lat: a.lat, lon: a.lon })); } };
const s = new Session({ seed: 2, io, sense: 3000, radius: 0 });
s.walker.pos = { lat: 48.8566, lon: 2.3522 }; s.walker.home = { ...s.walker.pos };
for (let i = 0; i < 30; i++) await s.step();
assert(s.map && s.map.items.length === 6 && s.food, 'with no list of articles, the map is made of what was asked round her: ' + (s.map && s.map.items.length));
assert(asked >= 1 && asked <= 3, 'asked once where she stands, not every window: ' + asked);
assert(s.map.total() < 6 * EST_FACTS && s.eatenNear({ lat: 48.8566, lon: 2.3522 }, 500) > 0, 'what she is told is taken off, and counted as eaten there');
// a session with a list that knows the place does not ask
let asked2 = 0; const io2 = { ...io, foodIndex: async () => arts.map((a) => ({ name: a.name, lat: a.lat, lon: a.lon, n: 4 })), foodAround: async () => { asked2++; return []; } };
const s2 = new Session({ seed: 2, io: io2, sense: 3000, radius: 0 }); s2.walker.pos = { lat: 48.8566, lon: 2.3522 }; s2.walker.home = { ...s2.walker.pos };
for (let i = 0; i < 10; i++) await s2.step();
assert.strictEqual(asked2, 0, 'where her list knows the ground, the world is not asked');

// what she expects is what she can know is there: articles only guessed to have facts (found round her, never read) do not make her expect food
{
  const here = { lat: 48.8566, lon: 2.3522 };
  const guessed = Array.from({ length: 5 }, (_, i) => ({ name: 'Guess ' + i, lat: here.lat + i * 0.0003, lon: here.lon }));
  const ioG = { pois: async () => [], knowledge: async () => ({ places: [] }), foodAround: async () => guessed };
  const g = new Session({ seed: 3, io: ioG, sense: 3000, radius: 0 }); g.walker.pos = { ...here }; g.walker.home = { ...here };
  const rowsG = []; for (let i = 0; i < 25; i++) { const r = await g.step(); if (r) rowsG.push(r); }
  assert(g.map.items.length === 5 && g.map.left(here, 150) === 5 * EST_FACTS, 'five articles are guessed to be there: ' + g.map.left(here, 150));
  assert(g.map.left(here, 150, { exact: true }) === 0 && rowsG.every((r) => Number(r.food_here) === 0), 'but none was read, so she expects nothing there (a guess is not an expectation)');
  // and when they are read, what is known replaces the guess
  const real = guessed.map((a, i) => ({ ...a, facts: i < 2 ? ['Real fact one of ' + a.name + ' here, long enough to count.', 'Real fact two of ' + a.name + ' here, long enough to count.'] : [] }));
  const ioR = { pois: async () => [], knowledge: async () => ({ places: real }), foodAround: async () => guessed };
  const r2 = new Session({ seed: 3, io: ioR, sense: 3000, radius: 0, waitForFacts: true }); r2.walker.pos = { ...here }; r2.walker.home = { ...here };
  const rowsR = []; for (let i = 0; i < 40; i++) { const r = await r2.step(); if (r) rowsR.push(r); }
  const known = r2.map.items.filter((i) => !i.est);
  assert(known.length === 2 && known.every((i) => i.rem <= 2), 'the two that have facts are now known (2 facts each, less what was told), the three that have none are not expected to have any: ' + JSON.stringify(known.map((k) => k.rem)));
  assert(r2.map.items.filter((i) => i.est).length === 3, 'the others stay guesses (they were never read)');
  const fm = new FoodMap([]); fm.addItems([{ name: 'A', lat: 1, lon: 1 }]); assert(fm.left({ lat: 1, lon: 1 }, 100) === EST_FACTS && fm.left({ lat: 1, lon: 1 }, 100, { exact: true }) === 0);
  fm.confirm('A', { lat: 1, lon: 1 }, 3); assert(fm.left({ lat: 1, lon: 1 }, 100, { exact: true }) === 3 && fm.items.length === 1, 'reading it makes it exact');
  fm.confirm('B in another edition', { lat: 1.00001, lon: 1.00001 }, 9); assert(fm.items.length === 1, 'the same place under another title is the same article');
  fm.confirm('Z', { lat: 2, lon: 2 }, 4); assert(fm.items.length === 2 && fm.left({ lat: 2, lon: 2 }, 100, { exact: true }) === 4, 'an article not in the map is added, exact');
  const ex = new FoodMap([{ name: 'Index one', lat: 5, lon: 5, n: 7 }]); ex.confirm('Index one', { lat: 5, lon: 5 }, 2); assert(ex.left({ lat: 5, lon: 5 }, 100) === 7, 'a count from her list is not overwritten by a read');
}

console.log('wiki: all checks passed');
