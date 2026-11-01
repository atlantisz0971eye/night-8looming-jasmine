// What her senses would report on a walk, worked out from the map around her. This is a SIMULATION, labelled as such in
// every memory row (provenance "simulated"): there is no camera or microphone here. It lets the whole chain
// (baselines, appraisal, mood, needs, memory, garden) be run and looked at before any hardware exists, and the constants
// below are hypotheses, like the ones in affect.js. Pure functions: no network, no DOM.
import { CLASS_WEIGHT, LANDMARK_CLASSES, heatAt, distanceM } from './heat.js';
import { pickCandidates, bearingDeg, destination } from './guide.js';

const FOOD = new Set(['beer', 'pub', 'bar', 'restaurant', 'cafe', 'fast_food', 'bakery', 'ice_cream']);
const SHOPS = new Set(['shop', 'grocery', 'clothing_store', 'butcher', 'alcohol_shop', 'bicycle', 'music', 'bookstore', 'florist', 'record']);
const NATURE = new Set(['garden', 'cemetery', 'zoo']);
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Real time. Her senses and her records use the real moment, in UTC (Greenwich), never the sped-up clock of the page.
// utcClock: the hour and minute of a real moment in UTC. solarHour: the hour of the day by the sun where she stands (mean solar time: UTC plus
// four minutes a degree of longitude), so that the light she is shown is the light of her real place at that real moment; in London it is UTC to the minute.
export function utcClock(ms, seconds = false) {
  const d = new Date(ms); if (!Number.isFinite(d.getTime())) return '--:--';
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + (seconds ? ':' + p(d.getUTCSeconds()) : '');
}
export function solarHour(ms, lon = 0) {
  const d = new Date(ms); if (!Number.isFinite(d.getTime())) return 12;
  const utc = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
  return (((utc + (Number.isFinite(lon) ? lon : 0) / 15) % 24) + 24) % 24;
}

export function lightPhaseAt(hour) {
  return hour < 5 ? 'night' : hour < 7 ? 'dawn' : hour < 17 ? 'day' : hour < 18.5 ? 'golden' : hour < 20 ? 'dusk' : 'night';
}
const LIGHT = { night: 0.12, dawn: 0.3, day: 0.62, golden: 0.5, dusk: 0.32 };

// the base brightness of the day at an hour, interpolated so the light changes smoothly instead of in steps
const LIGHT_POINTS = [[0, 0.12], [5, 0.12], [6.5, 0.3], [8, 0.62], [16, 0.62], [17.5, 0.5], [19, 0.32], [20.5, 0.12], [24, 0.12]];
export function lightLevel(hour) {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 1; i < LIGHT_POINTS.length; i++) {
    const [h1, v1] = LIGHT_POINTS[i];
    if (h <= h1) { const [h0, v0] = LIGHT_POINTS[i - 1]; return v0 + ((v1 - v0) * (h - h0)) / (h1 - h0); }
  }
  return 0.12;
}

// a smooth stand-in for traffic, since the tiles used here have no road class: it varies slowly across the map
export function trafficProxy(lat, lon) {
  return clamp(0.5 + 0.25 * Math.sin(lat * 4100 + 1) + 0.25 * Math.sin(lon * 3300 + 2));
}

// What is around a point: counts of kinds of place, the heat, and how familiar it is (visited: lower-case names).
export function placeContext(pos, pois, visited = new Set()) {
  let food = 0, shops = 0, landmarks = 0, nature = 0, known = 0, total = 0;
  for (const p of pois) {
    if (!CLASS_WEIGHT[p.class] || !p.name) continue;
    const d = distanceM(pos.lat, pos.lon, p.lat, p.lon);
    if (d <= 60) {
      if (FOOD.has(p.class)) food++;
      else if (SHOPS.has(p.class)) shops++;
      if (LANDMARK_CLASSES.has(p.class)) landmarks++;
    }
    if (NATURE.has(p.class) && d <= 120) nature = Math.max(nature, 1 - d / 120);
    if (d <= 120) { total++; if (visited.has(p.name.toLowerCase())) known++; }
  }
  const { score, items } = heatAt(pos, pois);
  const familiar = total ? known / total : 0;
  return {
    food, shops, landmarks, nature, heat: score, name: items[0] ? items[0].name : '', class: items[0] ? items[0].class : '',
    familiar, novelty: total ? 1 - familiar : 0.2, traffic: trafficProxy(pos.lat, pos.lon),
  };
}

