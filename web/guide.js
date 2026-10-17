// The guide: where the narrator is, where she is heading, and what she could lead you to.
// Pure functions and one small class, no network and no DOM, so the page and the tests share them.
//
// The narrator is not at your exact position. She is somewhere in the same city, a little ahead, and she walks
// towards a place chosen from the hot spots around you. The model picks the place; the coordinates always come
// from here, so she can never be sent somewhere that does not exist.
import { heatAt, distanceM, CLASS_WEIGHT } from './heat.js';

export const CANDIDATE_RADIUS_M = 600; // how far from the listener she may lead
export const MIN_LEAD_M = 90; // nearer than this is where you already are: not somewhere to be led to
export const SPEED_MPS = 1.4; // her walking pace, a little faster than most people
export const ARRIVE_M = 20; // she has reached her place
export const MEET_M = 50; // the listener has reached her
const SEPARATION_M = 120; // two candidates this close are the same hot spot
const HEAT_RADIUS_M = 150;

const DIRECTIONS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

// Compass bearing in degrees (0 = north) from one point to another.
export function bearingDeg(from, to) {
  const dLon = rad(to.lon - from.lon);
  const y = Math.sin(dLon) * Math.cos(rad(to.lat));
  const x = Math.cos(rad(from.lat)) * Math.sin(rad(to.lat)) - Math.sin(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.cos(dLon);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

export function compass(bearing) {
  return DIRECTIONS[Math.round((((bearing % 360) + 360) % 360) / 45) % 8];
}

// The point `meters` away from `from` along `bearing`.
export function destination(from, bearing, meters) {
  const R = 6371000;
  const d = meters / R;
  const b = rad(bearing);
  const lat1 = rad(from.lat);
  const lon1 = rad(from.lon);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lon2 = lon1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: deg(lat2), lon: deg(lon2) };
}

export const where = (from, to) => ({
  distance_m: Math.round(distanceM(from.lat, from.lon, to.lat, to.lon)),
  direction: compass(bearingDeg(from, to)),
});

// Hot spots around the listener she could lead to: a place is worth more when there is a cluster of things around it,
// and a little more when it is nearer. Spread out, best first, ids c1, c2, ...
// `visited` holds the lower-case names of places the two of you have already been to: a hot spot with any of
// them in it counts as visited, so a neighbouring shop cannot pose as somewhere new.
export function pickCandidates(listener, pois, { visited = new Set(), radius = CANDIDATE_RADIUS_M, k = 5, minScore = 1.5 } = {}) {
  const near = pois.filter((p) => CLASS_WEIGHT[p.class] && p.name && distanceM(listener.lat, listener.lon, p.lat, p.lon) <= radius + HEAT_RADIUS_M);
  const scored = [];
  for (const p of near) {
    const d = distanceM(listener.lat, listener.lon, p.lat, p.lon);
    if (d > radius || d < MIN_LEAD_M) continue;
    const { score, items } = heatAt(p, near, HEAT_RADIUS_M);
    if (score < minScore) continue;
    scored.push({ p, d, score, items, value: score * (1 - 0.5 * (d / radius)) });
  }
  scored.sort((a, b) => b.value - a.value);
  const chosen = [];
  for (const s of scored) {
    if (chosen.length >= k) break;
    const top = s.items[0] || s.p;
    if (s.items.some((i) => visited.has(i.name.toLowerCase()))) continue;
    if (chosen.some((c) => distanceM(c.lat, c.lon, s.p.lat, s.p.lon) < SEPARATION_M)) continue;
    const names = [...new Set(s.items.map((i) => i.name))].slice(0, 3);
    const classes = [...new Set(s.items.map((i) => (i.subclass || i.class).replace(/_/g, ' ')))].slice(0, 3);
    chosen.push({
      id: `c${chosen.length + 1}`,
      key: top.name.toLowerCase(),
      keys: [...new Set(s.items.map((i) => i.name.toLowerCase()))],
      lat: s.p.lat,
      lon: s.p.lon,
      name: names.join(', '),
      classes,
      score: Math.round(s.score * 10) / 10,
      ...where(listener, s.p),
    });
  }
  return chosen;
}

// The narrator's own position and movement.
export class Narrator {
  constructor() {
    this.pos = null; // {lat, lon}
    this.target = null; // {id, key, name, lat, lon}
    this.state = 'unplaced'; // unplaced | with-you | walking | arrived
  }

  // Put her down beside the listener, a little ahead (or at the same spot when there is no heading).
  place(listener, headingDeg = null, ahead = 30) {
    this.pos = headingDeg === null ? { lat: listener.lat, lon: listener.lon } : destination(listener, headingDeg, ahead);
    this.target = null;
    this.state = 'with-you';
  }

  setTarget(candidate) {
    this.target = { id: candidate.id, key: candidate.key, keys: candidate.keys || [], name: candidate.name, lat: candidate.lat, lon: candidate.lon };
    this.state = 'walking';
  }

  // Come back towards the listener, stopping a little short of them.
  comeNear(listener, stopShort = 35) {
    if (!this.pos) return;
    const d = distanceM(this.pos.lat, this.pos.lon, listener.lat, listener.lon);
    if (d <= stopShort + 25) return;
    const b = bearingDeg(listener, this.pos);
    const spot = destination(listener, b, stopShort);
    this.target = { id: 'near', key: null, keys: [], name: 'beside you', lat: spot.lat, lon: spot.lon };
    this.state = 'walking';
  }

  // Move for `seconds`. Returns events: ['arrived'] when she reaches her place.
  step(seconds) {
    if (!this.pos || !this.target || this.state !== 'walking') return [];
    const d = distanceM(this.pos.lat, this.pos.lon, this.target.lat, this.target.lon);
    const move = SPEED_MPS * seconds;
    if (d <= Math.max(ARRIVE_M, move)) {
      this.pos = { lat: this.target.lat, lon: this.target.lon };
      this.state = 'arrived';
      return ['arrived'];
    }
    this.pos = destination(this.pos, bearingDeg(this.pos, this.target), move);
    return [];
  }

  // The listener has caught up with her at her place.
  met(listener) {
    return this.state === 'arrived' && distanceM(this.pos.lat, this.pos.lon, listener.lat, listener.lon) <= MEET_M;
  }
}
