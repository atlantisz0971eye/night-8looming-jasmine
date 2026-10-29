// Yasmine's affect and memory engine (spec v0.1 to v0.3). Pure functions and small classes: no network, no DOM, so the
// page, the tests and later the server (or a Jetson) run the same numbers.
//
// The chain, one step per 10-second window:
//   features -> baseline deviation (z) -> fast path (arousal) + slow path (appraisal) -> PAD mood -> needs -> memory row
// Every number that is a hypothesis, not a measurement, lives in PARAMS and is meant to be calibrated against the
// researcher's own ratings. Nothing here claims that she feels: it is a model of affect.

export const PARAMS = {
  windowSec: 10,
  baseline: { shortHalfLifeSec: 20 * 60, longHalfLifeSec: 7 * 86400, warmup: 12, floor: 0.03 },
  moodHalfLifeSec: 15 * 60, // the spec value; the demo page uses a shorter one so a 30-minute walk shows something
  fast: { loud: 0.5, edge: 0.3, change: 0.2 },
  impulseHalfLifeSec: 90,
  request: { deviation: 0.25, cooldownSec: 120, expireSec: 180 },
};

// the features that get a baseline (hue_dominant is a circular quantity and is only recorded)
export const FEATURES = ['luminance_mean', 'luminance_contrast', 'saturation_mean', 'hue_variety', 'edge_density', 'frame_change', 'loudness_rel', 'centroid_norm', 'flatness', 'onset_norm'];

// needs: value in [0,1], a set-point, how fast it falls by itself. `human` ones can be answered by a person.
export const NEED_DEFS = {
  stimulation: { sp: 0.6, decayPerSec: 0.0008, human: false },
  calm: { sp: 0.6, decayPerSec: 0.0003, human: false },
  orientation: { sp: 0.5, decayPerSec: 0.0004, human: false },
  moisture: { sp: 0.6, decayPerSec: 0.00025, human: true },
  nutrients: { sp: 0.5, decayPerSec: 0.00012, human: true },
};

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const round = (x, n = 3) => Math.round(x * 10 ** n) / 10 ** n;

// ---------- baselines ----------
export class Baselines {
  constructor(p = PARAMS.baseline, windowSec = PARAMS.windowSec) {
    this.p = p;
    this.a = 1 - 0.5 ** (windowSec / p.shortHalfLifeSec);
    this.b = 1 - 0.5 ** (windowSec / p.longHalfLifeSec);
    this.s = {};
    this.n = 0;
  }

  // deviation of each feature from what has been usual lately, in standard deviations, clipped to +-3
  z(f) {
    const out = {};
    for (const k of FEATURES) {
      const s = this.s[k];
      if (!s || this.n < this.p.warmup) { out[k] = 0; continue; }
      const std = Math.sqrt(Math.max(s.varShort, s.varLong)) + this.p.floor;
      out[k] = clamp((f[k] - s.meanShort) / std, -3, 3);
    }
    return out;
  }

  update(f) {
    for (const k of FEATURES) {
      const x = f[k];
      const s = this.s[k] || (this.s[k] = { meanShort: x, varShort: 0.01, meanLong: x, varLong: 0.01 });
      let d = x - s.meanShort; s.meanShort += this.a * d; s.varShort = (1 - this.a) * (s.varShort + this.a * d * d);
      d = x - s.meanLong; s.meanLong += this.b * d; s.varLong = (1 - this.b) * (s.varLong + this.b * d * d);
    }
    this.n++;
  }
}

// ---------- fast path ----------
export function fastArousal(z, w = PARAMS.fast) {
  return Math.tanh(w.loud * z.loudness_rel + w.edge * z.edge_density + w.change * z.frame_change);
}

// ---------- needs ----------
export class Needs {
  constructor(defs = NEED_DEFS) {
    this.defs = defs;
    this.v = {};
    for (const [k, d] of Object.entries(defs)) this.v[k] = d.sp + 0.25; // start comfortably above the set-point
  }

  deviation(k) { return Math.max(0, this.defs[k].sp - this.v[k]); }
  total() { const ks = Object.keys(this.defs); return ks.reduce((s, k) => s + this.deviation(k), 0) / ks.length; }
  snapshot() { return Object.fromEntries(Object.keys(this.v).map((k) => [k, round(this.v[k])])); }

