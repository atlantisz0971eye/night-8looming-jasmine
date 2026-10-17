// Checks for web/trace.js. Run: node scripts/test_trace.mjs
import assert from 'node:assert';
import { norm, indexPlaces, findMentions, waypointsFor, MAX_HOP_M } from '../web/trace.js';
import { destination } from '../web/guide.js';
import { distanceM } from '../web/heat.js';

const here = { lat: 51.5, lon: -0.25 };
const at = (m, b) => destination(here, b, m);
const pois = [
  { name: 'The Rocket', ...at(120, 270) },
  { name: "St Mary's Church", ...at(300, 0) },
  { name: 'Hopper Coffee', ...at(80, 90) },
  { name: 'Londis', ...at(60, 180) },
  { name: 'Londis', ...at(900, 180) }, // a second one of the chain, far away
  { name: 'Pub', ...at(50, 45) }, // too generic
  { name: 'Far Gallery', ...at(2000, 0) }, // beyond the radius
  { name: 'Helios', ...at(200, 135) },
];
const idx = indexPlaces(pois);

assert.strictEqual(norm("St Mary's  Church!"), 'st marys church');
assert.strictEqual(norm('Café Crème'), 'cafe creme');
assert(idx.has('rocket') && !idx.has('the rocket'), '"The" is dropped from the key');
assert(!idx.has('pub'), 'generic names are not indexed');

const opts = { from: here, around: here };
const names = (t, o = opts) => findMentions(t, idx, o).map((m) => m.name);
assert.deepStrictEqual(names('I am passing the Rocket now.'), ['The Rocket'], 'with or without "the"');
assert.deepStrictEqual(names("The back of St Mary's Church, then Hopper Coffee."), ["St Mary's Church", 'Hopper Coffee'], 'in the order they are named');
assert.deepStrictEqual(names('First Hopper Coffee, then the rocket, then Helios.'), ['Hopper Coffee', 'The Rocket', 'Helios']);
assert.deepStrictEqual(names('Nothing named in this sentence at all.'), []);
assert.deepStrictEqual(names('a pub, any pub'), [], 'a generic word is not a place');
assert.deepStrictEqual(names('Far Gallery is miles off.'), [], 'beyond the radius is ignored');
assert.deepStrictEqual(names('The rocketship has landed.'), [], 'whole words only');
assert.deepStrictEqual(names('Hopper Coffee, Hopper Coffee again.'), ['Hopper Coffee'], 'twice in a row is one stop');

// a chain: the one nearest to her is meant
const l = findMentions('Londis again.', idx, { from: at(100, 180), around: here, radius: 1500 })[0];
assert(distanceM(l.lat, l.lon, at(60, 180).lat, at(60, 180).lon) < 1, 'the near Londis, not the far one');
const l2 = findMentions('Londis again.', idx, { from: at(850, 180), around: here, radius: 1500 })[0];
assert(distanceM(l2.lat, l2.lon, at(900, 180).lat, at(900, 180).lon) < 1, 'the far one when she is by it');

// waypoints: nothing to do when she already stands at the first place
const w1 = waypointsFor('Now the Rocket, then Hopper Coffee.', idx, { from: at(120, 270), around: here });
assert.deepStrictEqual(w1.map((w) => w.name), ['Hopper Coffee'], 'already at the Rocket');
assert.deepStrictEqual(waypointsFor('Silence.', idx, opts), []);

// a name too far from the last one is not followed: no long leaps whatever the sentence says
const idx2 = indexPlaces([
  { name: 'Near One', ...at(100, 90) },
  { name: 'Near Two', ...destination(at(100, 90), 90, 120) },
  { name: 'Faraway Place', ...at(650, 270) },
]);
const wide = { from: here, around: here, radius: 900 };
assert.deepStrictEqual(waypointsFor('Near One, then Faraway Place, then Near Two.', idx2, wide).map((w) => w.name), ['Near One', 'Near Two'], 'the far name is skipped and the path carries on');
assert.deepStrictEqual(waypointsFor('Faraway Place first.', idx2, wide), [], 'too far from where she is');
assert.deepStrictEqual(waypointsFor('Faraway Place first.', idx2, { ...wide, from: at(600, 270) }).map((w) => w.name), ['Faraway Place'], 'but fine when she is near it');
assert.strictEqual(MAX_HOP_M, 220);
console.log('trace: all checks passed');
