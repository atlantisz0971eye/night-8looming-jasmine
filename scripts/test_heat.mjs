// Checks for web/heat.js. Run: node scripts/test_heat.mjs
import assert from 'node:assert';
import { heatAt, levelFor, dedupePois, HeatTracker, DEFAULT_THRESHOLDS as th } from '../web/heat.js';

const at = { lat: 51.5, lon: -0.25 };
const near = (m) => ({ lat: at.lat + m / 110540, lon: at.lon }); // m metres north

// de-duplication: same name and class within 60 m is one place; far apart or another class is not
const d = dedupePois([
  { name: 'Station', class: 'railway', ...near(0) }, { name: 'Station', class: 'railway', ...near(30) },
  { name: 'Station', class: 'railway', ...near(300) }, { name: 'Station', class: 'cafe', ...near(10) },
]);
assert.strictEqual(d.length, 3);

// distance falloff and weights
assert.strictEqual(heatAt(at, [{ name: 'x', class: 'museum', ...near(200) }]).score, 0, 'nothing beyond 150 m');
const close = heatAt(at, [{ name: 'x', class: 'museum', ...near(0) }]).score;
const mid = heatAt(at, [{ name: 'x', class: 'museum', ...near(75) }]).score;
assert(close > mid && mid > 0 && Math.abs(close - 6) < 0.01 && Math.abs(mid - 3) < 0.05);
assert(heatAt(at, [{ name: 'a', class: 'information', ...near(0) }]).score > heatAt(at, [{ name: 'b', class: 'shop', ...near(0) }]).score * 10);
assert.strictEqual(heatAt(at, [{ name: 'g', class: 'gate', ...near(0) }]).score, 0, 'unlisted classes count for nothing');
assert.strictEqual(heatAt(at, [{ class: 'museum', ...near(0) }]).score, 0, 'unnamed places count for nothing');

// hysteresis: it takes more to go up than to stay
assert.strictEqual(levelFor('cold', th.hot - 0.1, th), 'warm');
assert.strictEqual(levelFor('warm', th.hot, th), 'hot');
assert.strictEqual(levelFor('hot', th.hot - 0.1, th), 'hot', 'stays hot just under the threshold');
assert.strictEqual(levelFor('hot', th.hot * 0.6 - 0.1, th), 'warm', 'drops to warm well under it');
assert.strictEqual(levelFor('warm', th.warm - 0.1, th), 'warm', 'stays warm just under');
assert.strictEqual(levelFor('warm', th.warm * 0.6 - 0.1, th), 'cold');
assert.strictEqual(levelFor('hot', 0, th), 'cold');

// tracker: smoothing, and a jump is taken at face value
const museum = [{ name: 'M', class: 'museum', ...near(0) }, { name: 'I', class: 'information', ...near(10) }];
const tr = new HeatTracker(th);
assert.strictEqual(tr.update(at, [], {}).level, 'cold');
const first = tr.update(at, museum, {});
assert(first.score < first.raw, 'smoothed, so it climbs rather than leaps');
const jumped = new HeatTracker(th).update(at, museum, { jumped: true });
assert.strictEqual(jumped.score, jumped.raw);
assert.strictEqual(jumped.level, 'hot');
console.log('heat: all checks passed');
