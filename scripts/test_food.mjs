// Offline test of web/food.js and of her sense of where food is (web/session.js). Run: node scripts/test_food.mjs
import assert from 'assert';
import { FoodMap } from '../web/food.js';
import { Session, START } from '../web/session.js';
import { distanceM } from '../web/heat.js';
import fs from 'node:fs';
import { foodRows } from './build_food_index.mjs';

const M_LAT = 1 / 111200, M_LON = 1 / (111200 * Math.cos((START.lat * Math.PI) / 180));
const at = (north, east) => ({ lat: START.lat + north * M_LAT, lon: START.lon + east * M_LON });

// ---- the map
const idx = [
  { name: 'near-poor', ...at(800, 0), n: 2 },
  ...Array.from({ length: 6 }, (_, i) => ({ name: 'rich-' + i, ...at(i * 50, 2500 + i * 30), n: 6 })),
  { name: 'empty', ...at(0, -1000), n: 0 }, { name: 'bad', lat: NaN, lon: 0, n: 3 }, { name: 'rich-0', ...at(0, 0), n: 9 },   // empty, not on the map, a repeated name
];
const m = new FoodMap(idx);
assert.strictEqual(m.items.length, 7, 'only articles with facts, a place and a unique name: ' + m.items.length);
assert.strictEqual(m.total(), 2 + 36, 'all the facts are left to begin with');
assert.strictEqual(m.left(START, 150), 0, 'nothing within 150 m of the start');
assert.strictEqual(m.left(at(800, 0), 150), 2, 'two facts at the poor place');
assert(m.left(at(0, 2600), 500) === 36 && m.left(at(0, 2600), 50) === 0, 'a radius counts only what is inside it');
m.eat('rich-0'); m.eat('rich-0');
assert.strictEqual(m.total(), 36, 'told facts are no longer food'); for (let i = 0; i < 10; i++) m.eat('near-poor');
assert.strictEqual(m.byName.get('near-poor').rem, 0, 'an article cannot go below nothing'); m.eat('nobody');
const b = new FoodMap(idx).best(START, {});
assert(b && b.name.startsWith('rich-') && b.d > 2000, 'the rich place is chosen over the poor one that is nearer: ' + JSON.stringify(b));
assert(new FoodMap(idx).best(START, { within: 1500 }).name === 'near-poor', 'she only goes as far as she can tell');
assert.strictEqual(new FoodMap(idx).best(START, { within: 500 }), null, 'nothing within sense: no target');
assert(new FoodMap(idx).best(START, { ok: (a) => !a.name.startsWith('rich') }).name === 'near-poor', 'limits (her tether) are respected');
assert.strictEqual(new FoodMap(idx).best(at(800, 0), { within: 1500, minDist: 250 }), null, 'not the place she is already at');
const told = new FoodMap(idx, new Map([['near-poor', 2], ['rich-1', 6]]));
assert.strictEqual(told.byName.get('near-poor').rem, 0, 'facts told before a save are taken off when it is built again'); assert.strictEqual(told.total(), 30 + 0 + 0 + 0 === 30 ? 30 : -1, 'and rich-1 is gone: ' + told.total());

// ---- in a session
const articles = idx.filter((a) => a.n > 0 && Number.isFinite(a.lat));
const mkIo = (withIndex = true) => ({
  pois: async () => [],
  knowledge: async (pos) => ({ places: articles.filter((a) => distanceM(pos.lat, pos.lon, a.lat, a.lon) <= 300).map((a) => ({ name: a.name, lat: a.lat, lon: a.lon, facts: Array.from({ length: a.n }, (_, k) => `${a.name} fact number ${k}: some sentence long enough to be counted as a fact`) })) }),
  ...(withIndex ? { foodIndex: async () => idx } : {}),
});
async function walk(s, n) { const rows = []; for (let i = 0; i < n; i++) { const r = await s.step(); if (r) rows.push(r); } return rows; }
const starve = (s) => { s.mind.energy = 0.02; };

