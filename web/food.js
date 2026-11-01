// Where there is still something to learn. Her food is facts, and facts come from articles, a fact a window while she stands
// within 150 m of one. This map keeps, for every article, how many facts she has not been told yet, on a coarse grid, so she
// can tell how much there is to eat here and where the nearest good place is. Pure: the session feeds it and asks it.
import { distanceM } from './heat.js';

export const EST_FACTS = 4;   // an article has about 4 facts to tell (London: 4.3 over 11 places, from 2.2 to 7.3); an estimate until she has read it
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

  // facts not yet told, from articles within r metres of pos. exact: only articles whose facts are known (her list, or read), not the ones only expected to have a few (found by asking what lies round her)
  left(pos, r, { exact = false } = {}) {
    const dLat = r / 111200, dLon = r / (111200 * Math.max(0.2, Math.cos((pos.lat * Math.PI) / 180)));
    let sum = 0;
    for (let i = Math.floor((pos.lat - dLat) / CLAT); i <= Math.floor((pos.lat + dLat) / CLAT); i++) {
      for (let j = Math.floor((pos.lon - dLon) / CLON); j <= Math.floor((pos.lon + dLon) / CLON); j++) {
        for (const a of this.grid.get(i + ',' + j) || []) if (a.rem > 0 && !(exact && a.est) && distanceM(pos.lat, pos.lon, a.lat, a.lon) <= r) sum += a.rem;
      }
    }
    return sum;
  }

  // Articles found by asking the world where there is something to learn (api/around.js), for the places her list does not cover: [{ name, lat, lon, n }] with n the facts to expect
  // (an estimate: EST_FACTS, since only reading an article says how many it has). Ones already known by name, or by place (within about 10 m: the same thing in another edition), are skipped. Returns how many were added.
  addItems(rows, told = new Map()) {
    let added = 0;
    for (const a of rows || []) {
      if (!a || !Number.isFinite(a.lat) || !Number.isFinite(a.lon) || this.byName.has(a.name)) continue;
      const k = cellOf(a.lat, a.lon); let dup = false;
      for (const b of this.grid.get(k) || []) if (Math.abs(b.lat - a.lat) < 1e-4 && Math.abs(b.lon - a.lon) < 1e-4) { dup = true; break; }
      if (dup) continue;
      const it = { name: a.name, lat: a.lat, lon: a.lon, rem: Math.max(0, (a.n > 0 ? a.n : EST_FACTS) - (told.get(a.name) || 0)), est: true };
      this.items.push(it); this.byName.set(it.name, it); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(it); added++;
    }
    return added;
  }
  // is there any article (eaten or not) within r metres: whether this map knows the place at all
  knows(pos, r) {
    const dLat = r / 111200, dLon = r / (111200 * Math.max(0.2, Math.cos((pos.lat * Math.PI) / 180)));
    for (let i = Math.floor((pos.lat - dLat) / CLAT); i <= Math.floor((pos.lat + dLat) / CLAT); i++) for (let j = Math.floor((pos.lon - dLon) / CLON); j <= Math.floor((pos.lon + dLon) / CLON); j++) for (const a of this.grid.get(i + ',' + j) || []) if (distanceM(pos.lat, pos.lon, a.lat, a.lon) <= r) return true;
    return false;
  }

  // An article has been read: how many facts it has is now known. An article that was only expected to have a few becomes exact (found by its name, or by its place when another edition's title was
  // the one in the map); one that is not in the map is added. An exact one from her list is left as it is.
  confirm(name, at, n, told = 0) {
    let a = this.byName.get(name);
    if (!a && at && Number.isFinite(at.lat) && Number.isFinite(at.lon)) for (const b of this.grid.get(cellOf(at.lat, at.lon)) || []) if (Math.abs(b.lat - at.lat) < 2e-4 && Math.abs(b.lon - at.lon) < 2e-4) { a = b; break; }
    if (a) { if (a.est) { a.rem = Math.max(0, n - told); a.est = false; } return a; }
    if (!at || !Number.isFinite(at.lat) || !Number.isFinite(at.lon)) return null;
    const it = { name, lat: at.lat, lon: at.lon, rem: Math.max(0, n - told) }, k = cellOf(it.lat, it.lon);
    this.items.push(it); this.byName.set(name, it); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(it);
    return it;
  }

  // one fact of this article has been told (by its name; or, when it is told under another name, the article of the map at its place: an edition's title is not another's)
  eat(name, at = null) {
    let a = this.byName.get(name);
    if (!a && at && Number.isFinite(at.lat) && Number.isFinite(at.lon)) for (const b of this.grid.get(cellOf(at.lat, at.lon)) || []) if (b.rem > 0 && Math.abs(b.lat - at.lat) < 2e-4 && Math.abs(b.lon - at.lon) < 2e-4) { a = b; break; }
    if (a && a.rem > 0) a.rem--;
  }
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
