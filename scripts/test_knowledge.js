#!/usr/bin/env node
// Offline test of api/knowledge.js with a stubbed fetch. Run: node scripts/test_knowledge.js
const assert = require('assert');
const knowledge = require('../api/knowledge');

const calls = [];
global.fetch = async (u) => {
  const url = String(u); calls.push(url);
  if (url.includes('list=geosearch')) return { ok: true, status: 200, json: async () => ({ query: { geosearch: [{ pageid: 1, title: 'The Rocket', dist: 30, lat: 51.5102, lon: -0.2447 }, { pageid: 2, title: 'Acton Town Hall', dist: 120 }, { pageid: 3, title: 'Empty Page', dist: 200 }] } }) };
  return { ok: true, status: 200, json: async () => ({ query: { pages: {
    1: { extract: 'The Rocket is a public house on Acton High Street. It was built in 1890 for a local brewery. Its upstairs room later became a music venue. Short.', description: 'pub in London' },
    2: { extract: 'Acton Town Hall is a municipal building. It opened in 1910 and is Grade II listed.' },
    3: { extract: '' },
  } } }) };
};
function call(q) {
  return new Promise((resolve) => {
    const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { resolve({ status: this.statusCode, body: JSON.parse(b), headers: this.headers }); } };
    knowledge({ method: 'GET', url: '/api/knowledge?' + q, headers: {} }, res);
  });
}