{
  const s = new Session({ seed: 3, io: mkIo(), sense: 3000, urgency: 1, waitForFacts: true, knowledgeMinMs: 0 });
  starve(s); const rows = [], scouts = [];
  for (let i = 0; i < 400; i++) { const r = await s.step(); if (r) rows.push(r); if (s.lastScout && !scouts.includes(s.lastScout)) scouts.push(s.lastScout); }
  assert(s.food && scouts.some((x) => x.food === true), 'starving, she scouted by her sense of food: ' + JSON.stringify(scouts));
  assert(rows.some((r) => r.mode === 'travelling'), 'she travelled to it');
  assert(s.walker.speed > s.pace * 1.5 && s.walker.speed <= s.pace * 2.5001, 'starving, she hurries (more with frustration, to two and a half times): ' + s.walker.speed / s.pace);
  const fed = rows.filter((r) => r.expect === 1);
  assert(fed.length > 0 && fed.every((r) => r.food_here > 0), 'she expects food only where there is some within reach');
  assert(rows.at(-1).known > 0 && rows.some((r) => r.food_here > 0 && r.gain > 0), 'she got there and was fed: ' + rows.at(-1).known + ' facts');
  // what she felt: the old appraisal is recorded next to the new one, and arriving starving at food she did not expect is ecstasy
  assert(rows.every((r) => Number.isFinite(r.P_old) && Number.isFinite(r.mood_P_old) && Number.isFinite(r.buff) && r.P >= -1 && r.P <= 1), 'both feelings are recorded and in range');
  assert(rows.some((r) => r.buff > 0.3) && s.marks.some((m) => m.type === 'ecstasy'), 'food she did not expect, starving, gave a buff and a mark');
  assert(rows.some((r) => r.P > 0.7 && r.expect === 0 && r.gain > 0), 'that was a very high pleasure');
  assert(rows.filter((r) => r.hunger > 0.9 && r.gain === 0 && r.expect === 0).every((r) => r.P < 0), 'starving with nothing to eat and none expected is unhappy');
  assert(Math.min(...rows.map((r) => distanceM(r.lat, r.lon, at(100, 2600).lat, at(100, 2600).lon))) < 400, 'she went to the rich place, not the poor one');
  const j = JSON.parse(JSON.stringify(s.toJSON()));
  assert.strictEqual(j.walker.speed, s.pace, 'what is saved is her pace, not how fast she was hurrying');
  const r2 = Session.fromJSON(j, mkIo(), { sense: 3000, urgency: 1, waitForFacts: true, knowledgeMinMs: 0 }); await r2.initFood();
  assert.strictEqual(r2.food.total(), s.food.total(), 'the map is the same after a save and load: ' + r2.food.total() + ' vs ' + s.food.total());
}
{
  // without the sense (the first overnight run) she looks by the heat map alone, and walks at her own pace
  const s = new Session({ seed: 3, io: mkIo(), sense: 0, urgency: 0, waitForFacts: true, knowledgeMinMs: 0 });
  starve(s); const rows = await walk(s, 120);
  assert(s.food === null && !(s.lastScout && s.lastScout.food), 'no food map, no food target');
  assert(rows.every((r) => r.food_here === 0 && r.expect === 0) && s.walker.speed === s.pace, 'nothing changed');
  const s2 = new Session({ seed: 3, io: mkIo(false), sense: 3000, urgency: 0, waitForFacts: true, knowledgeMinMs: 0 }); await walk(s2, 5);
  assert.strictEqual(s2.food, null, 'an io that cannot list the articles gives no map');
}
{
  // an article she has eaten dry does not hide a fresh one beside it
  const s = new Session({ seed: 3, io: mkIo() });
  s.articles.set('dry', { name: 'dry', ...at(10, 0), facts: ['a', 'b'], idx: 2 }); s.articles.set('fresh', { name: 'fresh', ...at(60, 0), facts: ['a', 'b'], idx: 0 });
  assert.strictEqual(s.nearestArticle(START).name, 'dry', 'the nearest is the dry one');
  assert.strictEqual(s.nearestArticle(START, 150, true).name, 'fresh', 'the nearest with something left is the fresh one');
  assert.strictEqual(s.nearestArticle(at(1000, 0), 150, true), null, 'nothing within reach');
}
// the index the page's own mind reads: one row per article that has facts, and the map made from it is the same as the one the background mind makes
{
  const arts = [{ name: 'A', lat: 51.50004, lon: -0.12004, facts: ['x', 'y'] }, { name: 'B', lat: 51.5, lon: -0.1, facts: [] }, { name: 'C', lat: NaN, lon: 0, facts: ['z'] }, null];
  assert.deepStrictEqual(foodRows(arts), [['A', 51.5, -0.12, 2]], 'only articles with facts and a place, rounded to 4 places');
  const file = new URL('../web/data/food_index.json', import.meta.url);
  if (fs.existsSync(file)) {
    const rows = JSON.parse(fs.readFileSync(file, 'utf8')), fm = new FoodMap(rows.map(([name, lat, lon, n]) => ({ name, lat, lon, n })));
    assert(rows.length > 1000 && rows.every((r) => r.length === 4 && r[3] > 0), 'the shipped index has thousands of rows of four');
    assert(fm.left({ lat: 51.5, lon: -0.12 }, 1500) > 10, 'and there is food in the middle of London');
  }
}
console.log('food: all checks passed');
