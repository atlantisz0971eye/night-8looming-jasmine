// Checks for web/guide.js. Run: node scripts/test_guide.mjs
import assert from 'node:assert';
import { bearingDeg, compass, destination, where, pickCandidates, Narrator, SPEED_MPS, ARRIVE_M } from '../web/guide.js';
import { distanceM } from '../web/heat.js';

const here = { lat: 51.5, lon: -0.25 };

// bearings and compass words
assert.strictEqual(compass(0), 'north');
assert.strictEqual(compass(92), 'east');
assert.strictEqual(compass(225), 'south-west');
assert.strictEqual(compass(359), 'north');
const north = destination(here, 0, 500);
assert(Math.abs(distanceM(here.lat, here.lon, north.lat, north.lon) - 500) < 1, 'destination is the right distance away');
assert(Math.abs(bearingDeg(here, north)) < 0.5 || Math.abs(bearingDeg(here, north) - 360) < 0.5, 'and the right way');
const east = destination(here, 90, 300);
assert.deepStrictEqual(where(here, east), { distance_m: 300, direction: 'east' });

// candidates: clusters, spread out, best first, visited and out-of-range ones left out
const at = (m, bearing = 0) => destination(here, bearing, m);
const pois = [
  // a strong cluster 300 m north: a museum, a history board and a pub within a few metres
  { name: 'Old Museum', class: 'museum', ...at(300) },
  { name: 'History Board', class: 'information', ...destination(at(300), 90, 20) },
  { name: 'The Crown', class: 'beer', ...destination(at(300), 180, 15) },
  // a weaker cluster 200 m east
  { name: 'Corner Cafe', class: 'cafe', ...at(200, 90) },
  { name: 'Corner Pub', class: 'pub', ...destination(at(200, 90), 0, 25) },
  { name: 'Corner Books', class: 'bookstore', ...destination(at(200, 90), 180, 25) },
  // one shop alone to the south: too cold to lead anyone to
  { name: 'Lone Shop', class: 'shop', ...at(150, 180) },
  // a cluster too far away
  { name: 'Far Cinema', class: 'cinema', ...at(1500, 270) },
  { name: 'Far Gallery', class: 'art_gallery', ...destination(at(1500, 270), 0, 20) },
];
const c = pickCandidates(here, pois);
assert.strictEqual(c.length, 2, 'two hot spots in range, the lone shop and the far cluster do not count');
assert.strictEqual(c[0].id, 'c1');
assert(c[0].name.includes('Old Museum') && c[0].direction === 'north', 'the strong cluster comes first');
assert(c[1].name.includes('Corner') && c[1].direction === 'east');
assert(c[0].score > c[1].score);
assert(c.every((x) => x.distance_m > 0 && x.lat && x.lon && x.classes.length));
// a hot spot you are standing in is not somewhere to be led to
const standing = pickCandidates(at(300), pois);
assert(!standing.some((x) => x.name.includes('Old Museum')), 'the cluster under your feet is not offered');
assert(standing.some((x) => x.name.includes('Corner')), 'but the others still are');
const c2 = pickCandidates(here, pois, { visited: new Set(c[0].keys) });
assert.strictEqual(c2.length, 1, 'a visited place is left out');
assert(c2[0].name.includes('Corner'));
assert.strictEqual(pickCandidates(here, []).length, 0);

// the narrator walks to her place and arrives
const n = new Narrator();
n.place(here);
assert.strictEqual(n.state, 'with-you');
n.setTarget(c[0]);
assert.strictEqual(n.state, 'walking');
let seconds = 0;
let arrived = false;
while (!arrived && seconds < 1000) {
  arrived = n.step(1).includes('arrived');
  seconds++;
}
assert(arrived, 'she gets there');
const expected = (c[0].distance_m - ARRIVE_M) / SPEED_MPS;
assert(Math.abs(seconds - expected) < 15, `it takes about ${Math.round(expected)} s, took ${seconds}`);
assert.strictEqual(n.state, 'arrived');
assert.strictEqual(n.met(here), false, 'the listener is far away');
assert.strictEqual(n.met(destination(n.pos, 45, 30)), true, 'but within 50 m counts as meeting');
assert.deepStrictEqual(n.step(5), [], 'she waits once she has arrived');

// coming back near the listener
const far = { lat: here.lat, lon: here.lon };
n.comeNear(far);
assert.strictEqual(n.state, 'walking');
assert(distanceM(n.target.lat, n.target.lon, far.lat, far.lon) < 40, 'she stops a little short of you');
const m = new Narrator();
m.place(here);
m.comeNear(here);
assert.strictEqual(m.state, 'with-you', 'already beside you: nothing to do');
console.log('guide: all checks passed');
