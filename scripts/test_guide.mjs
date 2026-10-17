// Checks for web/guide.js. Run: node scripts/test_guide.mjs
import assert from 'node:assert';
import { bearingDeg, compass, destination, where, pickCandidates, Narrator, FAR_M } from '../web/guide.js';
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
// not on top of you: the cluster you are standing in is not offered, the others still are
const standing = pickCandidates(at(300), pois);
assert(!standing.some((x) => x.name.includes('Old Museum')), 'the cluster under your feet is not offered');
assert(standing.some((x) => x.name.includes('Corner')), 'but the others still are');
// near beats far: the same cluster 150 m away outranks a copy of it 500 m away
const twin = (m, tag) => [
  { name: `${tag} Cinema`, class: 'cinema', ...at(m, 270) },
  { name: `${tag} Gallery`, class: 'art_gallery', ...destination(at(m, 270), 0, 20) },
  { name: `${tag} Pub`, class: 'beer', ...destination(at(m, 270), 180, 20) },
];
const ranked = pickCandidates(here, [...twin(500, 'Far'), ...twin(150, 'Near')]);
assert(ranked[0].name.includes('Near') && ranked[1].name.includes('Far'), 'the nearer twin comes first');
const c2 = pickCandidates(here, pois, { visited: new Set(c[0].keys) });
assert.strictEqual(c2.length, 1, 'a visited place is left out');
assert(c2[0].name.includes('Corner'));
assert.strictEqual(pickCandidates(here, []).length, 0);

// the voice sits at a hot spot at once, and she does not walk
const n = new Narrator();
n.beside(here);
assert.strictEqual(n.place, null, 'before one is chosen she is beside you');
assert.strictEqual(distanceM(n.pos.lat, n.pos.lon, here.lat, here.lon) < 1, true);
n.beside(here, 90, 30);
assert(Math.abs(distanceM(n.pos.lat, n.pos.lon, here.lat, here.lon) - 30) < 1, 'a little ahead along your heading');
n.moveTo(c[0]);
assert.strictEqual(n.place.name, c[0].name);
assert.strictEqual(n.pos.lat, c[0].lat, 'she is there at once');
assert.deepStrictEqual(n.place.keys, c[0].keys);
assert.strictEqual(typeof n.step, 'undefined', 'no walking any more');
assert.strictEqual(n.isFar(here), false, 'the museum cluster is 300 m away: not far');
assert.strictEqual(n.isFar(destination(here, 180, FAR_M + 50)), true, 'you have wandered off: far');
assert.strictEqual(new Narrator().isFar(here), false, 'no position, nothing to be far from');
console.log('guide: all checks passed');
