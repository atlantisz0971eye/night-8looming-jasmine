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
  console.log('knowledge: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
