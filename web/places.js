// Where Jasmine may put Yasmine down, and what the map of facts says about each place. Pure.
// The gazetteer is a short list of named places (coordinates to the nearest few hundred metres): inner London, where the facts are; outer London and countryside, where
// there are few; and a few cities abroad, where her map of facts says nothing (so that she cannot tell where there is food, and has what she is told as she walks).
// For each place the code reads her map of food (web/food.js) and gives a number: how many facts are still to be told within 500 m. That number, and not the kind of place,
// is what the agent is shown as "food": a suburb is not a desert unless the map says so, and she may still find articles there.
import { distanceM } from './heat.js';

export const KINDS = { core: 'inner London', suburb: 'outer London', wild: 'countryside', city: 'a city abroad' };
export const GAZETTEER = [
  { id: 'soho', name: 'Soho', kind: 'core', lat: 51.5136, lon: -0.1337 },
  { id: 'bloomsbury', name: 'Bloomsbury', kind: 'core', lat: 51.5223, lon: -0.1263 },
  { id: 'westminster', name: 'Westminster', kind: 'core', lat: 51.4995, lon: -0.1248 },
  { id: 'south_bank', name: 'South Bank', kind: 'core', lat: 51.5055, lon: -0.1160 },
  { id: 'city_of_london', name: 'City of London', kind: 'core', lat: 51.5155, lon: -0.0922 },
  { id: 'camden', name: 'Camden Town', kind: 'core', lat: 51.5390, lon: -0.1426 },
  { id: 'shoreditch', name: 'Shoreditch', kind: 'core', lat: 51.5265, lon: -0.0780 },
  { id: 'greenwich', name: 'Greenwich', kind: 'core', lat: 51.4826, lon: -0.0077 },
  { id: 'hampstead', name: 'Hampstead', kind: 'core', lat: 51.5560, lon: -0.1780 },
  { id: 'kew', name: 'Kew', kind: 'core', lat: 51.4787, lon: -0.2956 },
  { id: 'brixton', name: 'Brixton', kind: 'core', lat: 51.4613, lon: -0.1156 },
  { id: 'uxbridge', name: 'Uxbridge', kind: 'suburb', lat: 51.5460, lon: -0.4810 },
  { id: 'harrow', name: 'Harrow', kind: 'suburb', lat: 51.5806, lon: -0.3420 },
  { id: 'barnet', name: 'Barnet', kind: 'suburb', lat: 51.6528, lon: -0.2000 },
  { id: 'enfield', name: 'Enfield', kind: 'suburb', lat: 51.6520, lon: -0.0810 },
  { id: 'romford', name: 'Romford', kind: 'suburb', lat: 51.5750, lon: 0.1800 },
  { id: 'bexleyheath', name: 'Bexleyheath', kind: 'suburb', lat: 51.4585, lon: 0.1485 },
  { id: 'bromley', name: 'Bromley', kind: 'suburb', lat: 51.4060, lon: 0.0140 },
  { id: 'croydon', name: 'Croydon', kind: 'suburb', lat: 51.3762, lon: -0.0982 },
  { id: 'sutton', name: 'Sutton', kind: 'suburb', lat: 51.3618, lon: -0.1945 },
  { id: 'hounslow', name: 'Hounslow', kind: 'suburb', lat: 51.4668, lon: -0.3615 },
  { id: 'dartmoor', name: 'Dartmoor', kind: 'wild', lat: 50.5700, lon: -3.9200 },
  { id: 'rannoch_moor', name: 'Rannoch Moor', kind: 'wild', lat: 56.6800, lon: -4.6800 },
  { id: 'paris', name: 'Paris', kind: 'city', lat: 48.8566, lon: 2.3522 },
  { id: 'edinburgh', name: 'Edinburgh', kind: 'city', lat: 55.9533, lon: -3.1883 },
  { id: 'berlin', name: 'Berlin', kind: 'city', lat: 52.5200, lon: 13.4050 },
  { id: 'rome', name: 'Rome', kind: 'city', lat: 41.9028, lon: 12.4964 },
  { id: 'istanbul', name: 'Istanbul', kind: 'city', lat: 41.0082, lon: 28.9784 },
  { id: 'cairo', name: 'Cairo', kind: 'city', lat: 30.0444, lon: 31.2357 },
  { id: 'new_york', name: 'New York', kind: 'city', lat: 40.7128, lon: -74.0060 },
  { id: 'tokyo', name: 'Tokyo', kind: 'city', lat: 35.7148, lon: 139.7967 },
  { id: 'kyoto', name: 'Kyoto', kind: 'city', lat: 35.0116, lon: 135.7681 },
];

// 'rich', 'some', 'none' from the map of facts, 'unknown' when she has no map (a city abroad is outside the crawled area, whatever the number)
export function foodLabel(left, kind) {
  if (left == null || kind === 'city') return 'unknown';
  return left >= 30 ? 'rich' : left >= 3 ? 'some' : 'none';
}

// the places for the agent to choose among, each with how far it is and what the map of facts says: [{ id, name, kind, lat, lon, km, facts_within_500m, food }]
// food: a FoodMap (web/food.js) or null; here: { lat, lon } where she stands now
export function candidates(food, here, extra = []) {
  const out = [];
  for (const p of [...GAZETTEER, ...extra]) {
    const left = food ? food.left(p, 500) : null, km = Math.round(distanceM(here.lat, here.lon, p.lat, p.lon) / 100) / 10;
    out.push({ id: p.id, name: p.name, kind: p.kind, lat: p.lat, lon: p.lon, km, facts_within_500m: left, food: foodLabel(left, p.kind) });
  }
  return out;
}

// the nearest named place, for saying where she is
export function nearestName(here, extra = []) {
  let best = null;
  for (const p of [...GAZETTEER, ...extra]) { const d = distanceM(here.lat, here.lon, p.lat, p.lon); if (!best || d < best.d) best = { name: p.name, d }; }
  return best ? { name: best.name, km: Math.round(best.d / 100) / 10 } : null;
}

// "feed her": the place with the most to eat, the nearer the better (a place counts for less the further it is); never the place she is at
export function pickFeed(cands) {
  let top = null;
  for (const c of cands) {
    if (c.km < 1 || !(c.facts_within_500m > 0) || c.food === 'unknown') continue;
    const v = c.facts_within_500m / (1 + c.km / 15);
    if (!top || v > top.v) top = { v, c };
  }
  return top ? top.c : null;
}

// "let her go hungry a while": a place the map says has nothing to eat (countryside before outer London before a city), the nearer the better; else the one with least
export function pickStarve(cands) {
  const rank = { wild: 0, suburb: 1, core: 2, city: 3 };
  const pool = cands.filter((c) => c.km >= 1 && c.food === 'none');
  if (pool.length) return pool.slice().sort((a, b) => rank[a.kind] - rank[b.kind] || a.km - b.km)[0];
  const known = cands.filter((c) => c.km >= 1 && c.facts_within_500m != null);
  return known.length ? known.slice().sort((a, b) => a.facts_within_500m - b.facts_within_500m || a.km - b.km)[0] : null;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// a place named by id or by name (case and punctuation aside)
export function findCandidate(cands, ref) {
  const r = norm(ref); if (!r) return null;
  return cands.find((c) => norm(c.id) === r || norm(c.name) === r) || null;
}
