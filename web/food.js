// Where there is still something to learn. Her food is facts, and facts come from articles, a fact a window while she stands
// within 150 m of one. This map keeps, for every article, how many facts she has not been told yet, on a coarse grid, so she
// can tell how much there is to eat here and where the nearest good place is. Pure: the session feeds it and asks it.
import { distanceM } from './heat.js';

const CLAT = 0.005, CLON = 0.008;   // a grid cell is about 550 m
const cellOf = (lat, lon) => Math.floor(lat / CLAT) + ',' + Math.floor(lon / CLON);

export class FoodMap {
  // index: [{ name, lat, lon, n }] one per article, n = how many facts it has; told: Map name -> facts already told
  constructor(index, told = new Map()) {
    this.items = []; this.byName = new Map(); this.grid = new Map();
    for (const a of index || []) {
      if (!a || !Number.isFinite(a.lat) || !Number.isFinite(a.lon) || !(a.n > 0) || this.byName.has(a.name)) continue;
      const it = { name: a.name, lat: a.lat, lon: a.lon, rem: Math.max(0, a.n - (told.get(a.name) || 0)) };
      this.items.push(it); this.byName.set(it.name, it);
      const k = cellOf(it.lat, it.lon); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(it);
    }
  }

  // facts not yet told, from articles within r metres of pos
  left(pos, r) {
    const dLat = r / 111200, dLon = r / (111200 * Math.max(0.2, Math.cos((pos.lat * Math.PI) / 180)));
    let sum = 0;
    for (let i = Math.floor((pos.lat - dLat) / CLAT); i <= Math.floor((pos.lat + dLat) / CLAT); i++) {
      for (let j = Math.floor((pos.lon - dLon) / CLON); j <= Math.floor((pos.lon + dLon) / CLON); j++) {
        for (const a of this.grid.get(i + ',' + j) || []) if (a.rem > 0 && distanceM(pos.lat, pos.lon, a.lat, a.lon) <= r) sum += a.rem;
      }
    }
    return sum;
  }

  // one fact of this article has been told
  eat(name) { const a = this.byName.get(name); if (a && a.rem > 0) a.rem--; }
  total() { let s = 0; for (const a of this.items) s += a.rem; return s; }

  // The best place to go and eat: an article with food left, where there is plenty around it (within 500 m), counted for less the
  // further it is. within: how far she can tell (m); minDist: not the place she is already at; ok(item): extra limits, such as her tether.
  best(pos, { within = Infinity, minLeft = 2, minDist = 250, ok = null } = {}) {
    let top = null;
    for (const a of this.items) {
      if (a.rem <= 0) continue;
      const d = distanceM(pos.lat, pos.lon, a.lat, a.lon);
      if (d < minDist || d > within || (ok && !ok(a))) continue;
      const here = this.left(a, 500); if (here < minLeft) continue;
      const value = here / (1 + d / 3000);
      if (!top || value > top.value) top = { value, name: a.name, lat: a.lat, lon: a.lon, left: here, d };
    }
    return top;
  }
}
