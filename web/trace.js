// Her trajectory, read backwards from what she says. Pure functions, no network and no DOM.
//
// She drifts around the neighbourhood as she talks and names the places she passes. Each name is matched to a real
// place on the map, so the marker follows the words: if the listener stands still she still moves, and where the
// map shows her always agrees with what she has just said.
import { distanceM } from './heat.js';

// Lower case, no accents, no apostrophes, words separated by single spaces: "St Mary's Church" -> "st marys church".
export function norm(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Names too generic to mean one place: if she says "the pub" she does not mean every pub on the map.
const GENERIC = new Set([
  'pub', 'bar', 'cafe', 'coffee', 'shop', 'store', 'market', 'station', 'church', 'park', 'garden', 'gardens', 'school',
  'cinema', 'theatre', 'library', 'museum', 'gallery', 'hotel', 'restaurant', 'bakery', 'kitchen', 'grill', 'pizza',
  'house', 'hall', 'centre', 'center', 'club', 'london', 'acton', 'white city',
]);

// "the rocket" and "rocket" are the same place.
const key = (name) => norm(name).replace(/^the /, '');

// pois: [{ name, lat, lon, ... }]. Returns Map(key -> [pois]) for the names that can be told apart.
export function indexPlaces(pois) {
  const index = new Map();
  for (const p of pois) {
    if (!p.name) continue;
    const k = key(p.name);
    if (k.length < 4 || GENERIC.has(k)) continue;
    if (!index.has(k)) index.set(k, []);
    index.get(k).push(p);
  }
  return index;
}

// The places named in one sentence, in the order they are named. `from` is where she is now: when several places
// share a name (a chain), the one nearest to her is meant. Places farther than `radius` from `around` (the
// listener) are ignored, so she cannot wander off the map.
export function findMentions(text, index, { from, around, radius = 700 }) {
  const padded = ` ${key(text)} `;
  const found = [];
  for (const [k, places] of index) {
    const at = padded.indexOf(` ${k} `);
    if (at < 0) continue;
    const here = places.filter((p) => !around || distanceM(around.lat, around.lon, p.lat, p.lon) <= radius);
    if (!here.length) continue;
    const ref = from || around;
    const pick = ref ? here.reduce((best, p) => (distanceM(ref.lat, ref.lon, p.lat, p.lon) < distanceM(ref.lat, ref.lon, best.lat, best.lon) ? p : best)) : here[0];
    found.push({ at, name: pick.name, lat: pick.lat, lon: pick.lon });
  }
  found.sort((a, b) => a.at - b.at);
  // the same place twice in a row is one stop
  return found.filter((f, i) => i === 0 || f.name !== found[i - 1].name);
}

// The farthest apart two places she names one after another may be. She drifts through the neighbourhood: a name
// much farther on than this is not followed, so she never makes a long leap, whatever the sentence says.
export const MAX_HOP_M = 220;

// Where she goes during one sentence: the places it names, in order, each within a hop of the one before (the first
// within a hop of where she is, `from`). Nothing named, or nothing near enough, means she stays put.
export function waypointsFor(text, index, opts) {
  const mentions = findMentions(text, index, opts);
  const maxHop = opts.maxHop ?? MAX_HOP_M;
  const out = [];
  let prev = opts.from || null;
  for (const m of mentions) {
    if (prev) {
      const d = distanceM(prev.lat, prev.lon, m.lat, m.lon);
      if (d < 8) continue; // already standing there
      if (d > maxHop) continue; // too far to drift to
    }
    out.push({ name: m.name, lat: m.lat, lon: m.lon });
    prev = m;
  }
  return out;
}
