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

// Where she goes during one sentence: the places it names, in order. Nothing named means she stays put.
export function waypointsFor(text, index, opts) {
  const mentions = findMentions(text, index, opts);
  if (opts.from) {
    // already standing at the first one: no move to make
    while (mentions.length && distanceM(opts.from.lat, opts.from.lon, mentions[0].lat, mentions[0].lon) < 8) mentions.shift();
  }
  return mentions.map(({ name, lat, lon }) => ({ name, lat, lon }));
}

// How long a sentence takes to say: the glide should last about that long.
export function speechSeconds(text) {
  return Math.max(3, String(text).split(/\s+/).filter(Boolean).length / 2.4);
}

// Position part-way along a path of points, `f` from 0 (start) to 1 (end), by distance covered.
export function along(path, f) {
  if (path.length === 1 || f <= 0) return { lat: path[0].lat, lon: path[0].lon };
  const legs = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const d = distanceM(path[i - 1].lat, path[i - 1].lon, path[i].lat, path[i].lon);
    legs.push(d);
    total += d;
  }
  if (total === 0 || f >= 1) return { lat: path[path.length - 1].lat, lon: path[path.length - 1].lon };
  let left = f * total;
  for (let i = 0; i < legs.length; i++) {
    if (left <= legs[i] || i === legs.length - 1) {
      const t = legs[i] === 0 ? 1 : Math.min(1, left / legs[i]);
      return { lat: path[i].lat + (path[i + 1].lat - path[i].lat) * t, lon: path[i].lon + (path[i + 1].lon - path[i].lon) * t };
    }
    left -= legs[i];
  }
  return { lat: path[path.length - 1].lat, lon: path[path.length - 1].lon };
}