// ctx from placeContext; env: { light: 'night'|..., raining: bool, speed: m/s }; random: rng()
export function synthFeatures(ctx, env, random = Math.random) {
  const n = (s) => (random() - 0.5) * 2 * s;
  const rain = env.raining ? 1 : 0;
  const night = env.light === 'night';
  const fs = ctx.food + ctx.shops;
  const crowd = fs + ctx.landmarks;
  const lum = clamp((env.lum ?? LIGHT[env.light] ?? 0.4) + 0.05 * ctx.nature - 0.08 * rain + n(0.03));
  const centroid = 600 + 500 * ctx.food + 1200 * ctx.traffic;
  const onset = 0.4 + 0.5 * ctx.food + 0.25 * ctx.shops;
  return {
    luminance_mean: lum,
    luminance_contrast: clamp(0.25 + 0.05 * fs + (night ? 0.15 : 0) + n(0.02), 0, 0.75),
    saturation_mean: clamp(0.2 + 0.05 * ctx.food + 0.03 * ctx.shops + 0.08 * ctx.nature + n(0.02)),
    hue_dominant: ctx.nature > 0.3 ? 110 : ctx.food > 0 ? 20 : night ? 40 : 210,
    hue_variety: clamp(0.2 + 0.07 * crowd + n(0.02)),
    edge_density: clamp(0.15 + 0.05 * crowd + 0.03 * ctx.heat - 0.15 * ctx.nature + n(0.02)),
    frame_change: clamp(0.1 + 0.06 * (env.speed ?? 1.4) + 0.02 * fs + n(0.02)),
    loudness_rel: clamp(0.18 + 0.08 * ctx.food + 0.04 * ctx.shops + 0.25 * ctx.traffic + 0.1 * rain + n(0.04)),
    centroid_hz: Math.round(centroid),
    centroid_norm: clamp(centroid / 4000),
    flatness: clamp(0.25 + 0.35 * ctx.traffic + 0.2 * rain + 0.04 * ctx.food + n(0.03)),
    onset_rate: Math.round(onset * 100) / 100,
    onset_norm: clamp(onset / 4),
  };
}

// She walks between real places: the best hot spot near her that she has not been to, at walking pace.
export class Walker {
  // radius: how far from `start` (her home ground) she may drift, in metres; 0 means no limit
  constructor(start, random = Math.random, speed = 1.4, { radius = 0 } = {}) {
    this.pos = { lat: start.lat, lon: start.lon }; this.home = { lat: start.lat, lon: start.lon }; this.radius = radius;
    this.speed = speed; this.random = random; this.target = null; this.visited = new Set(); this.heading = 0; this.arrivedAt = null;
  }

  // dt seconds; pois around her. Returns { pos, arrived: name|null }
  step(dt, pois) {
    let arrived = null;
    if (!this.target) {
      const cands = pickCandidates(this.pos, pois, { visited: this.visited, radius: 450, k: 5 }).filter((c) => !this.radius || distanceM(c.lat, c.lon, this.home.lat, this.home.lon) <= this.radius);
      this.target = cands[0] ? { lat: cands[0].lat, lon: cands[0].lon, name: cands[0].name, keys: cands[0].keys } : null;
      if (!this.target) {
        // nothing worth walking to nearby: drift on a little, bearing changes slowly; near the edge of her ground she turns back
        const out = this.radius > 0 && distanceM(this.pos.lat, this.pos.lon, this.home.lat, this.home.lon) > this.radius * 0.85;
        this.heading = out ? (bearingDeg(this.pos, this.home) + (this.random() - 0.5) * 50 + 360) % 360 : (this.heading + (this.random() - 0.5) * 60 + 360) % 360;
        this.target = { ...destination(this.pos, this.heading, 120), name: '', keys: [] };
      }
    }
    const left = distanceM(this.pos.lat, this.pos.lon, this.target.lat, this.target.lon);
    const move = this.speed * dt;
    if (left <= Math.max(move, 12)) {
      this.pos = { lat: this.target.lat, lon: this.target.lon };
      for (const k of this.target.keys || []) this.visited.add(k);
      arrived = this.target.name || null; this.target = null;
    } else {
      this.heading = bearingDeg(this.pos, this.target);
      this.pos = destination(this.pos, this.heading, move);
    }
    return { pos: { ...this.pos }, arrived };
  }
}