  // one window of time: everything sags, then the senses top up what they can
  step(dt, f, place) {
    for (const [k, d] of Object.entries(this.defs)) this.v[k] = clamp(this.v[k] - d.decayPerSec * dt, 0, 1);
    const scale = dt / 10;
    const novelty = place.novelty ?? 0;
    this.v.stimulation = clamp(this.v.stimulation + 0.012 * novelty * scale, 0, 1);
    this.v.calm = clamp(this.v.calm + 0.02 * (0.5 - f.loudness_rel) * scale, 0, 1);
    this.v.orientation = clamp(this.v.orientation + 0.015 * (place.familiar ?? 0) * scale, 0, 1);
  }

  // a person answers a need (water, feed): returns the new value
  answer(k, amount) { this.v[k] = clamp(this.v[k] + amount, 0, 1); return this.v[k]; }
}

// ---------- requests: needs only a person can answer ----------
export class Requests {
  constructor(p = PARAMS.request) { this.p = p; this.open = {}; this.lastAt = {}; this.log = []; }

  // returns events: {type:'ask'|'answered'|'denied', need, t}
  step(t, needs) {
    const ev = [];
    for (const [k, d] of Object.entries(needs.defs)) {
      if (!d.human) continue;
      const o = this.open[k];
      if (o) {
        if (needs.deviation(k) < this.p.deviation * 0.4) { delete this.open[k]; ev.push({ type: 'answered', need: k, t }); }
        else if (t - o.t > this.p.expireSec) { delete this.open[k]; ev.push({ type: 'denied', need: k, t }); this.lastAt[k] = t; }
      } else if (needs.deviation(k) >= this.p.deviation && t - (this.lastAt[k] ?? -1e9) >= this.p.cooldownSec) {
        this.open[k] = { t }; this.lastAt[k] = t; ev.push({ type: 'ask', need: k, t });
      }
    }
    this.log.push(...ev);
    return ev;
  }
}

// ---------- appraisal (slow path) ----------
// feat: raw window features; z: their deviations; prevZ: the last window's; place: {nature, landmark, novelty, familiar};
// memory: recent normalised vectors; devBefore/devAfter: total need deviation around this window.
export function appraise({ feat, z, prevZ, place = {}, memory = [], devBefore = 0, devAfter = 0 }) {
  const absZ = FEATURES.reduce((s, k) => s + Math.abs(z[k]), 0) / FEATURES.length / 3;
  let memDist = 1;
  if (memory.length) {
    const v = FEATURES.map((k) => feat[k]);
    let best = Infinity;
    for (const m of memory) {
      let d = 0; for (let i = 0; i < v.length; i++) d += (v[i] - m[i]) ** 2;
      best = Math.min(best, Math.sqrt(d));
    }
    memDist = clamp(best / Math.sqrt(FEATURES.length * 0.25), 0, 1);
  }
  const novelty = clamp(0.6 * absZ * 2 + 0.4 * memDist, 0, 1);
  // intrinsic pleasantness: hypotheses, to be fitted to the researcher's own ratings
  const pleasantness = Math.tanh(
    0.9 * (feat.luminance_mean - 0.35)
    - 0.9 * Math.max(0, feat.edge_density - 0.5)
    - 1.0 * Math.max(0, feat.loudness_rel - 0.55) * (0.5 + feat.flatness)
    + 0.4 * (place.nature ?? 0) + 0.2 * (place.landmark ?? 0)
  );
  const needRelevance = clamp((devBefore - devAfter) * 30, -1, 1);
  const delta = FEATURES.reduce((s, k) => s + Math.abs(z[k] - (prevZ ? prevZ[k] : 0)), 0) / FEATURES.length;
  const coping = 1 - clamp(delta / 1.5, 0, 1);
  return { novelty: round(novelty), pleasantness: round(pleasantness), need_relevance: round(needRelevance), coping: round(coping) };
}

// ---------- mood ----------
export class Mood {
  constructor(halfLifeSec = PARAMS.moodHalfLifeSec) {
    this.halfLife = halfLifeSec; this.P = 0; this.A = 0; this.D = 0; this.impulses = [];
  }

  // a short push from an event: someone answered her, or did not
  push(dP, dA, t) { this.impulses.push({ dP, dA, t }); }
  impulse(t) {
    let p = 0, a = 0;
    this.impulses = this.impulses.filter((i) => t - i.t < PARAMS.impulseHalfLifeSec * 6);
    for (const i of this.impulses) { const w = 0.5 ** ((t - i.t) / PARAMS.impulseHalfLifeSec); p += i.dP * w; a += i.dA * w; }
    return { p, a };
  }