(async () => {
  const s = knowledge.sentences('First sentence is long enough to count. Short. The second one is also a proper sentence! And a third? yes it is a question that is long enough.');
  assert.strictEqual(s.length, 3, 'whole sentences, scraps dropped: ' + JSON.stringify(s));
  assert.strictEqual(knowledge.sentences('').length, 0);
  assert(knowledge.sentences('A sentence that is quite long indeed. '.repeat(40)).length <= 12, 'at most a dozen');

  assert(knowledge.offLimits('Mulberry Academy Shoreditch', 'Academy in London') && knowledge.offLimits("Central Foundation Girls' School", '') && knowledge.offLimits('Royal Free Hospital', '') && knowledge.offLimits('Acton Health Centre', 'GP surgery'), 'schools, nurseries and clinics are off limits');
  assert(!knowledge.offLimits('Ragged School Museum', 'Museum in London') && !knowledge.offLimits('The Rocket', 'pub in London') && !knowledge.offLimits('Acton Town Hall', ''), 'a museum of schools, a pub and a town hall are fine');
  const r = await call('lat=51.5101&lon=-0.2449&radius=300');
  assert.strictEqual(r.status, 200);
  const rocket = r.body.places.find((p) => p.name === 'The Rocket');
  assert.strictEqual(rocket.facts[0], 'The Rocket: pub in London.', 'the short description comes first');
  assert(rocket.facts.length === 4 && rocket.facts.slice(1).every((f) => f.length >= 30), 'sentences of the extract: ' + JSON.stringify(rocket.facts));
  assert.strictEqual(r.body.places.find((p) => p.name === 'Empty Page').facts.length, 0);
  assert(r.body.credit.includes('CC BY-SA')); assert(rocket.lat === 51.5102 && rocket.lon === -0.2447, 'each article has a position');
  assert(calls.every((u) => !/51\.5101|0\.2449/.test(u)) && calls.some((u) => /51\.51%7C-0\.245/.test(u) || /51\.51\|-0\.245/.test(decodeURIComponent(u))), 'the position is rounded to about 100 m');
  assert(/s-maxage/.test(r.headers['cache-control']));
  const n = calls.length; await call('lat=51.5101&lon=-0.2449&radius=300'); assert.strictEqual(calls.length, n, 'the second ask is served from the cache');
  assert.strictEqual((await call('lat=abc&lon=1')).status, 400);
  global.fetch = async () => ({ ok: false, status: 503 });
  knowledge.clearCache(); assert.strictEqual((await call('lat=51.6&lon=-0.3')).status, 502, 'a failing source is a clear error');
  // ---- the crawl: a grid, deduplicated, batches of 20, polite, patient with 429
  const pts = knowledge.gridPoints(51.5, -0.2, 7000, 2500);
  assert(pts.length > 15 && pts.length < 40 && pts.every((p) => Math.abs(p.lat - 51.5) < 0.08), 'a grid covers the circle: ' + pts.length);
  const sleeps = []; let geoCalls = 0, extCalls = 0, refuse = 2;
  const batchSizes = [];
  global.fetch = async (u) => {
    const url = decodeURIComponent(String(u));
    if (url.includes('list=geosearch')) { geoCalls++; if (refuse-- > 0) return { ok: false, status: 429, headers: { get: (k) => (k === 'retry-after' ? '7' : null) } }; const n = geoCalls; return { ok: true, status: 200, json: async () => ({ query: { geosearch: [{ pageid: 1, title: 'The Rocket', lat: 51.5, lon: -0.2 }, { pageid: 100 + n, title: 'Place ' + n, lat: 51.5 + n * 0.001, lon: -0.2 }, { pageid: 9, title: 'Mulberry Academy', lat: 51.5, lon: -0.2 }] } }) }; }
    extCalls++; const ids = url.match(/pageids=([^&]+)/)[1].split('|'); batchSizes.push(ids.length);
    return { ok: true, status: 200, json: async () => ({ query: { pages: Object.fromEntries(ids.map((id) => [id, { extract: `Article ${id} is a long enough sentence to be counted as a fact. And a second sentence that is also long enough to count.`, description: id === '9' ? 'Academy in London' : 'place' }])) } }) };
  };
  const progress = [];
  const list = await knowledge.crawlArea({ lat: 51.5, lon: -0.2, radius: 5000, step: 2500, delayMs: 0, sleep: async (ms) => { sleeps.push(ms); }, onProgress: (p) => progress.push(p) });
  assert(geoCalls === knowledge.gridPoints(51.5, -0.2, 5000, 2500).length + 2 && list.some((a) => a.name === 'The Rocket') && list.filter((a) => a.name === 'The Rocket').length === 1, 'an article found from several points is kept once');
  assert(!list.some((a) => a.name === 'Mulberry Academy'), 'schools are left out of the crawl too');
  assert(sleeps.includes(7000) && progress.some((p) => p.waiting === 7), 'a 429 waits as long as Retry-After says, then goes on');
  assert(batchSizes.every((n) => n <= 20) && list.every((a) => a.facts.length >= 2 && Number.isFinite(a.lat)), 'extracts in batches of at most 20');
  const near = knowledge.placesFromList(list, 51.5, -0.2, 300);
  assert(near.length >= 1 && near[0].name === 'The Rocket' && near[0].distance_m <= 300 && near.every((p) => p.source === 'wikipedia'), 'places are read back from the saved list by distance');
  assert(knowledge.placesFromList(list, 52.5, -0.2, 300).length === 0);
  // sentences and the filter across scripts
{
  const K = require('../api/knowledge');
  const ja = K.sentences('東京は日本の首都である。人口は約1400万人で、世界最大級の都市圏を形成している。短い。');
  assert.deepStrictEqual(ja, ['東京は日本の首都である。', '人口は約1400万人で、世界最大級の都市圏を形成している。'], 'Japanese: split at 。, a short one (under 12 letters) is dropped');
  const ru = K.sentences('Москва расположена на реке Москве в центре Восточно-Европейской равнины. Это крупнейший город страны с населением более двенадцати миллионов человек.');
  assert.strictEqual(ru.length, 2, 'Russian: split at a full stop before a capital letter of its own script');
  const en = K.sentences('A Grade II listed Victorian public house on Acton High Street. It was built in 1890 and is still a pub today. Short one.');
  assert.strictEqual(en.length, 2, 'English as before');
  assert(K.sentences('الإسكندرية مدينة ساحلية في مصر على البحر المتوسط. وهي ثاني أكبر مدينة في البلاد بعد القاهرة؟ نعم').length >= 1);
  const off = (t, d, e) => K.offLimits(t, d, e);
  assert(off('Acton Primary School', '') && off('St Mary\'s Hospital', '') && !off('Natural History Museum', 'museum') && !off('The Rocket', 'pub'), 'English as before');
  assert(off('東京都立第一高等学校', '学校') && off('聖路加国際病院', '病院') && off('北京协和医院', '医院') && off('서울대학교병원', '병원'), 'Chinese, Japanese and Korean schools and hospitals are kept out');
  assert(off('Hôpital Lariboisière', '') && off('École normale', '') && off('Школа № 57', '') && off('Krankenhaus Charité', '') && off('Escuela Oficial', '') && off('مستشفى القصر العيني', ''), 'French, Russian, German, Spanish, Arabic');
  assert(!off('Musée du Louvre', 'musée de peinture et école') && !off('国立西洋美術館', '美術館') && !off('Pushkin Museum', 'музей'), 'a museum is a museum in any language');
  assert(off('Sensō-ji', '', 'primary school in Tokyo') && !off('Sensō-ji', '', 'Buddhist temple in Tokyo'), 'what the title does not say, the English description Wikidata gives may');
  assert(!off('Tokyo Skytree', 'tower') && !off('Эрмитаж', 'музей'), 'nothing else is lost');
}
console.log('knowledge: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
