// Places around a point, read straight from the same OpenStreetMap vector tiles the map draws.
// No Overpass, no key. A z14 tile is about 2.4 km wide; the ones touching the search circle are fetched,
// decoded once and cached for the session.
import { CLASS_WEIGHT, dedupePois } from './heat.js';

const TILEJSON = 'https://tiles.openfreemap.org/planet';
const VT_URL = 'https://cdn.jsdelivr.net/npm/@mapbox/vector-tile@2.0.4/+esm';
const PBF_URL = 'https://cdn.jsdelivr.net/npm/pbf@4.0.1/+esm';
const Z = 14;
const MAX_TILES = 24;

let setup = null; // { VectorTile, Pbf, template }
const tiles = new Map(); // "x/y" -> Promise<pois[]>

// In node (the background daemon) there are no CDN imports: it hands in the two libraries it installed itself.
export function configure({ VectorTile, Pbf }) {
  setup = (async () => ({ VectorTile, Pbf, template: (await fetch(TILEJSON).then((r) => r.json())).tiles[0] }))();
}

function init() {
  setup =
    setup ||
    (async () => {
      const [vt, pbf, tj] = await Promise.all([import(VT_URL), import(PBF_URL), fetch(TILEJSON).then((r) => r.json())]);
      return { VectorTile: vt.VectorTile || vt.default.VectorTile, Pbf: pbf.default || pbf, template: tj.tiles[0] };
    })();
  return setup;
}

const n = 2 ** Z;
export function tileOf(lon, lat) {
  const x = Math.floor(((lon + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return [x, y];
}
const tileWest = (x) => (x / n) * 360 - 180;
const tileNorth = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;

// Tiles that the circle of `radius` metres around the point reaches into.
function tilesFor(lon, lat, radius) {
  const [x, y] = tileOf(lon, lat);
  const mPerLon = 111320 * Math.cos((lat * Math.PI) / 180);
  const mPerLat = 110540;
  const out = [[x, y]];
  const west = (lon - tileWest(x)) * mPerLon;
  const east = (tileWest(x + 1) - lon) * mPerLon;
  const north = (tileNorth(y) - lat) * mPerLat;
  const south = (lat - tileNorth(y + 1)) * mPerLat;
  const dx = west < radius ? -1 : east < radius ? 1 : 0;
  const dy = north < radius ? -1 : south < radius ? 1 : 0;
  if (dx) out.push([x + dx, y]);
  if (dy) out.push([x, y + dy]);
  if (dx && dy) out.push([x + dx, y + dy]);
  return out;
}

function loadTile(x, y) {
  const key = `${x}/${y}`;
  if (!tiles.has(key)) {
    // only the tiles around you are worth keeping: drop the oldest beyond a few dozen
    while (tiles.size >= MAX_TILES) tiles.delete(tiles.keys().next().value);
    tiles.set(
      key,
      (async () => {
        const { VectorTile, Pbf, template } = await init();
        const res = await fetch(template.replace('{z}', Z).replace('{x}', x).replace('{y}', y));
        if (!res.ok) throw new Error(`tile ${key}: ${res.status}`);
        const layer = new VectorTile(new Pbf(new Uint8Array(await res.arrayBuffer()))).layers.poi;
        const pois = [];
        if (layer) {
          for (let i = 0; i < layer.length; i++) {
            const f = layer.feature(i);
            const p = f.properties;
            if (!p.name || !CLASS_WEIGHT[p.class]) continue;
            const [lon, lat] = f.toGeoJSON(x, y, Z).geometry.coordinates;
            pois.push({ name: p.name, class: p.class, subclass: p.subclass, rank: p.rank, lon, lat });
          }
        }
        return pois;
      })().catch((e) => {
        tiles.delete(key); // try again next time
        throw e;
      })
    );
  }
  return tiles.get(key);
}

// Named places worth talking about near a point (de-duplicated). Rejects if no tile could be read.
export async function poisAround(lon, lat, radius = 200) {
  const lists = await Promise.all(tilesFor(lon, lat, radius).map(([x, y]) => loadTile(x, y)));
  return dedupePois(lists.flat());
}
