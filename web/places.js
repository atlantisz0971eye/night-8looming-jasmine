// Where Jasmine may put Yasmine down, and what the map of facts says about each place. Pure.
// The gazetteer is a short list of named places (coordinates to the nearest few hundred metres): inner London, where the facts are; outer London and countryside, where
// there are few; and cities abroad. The list is where Jasmine may be told to put her; any other place in the world she may put her down in too (the geocoder finds it).
// For each place the code gives a number: how many facts are still to be told within 500 m, counted on her map of food where she has one, and otherwise estimated from the number of Wikipedia
// articles there (api/probe.js). That number, and not the kind of place, is what the agent is shown as "food": a suburb is not a desert unless the number says so, and she may still find articles there.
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

// 'rich', 'some', 'none' from the number of facts still to be told there, 'unknown' when there is no number
export function foodLabel(left) {
  if (left == null) return 'unknown';
  return left >= 30 ? 'rich' : left >= 3 ? 'some' : 'none';
}

// An article has about this many facts to tell (London: 4.3 over eleven places, from 2.2 to 7.3). It turns a count of articles (api/probe.js) into an estimate of facts.
export const FACTS_PER_ARTICLE = 4.3;

// the places for the agent to choose among, each with how far it is and how much there is still to learn there: [{ id, name, kind, lat, lon, km, facts_within_500m, articles_within_500m, basis, food }]
//   basis 'map': counted on her map of food (web/food.js: her list of articles, or articles found round her), less what she has been told;
//   basis 'estimate': the Wikipedia articles within 500 m (a probe, in the editions of the place's languages) times FACTS_PER_ARTICLE, less the facts she has been told within 500 m (eatenNear);
//   basis 'none': nothing is known.
// food: a FoodMap or null; here: { lat, lon } where she stands now; opts.probes: { [id]: { count, counts, langs } }; opts.eatenNear(place): facts she has been told near a place
export function candidates(food, here, extra = [], opts = {}) {
  const out = [], probes = opts.probes || {};
  for (const p of [...GAZETTEER, ...extra]) {
    const km = Math.round(distanceM(here.lat, here.lon, p.lat, p.lon) / 100) / 10, pr = probes[p.id] && Number.isFinite(probes[p.id].count) ? probes[p.id] : null;
    let left = null, basis = 'none';
    if (food && food.knows(p, 500)) { left = food.left(p, 500); basis = 'map'; }
    else if (pr) { left = Math.max(0, Math.round(pr.count * FACTS_PER_ARTICLE - (opts.eatenNear ? opts.eatenNear(p) : 0))); basis = 'estimate'; }
    out.push({ id: p.id, name: p.name, kind: p.kind, lat: p.lat, lon: p.lon, km, facts_within_500m: left, articles_within_500m: pr ? pr.count : null, editions: pr ? pr.counts : null, basis, food: foodLabel(left) });
  }
  return out;
}

// the nearest named place, for saying where she is
export function nearestName(here, extra = []) {
  let best = null;
  for (const p of [...GAZETTEER, ...extra]) { const d = distanceM(here.lat, here.lon, p.lat, p.lon); if (!best || d < best.d) best = { name: p.name, d }; }
  return best ? { name: best.name, km: Math.round(best.d / 100) / 10 } : null;
}

// "feed her": the nearest place with plenty, and among the poorer ones the one with most; never the place she is at. A place counts for no more than FEED_CAP facts (beyond that it is plenty),
// and for less the further it is, so that a city on the other side of the world is not chosen for a few hundred facts more.
export const FEED_CAP = 400;
export function pickFeed(cands) {
  let top = null;
  for (const c of cands) {
    if (c.km < 1 || !(c.facts_within_500m > 0) || c.food === 'unknown') continue;
    const v = Math.min(c.facts_within_500m, FEED_CAP) / (1 + c.km / 15);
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