  update({ appraisal, fastA, totalDev, t, dt }) {
    const imp = this.impulse(t);
    const tp = clamp(0.8 * appraisal.pleasantness + 0.5 * appraisal.need_relevance + 0.2 * (appraisal.novelty - 0.3) + imp.p, -1, 1);
    const ta = clamp(0.7 * fastA + 0.6 * (appraisal.novelty - 0.3) + 0.3 * totalDev + imp.a, -1, 1);
    const td = clamp((2 * appraisal.coping - 1) * 0.7 - totalDev * 0.6, -1, 1);
    const lam = 0.5 ** (dt / this.halfLife);
    this.P = lam * this.P + (1 - lam) * tp;
    this.A = lam * this.A + (1 - lam) * ta;
    this.D = lam * this.D + (1 - lam) * td;
    return { P: round(this.P), A: round(this.A), D: round(this.D) };
  }
}

// ---------- memory ----------
// One row per window. provenance: sensed (her own sensors) | simulated | telemetry | told | inferred
export function makeRow({ id, t, pos, place, light, weather, feat, z, appraisal, mood, needs, provenance = 'simulated', said = '' }) {
  return {
    id, t, lat: round(pos.lat, 3), lon: round(pos.lon, 3), place, light, weather, provenance, said,
    ...Object.fromEntries(FEATURES.map((k) => [k, round(feat[k])])),
    hue_dominant: Math.round(feat.hue_dominant),
    ...Object.fromEntries(FEATURES.map((k) => ['z_' + k, round(z[k], 2)])),
    novelty: appraisal.novelty, pleasantness: appraisal.pleasantness, need_relevance: appraisal.need_relevance, coping: appraisal.coping,
    P: mood.P, A: mood.A, D: mood.D,
    ...Object.fromEntries(Object.entries(needs).map(([k, v]) => ['need_' + k, v])),
  };
}

// how much a row is worth remembering: a swing in mood, or a need far from its set-point
export function importance(row, prev) {
  const dm = prev ? Math.abs(row.P - prev.P) + Math.abs(row.A - prev.A) : 0;
  const dev = ['stimulation', 'calm', 'orientation', 'moisture', 'nutrients'].reduce((s, k) => s + Math.max(0, NEED_DEFS[k].sp - row['need_' + k]), 0);
  return round(dm * 6 + dev + Math.abs(row.novelty - 0.3) * 0.5);
}

export function memoryVector(row) { return FEATURES.map((k) => row[k]); }

export function toCSV(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
}

// ---------- reflection: the "dream" ----------
const quadrant = (P, A) => (P > 0.2 && A > 0.15 ? 'bright' : P > 0.2 ? 'calm' : P < -0.2 && A > 0.15 ? 'tense' : P < -0.2 ? 'heavy' : 'even');
function describe(row) {
  const bits = [];
  if (row.z_loudness_rel > 1) bits.push('loud'); else if (row.z_loudness_rel < -1) bits.push('hushed');
  if (row.z_luminance_mean > 1) bits.push('bright'); else if (row.z_luminance_mean < -1) bits.push('dim');
  if (row.z_edge_density > 1) bits.push('crowded with edges'); else if (row.z_edge_density < -1) bits.push('open');
  return (bits[0] ? bits.join(', ') : 'much as before') + ', ' + quadrant(row.P, row.A);
}

// rows: the memory so far (or a block of it). Returns text that cites the ids it stands on, and the fragments the
// garden turns into things: plants, light, weather.
export function reflect(rows, { k = 3, t = 0 } = {}) {
  if (!rows.length) return { t, text: 'Nothing yet.', cited: [], fragments: [] };
  const scored = rows.map((r, i) => ({ r, s: importance(r, rows[i - 1]) }));
  const picked = [];
  for (const { r } of scored.sort((a, b) => b.s - a.s)) {
    if (picked.length >= k) break;
    if (picked.some((p) => p.place === r.place || Math.abs(p.t - r.t) < 60)) continue;
    picked.push(r);
  }
  picked.sort((a, b) => a.t - b.t);
  const text = picked.map((r) => `${r.place || 'somewhere'}: ${describe(r)}`).join('. ') + '.';
  return {
    t, text, cited: picked.map((r) => r.id),
    fragments: picked.map((r) => ({ id: r.id, place: r.place, valence: r.P, arousal: r.A, kind: quadrant(r.P, r.A) })),
  };
}
