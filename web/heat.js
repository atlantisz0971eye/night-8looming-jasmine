// Heat: how much around you is worth talking about. Pure functions, no network, no DOM, so the page and
// the calibration script use the same numbers.
//
// A place adds heat by what it is (a history board or a museum is worth far more than a hairdresser) and by how
// near it is (full at your feet, nothing at 150 m). Heat is smoothed over time and the level changes with
// hysteresis, so GPS jitter on a boundary cannot make the voice flip between registers.

// Weight per OpenMapTiles POI class. Anything not listed is not talked about (gates, bins, clinics, schools...).
export const CLASS_WEIGHT = {
  // landmarks
  information: 6, museum: 6, castle: 6, monument: 6, art_gallery: 5, theatre: 5, cinema: 5,
  railway: 4, place_of_worship: 4, library: 3, cemetery: 3, zoo: 5, attraction: 5, stadium: 4,
  town_hall: 2, garden: 2, lodging: 1.5,
  // food and drink
  beer: 2, pub: 2, bar: 2, restaurant: 1, cafe: 1, fast_food: 0.8, bakery: 1, ice_cream: 1,
  // shops: almost nothing, a row of them still adds up
  shop: 0.3, grocery: 0.3, clothing_store: 0.3, butcher: 0.4, alcohol_shop: 0.4, bicycle: 0.4,
  music: 0.8, bookstore: 1, florist: 0.5, record: 1,
};

export const LANDMARK_CLASSES = new Set([
  'information', 'museum', 'castle', 'monument', 'art_gallery', 'theatre', 'cinema', 'railway',
  'place_of_worship', 'library', 'cemetery', 'zoo', 'attraction', 'stadium', 'town_hall', 'garden', 'lodging',
]);

export const RADIUS_M = 150;

// Chosen on the Acton to White City route after de-duplicating: about 72% cold, 17% warm, 11% hot. Tune by walking or flying.
export const DEFAULT_THRESHOLDS = { warm: 2, hot: 5 };

export function distanceM(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// The tiles repeat things: a station has several entrances and platforms, and neighbouring tiles overlap at
// their edges. Same name and class within 60 m counts as one place.
export function dedupePois(pois) {
  const kept = [];
  const byKey = new Map();
  for (const p of pois) {
    const key = `${p.name}|${p.class}`;
    const group = byKey.get(key) || [];
    if (group.some((q) => distanceM(p.lat, p.lon, q.lat, q.lon) < 60)) continue;
    group.push(p);
    byKey.set(key, group);
    kept.push(p);
  }
  return kept;
}

// pois: [{ name, class, lon, lat, ... }]. Returns the heat at a point and what contributes to it, strongest first.
export function heatAt(pos, pois, radius = RADIUS_M) {
  const items = [];
  let score = 0;
  for (const p of pois) {
    const w = CLASS_WEIGHT[p.class];
    if (!w || !p.name) continue;
    const d = distanceM(pos.lat, pos.lon, p.lat, p.lon);
    if (d > radius) continue;
    const contribution = w * (1 - d / radius);
    score += contribution;
    items.push({ ...p, distance_m: Math.round(d), weight: w, contribution });
  }
  items.sort((a, b) => b.contribution - a.contribution);
  return { score, items };
}

// Level with hysteresis: it takes more to go up than to stay.
export function levelFor(prevLevel, smoothed, th = DEFAULT_THRESHOLDS) {
  const warmOut = th.warm * 0.6;
  const hotOut = th.hot * 0.6;
  if (prevLevel === 'hot') return smoothed >= hotOut ? 'hot' : smoothed >= th.warm ? 'warm' : 'cold';
  if (prevLevel === 'warm') return smoothed >= th.hot ? 'hot' : smoothed >= warmOut ? 'warm' : 'cold';
  return smoothed >= th.hot ? 'hot' : smoothed >= th.warm ? 'warm' : 'cold';
}

// Keeps the running state between position updates.
export class HeatTracker {
  constructor(th = DEFAULT_THRESHOLDS) {
    this.th = th;
    this.level = 'cold';
    this.smoothed = 0;
    this.items = [];
    this.raw = 0;
    this.primed = false;
  }

  setThresholds(th) {
    this.th = th;
  }

  // Call on every new position with the places around it. Jumps (flying, first fix) are taken at face value.
  update(pos, pois, { jumped = false } = {}) {
    const { score, items } = heatAt(pos, pois);
    this.raw = score;
    this.items = items;
    this.smoothed = !this.primed || jumped ? score : this.smoothed * 0.6 + score * 0.4;
    this.primed = true;
    const prev = this.level;
    this.level = levelFor(prev, this.smoothed, this.th);
    return { level: this.level, changed: this.level !== prev, score: this.smoothed, raw: score, items };
  }
}
