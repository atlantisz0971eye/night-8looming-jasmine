// The guide: where the voice is. Pure functions and one small class, no network and no DOM, so the page and the
// tests share them.
//
// She is not at your exact position, and she does not walk and does not lead. She sits at one of the hot spots
// around you, and talks from there; you may wander her way or not. The model picks which spot; the coordinates
// always come from here, so she can never be put somewhere that does not exist.
import { heatAt, distanceM, CLASS_WEIGHT } from './heat.js';

export const CANDIDATE_RADIUS_M = 600; // how far from the listener the spot she sits at may be
export const MIN_DISTANCE_M = 60; // closer than this is on top of you: she should be somewhere a little apart
export const FAR_M = 750; // when you have wandered this far from her, she settles somewhere nearer you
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

// Hot spots around the listener she could sit at: a place is worth more when there is a cluster of things around it,
// and much more when it is nearer. Not on top of you (MIN_DISTANCE_M). Spread out, best first, ids c1, c2, ...
// `visited` holds lower-case names to leave out: a hot spot with any of them in it is skipped, so a neighbouring
// shop cannot pose as somewhere new.
export function pickCandidates(listener, pois, { visited = new Set(), radius = CANDIDATE_RADIUS_M, k = 5, minScore = 1.5 } = {}) {
  const near = pois.filter((p) => CLASS_WEIGHT[p.class] && p.name && distanceM(listener.lat, listener.lon, p.lat, p.lon) <= radius + HEAT_RADIUS_M);
  const scored = [];
  for (const p of near) {
    const d = distanceM(listener.lat, listener.lon, p.lat, p.lon);
    if (d > radius || d < MIN_DISTANCE_M) continue;
    const { score, items } = heatAt(p, near, HEAT_RADIUS_M);
    if (score < minScore) continue;
    // near matters a lot: the voice should be close enough to feel like part of where you are
    scored.push({ p, d, score, items, value: score * Math.pow(1 - d / radius, 1.5) });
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

// Where the voice is. She is either at a hot spot (`place` set) or, before one has been chosen, beside the listener.
export class Narrator {
  constructor() {
    this.pos = null; // {lat, lon}
    this.place = null; // {id, key, keys, name} when she sits at a hot spot
  }

  // Beside the listener, a little ahead (or at the same spot when there is no heading).
  beside(listener, headingDeg = null, ahead = 30) {
    this.pos = headingDeg === null ? { lat: listener.lat, lon: listener.lon } : destination(listener, headingDeg, ahead);
    this.place = null;
  }

  // Sit at a hot spot, at once.
  moveTo(candidate) {
    this.pos = { lat: candidate.lat, lon: candidate.lon };
    this.place = { id: candidate.id, key: candidate.key, keys: candidate.keys || [], name: candidate.name };
  }

  isFar(listener, far = FAR_M) {
    return Boolean(this.pos) && distanceM(this.pos.lat, this.pos.lon, listener.lat, listener.lon) > far;
  }
}
