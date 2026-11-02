// Offline test of web/affect.js, web/simsense.js and web/gardenmap.js. Run: node scripts/test_affect.mjs
import assert from 'assert';
import { PARAMS, FEATURES, Baselines, fastArousal, Needs, Requests, NEED_DEFS, appraise, Mood, makeRow, importance, toCSV, reflect } from '../web/affect.js';
import { rng, solarHour, utcClock, lightPhaseAt, lightLevel, placeContext, synthFeatures, Walker, trafficProxy } from '../web/simsense.js';

const feat = (o = {}) => ({ luminance_mean: 0.5, luminance_contrast: 0.3, saturation_mean: 0.3, hue_dominant: 100, hue_variety: 0.3, edge_density: 0.3, frame_change: 0.2, loudness_rel: 0.3, centroid_hz: 1000, centroid_norm: 0.25, flatness: 0.3, onset_rate: 1, onset_norm: 0.25, ...o });

// ---- baselines: z is 0 while warming up, then a louder window stands out and a constant one fades
const b = new Baselines();
for (let i = 0; i < 40; i++) { assert(Object.values(b.z(feat())).every((v) => v === 0) || i >= PARAMS.baseline.warmup); b.update(feat()); }
assert(b.z(feat({ loudness_rel: 0.9 })).loudness_rel > 2, 'a sudden loud window is far from the baseline');
assert(Math.abs(b.z(feat()).loudness_rel) < 0.2, 'what has been usual is not remarkable');
for (let i = 0; i < 200; i++) b.update(feat({ loudness_rel: 0.9 }));
assert(Math.abs(b.z(feat({ loudness_rel: 0.9 })).loudness_rel) < 1, 'habituation: what stays the same stops mattering');
assert(Object.values(b.z(feat({ loudness_rel: 5, edge_density: -5 }))).every((v) => v >= -3 && v <= 3), 'z is clipped to +-3');

// ---- fast path
const zero = Object.fromEntries(FEATURES.map((k) => [k, 0]));
assert(fastArousal({ ...zero, loudness_rel: 2 }) > fastArousal({ ...zero, loudness_rel: 1 }) && fastArousal({ ...zero, loudness_rel: -2 }) < 0, 'louder, more aroused');
assert(Math.abs(fastArousal({ ...zero, loudness_rel: 3, edge_density: 3, frame_change: 3 })) < 1);

// ---- needs fall, senses top up, people answer
const needs = new Needs();
const start = needs.v.moisture;
for (let i = 0; i < 100; i++) needs.step(10, feat(), { novelty: 0, familiar: 0 });
assert(needs.v.moisture < start && needs.v.stimulation < 0.85 - 0.1, 'needs sag by themselves');
const stim0 = needs.v.stimulation; needs.step(10, feat(), { novelty: 1, familiar: 0 });
assert(needs.v.stimulation > stim0 - 0.0001 - NEED_DEFS.stimulation.decayPerSec * 10, 'novelty feeds stimulation');
const m0 = needs.v.moisture; needs.answer('moisture', 0.3); assert(Math.abs(needs.v.moisture - (m0 + 0.3)) < 1e-9, 'a person can answer');
for (const v of Object.values(needs.v)) assert(v >= 0 && v <= 1);

// ---- requests: a thirsty garden asks once, is answered or denied
const n2 = new Needs(), rq = new Requests();
n2.v.moisture = 0.2;
let ev = rq.step(0, n2); assert(ev.some((e) => e.type === 'ask' && e.need === 'moisture'));
assert(rq.step(10, n2).length === 0, 'it asks once, not every window');
n2.answer('moisture', 0.5); ev = rq.step(20, n2); assert(ev.some((e) => e.type === 'answered'));
n2.v.nutrients = 0.1; rq.step(30, n2); ev = rq.step(30 + PARAMS.request.expireSec + 1, n2);
assert(ev.some((e) => e.type === 'denied' && e.need === 'nutrients'), 'unanswered requests expire as denied');
assert(!rq.step(1000, new Needs()).length, 'comfortable needs ask for nothing');

// ---- appraisal and mood
const z0 = zero;
const calm = appraise({ feat: feat({ luminance_mean: 0.6, loudness_rel: 0.2, edge_density: 0.2 }), z: z0, prevZ: z0, place: { nature: 1 } });
const harsh = appraise({ feat: feat({ luminance_mean: 0.15, loudness_rel: 0.9, edge_density: 0.8, flatness: 0.8 }), z: z0, prevZ: z0, place: {} });
assert(calm.pleasantness > 0 && harsh.pleasantness < 0 && calm.pleasantness > harsh.pleasantness, 'a bright quiet green place is nicer than a loud dark crowded one');
assert(appraise({ feat: feat(), z: z0, prevZ: z0, devBefore: 0.4, devAfter: 0.2 }).need_relevance > 0, 'moving a need toward its set-point is relevant');
const jumpy = appraise({ feat: feat(), z: { ...zero, loudness_rel: 3, edge_density: -3 }, prevZ: zero });
assert(jumpy.coping < appraise({ feat: feat(), z: zero, prevZ: zero }).coping, 'a chaotic change lowers the sense of control');
const mem = [FEATURES.map((k) => feat()[k])];
assert(appraise({ feat: feat(), z: zero, prevZ: zero, memory: mem }).novelty < appraise({ feat: feat({ loudness_rel: 0.95, edge_density: 0.9 }), z: zero, prevZ: zero, memory: mem }).novelty, 'something like a remembered window is less novel');

const mood = new Mood(15 * 60);
const up = { pleasantness: 1, need_relevance: 0, novelty: 0.3, coping: 1 };
let t = 0, last;
for (let i = 0; i < 90; i++) { t += 10; last = mood.update({ appraisal: up, fastA: 0, totalDev: 0, t, dt: 10 }); }   // 15 minutes
assert(last.P > 0.3 && last.P < 0.55, 'after one half-life the mood is about half way to its target: ' + last.P);
mood.push(0.3, 0, t); const before = mood.update({ appraisal: up, fastA: 0, totalDev: 0, t, dt: 10 }).P;
const after = mood.update({ appraisal: up, fastA: 0, totalDev: 0, t: t + 10, dt: 10 }).P;
assert(after > before - 1e-9, 'an answered request lifts the mood a little');
for (const v of [last.P, last.A, last.D]) assert(v >= -1 && v <= 1);

// ---- rows, importance, csv
const row = (id, tt, place, P, A) => makeRow({ id, t: tt, pos: { lat: 51.51, lon: -0.24 }, place, light: 'day', weather: 'clear', feat: feat(), z: zero, appraisal: { novelty: 0.3, pleasantness: 0, need_relevance: 0, coping: 1 }, mood: { P, A, D: 0 }, needs: needs.snapshot() });
const rows = [row(1, 0, 'The Rocket', 0, 0), row(2, 10, 'The Rocket', 0.5, 0.4), row(3, 200, 'Hopper Coffee', -0.4, 0.1), row(4, 400, 'Park', 0.1, -0.1)];
assert(importance(rows[1], rows[0]) > importance(rows[3], rows[2]), 'a bigger swing in mood is worth more remembering');
const csv = toCSV(rows); assert(csv.split('\n').length === 5 && csv.split('\n')[0].includes('z_loudness_rel') && csv.includes('need_moisture') && csv.includes('simulated'));
const r = reflect(rows, { k: 2, t: 400 });
assert(r.cited.length === 2 && r.cited.every((id) => rows.some((x) => x.id === id)), 'a reflection cites only rows that exist');
assert(r.text.length > 10 && r.fragments.length === 2);
assert(reflect([]).cited.length === 0);

// ---- simulated senses
const pois = [
  { name: 'The Rocket', class: 'pub', lat: 51.51, lon: -0.2446 }, { name: 'Hopper Coffee', class: 'cafe', lat: 51.5102, lon: -0.2447 },
  { name: 'Acton Park Garden', class: 'garden', lat: 51.512, lon: -0.241 }, { name: 'Acton Town Hall', class: 'town_hall', lat: 51.5125, lon: -0.2411 },
  { name: 'Local Museum', class: 'museum', lat: 51.5135, lon: -0.2395 }, { name: 'Pie Shop', class: 'restaurant', lat: 51.5138, lon: -0.2394 },
];
const busy = placeContext({ lat: 51.5101, lon: -0.2446 }, pois), park = placeContext({ lat: 51.512, lon: -0.241 }, pois), empty = placeContext({ lat: 51.52, lon: -0.26 }, pois);
assert(busy.food >= 2 && park.nature > 0.9 && empty.food === 0 && empty.heat === 0);
assert(placeContext({ lat: 51.5101, lon: -0.2446 }, pois, new Set(['the rocket', 'hopper coffee'])).familiar > busy.familiar, 'places you have been to are familiar');
const r1 = rng(5), r2 = rng(5); assert(r1() === r2(), 'seeded');
const env = { light: 'day', raining: false, speed: 1.4 };
const fb = synthFeatures(busy, env, rng(1)), fp = synthFeatures(park, env, rng(1)), fe = synthFeatures(empty, env, rng(1));
assert(fb.loudness_rel > fp.loudness_rel && fb.edge_density > fp.edge_density && fp.saturation_mean > fe.saturation_mean - 0.2, 'a busy street is louder and more cluttered than a park');
assert(synthFeatures(busy, { ...env, light: 'night' }, rng(1)).luminance_mean < fb.luminance_mean, 'night is darker');
assert(synthFeatures(busy, { ...env, raining: true }, rng(1)).flatness > fb.flatness, 'rain makes the sound flatter');
for (const f of [fb, fp, fe]) for (const k of FEATURES) assert(f[k] >= 0 && f[k] <= 1, k + ' ' + f[k]);
assert(solarHour(Date.UTC(2026, 10, 1, 12, 30), 0) === 12.5 && Math.abs(solarHour(Date.UTC(2026, 10, 1, 12, 0), 15) - 13) < 1e-9 && solarHour(Date.UTC(2026, 10, 1, 23, 0), 30) === 1 && utcClock(Date.UTC(2026, 10, 1, 9, 5, 7)) === '09:05' && utcClock(Date.UTC(2026, 10, 1, 9, 5, 7), true) === '09:05:07', 'real time: UTC clock, and the hour by the sun at a longitude');
assert(lightPhaseAt(3) === 'night' && lightPhaseAt(12) === 'day' && lightPhaseAt(19) === 'dusk' && trafficProxy(51.5, -0.2) >= 0 && trafficProxy(51.5, -0.2) <= 1);

// ---- the walker goes somewhere real, at walking pace, and does not go back
const w = new Walker({ lat: 51.5095, lon: -0.2446 }, rng(2));
let prev = { ...w.pos }, maxStep = 0; const arrivals = [];
for (let i = 0; i < 600; i++) {
  const { pos, arrived } = w.step(10, pois);
  const d = Math.hypot((pos.lat - prev.lat) * 111000, (pos.lon - prev.lon) * 69000); maxStep = Math.max(maxStep, d); prev = pos;
  if (arrived) arrivals.push(arrived);
}
assert(maxStep <= 14 + 0.5, 'never faster than a walk: ' + maxStep);
assert(arrivals.length >= 2 && new Set(arrivals).size >= 2, 'she visits more than one place: ' + arrivals.join(' | '));

// the light changes smoothly through the day
let maxJump = 0; for (let h = 0; h < 24; h += 1 / 60) maxJump = Math.max(maxJump, Math.abs(lightLevel(h + 1 / 60) - lightLevel(h)));
assert(maxJump < 0.01, 'no steps in the light: ' + maxJump.toFixed(4));
assert(lightLevel(12) > lightLevel(18) && lightLevel(18) > lightLevel(22) && lightLevel(3) === lightLevel(23.5) && lightLevel(7) > lightLevel(6));
assert(synthFeatures(busy, { light: 'day', lum: 0.2 }, rng(1)).luminance_mean < synthFeatures(busy, { light: 'day', lum: 0.6 }, rng(1)).luminance_mean, 'an explicit light level is used');
// a tether: with nothing to walk to she drifts, but she turns back at the edge of her ground
const lost = new Walker({ lat: 51.5, lon: -0.2 }, rng(9), 1.4, { radius: 2000 }); let far = 0;
for (let i = 0; i < 6000; i++) { const { pos } = lost.step(10, []); far = Math.max(far, Math.hypot((pos.lat - 51.5) * 111320, (pos.lon + 0.2) * 69300)); }
assert(far < 2000 * 1.15 + 200, 'she stays on her ground: ' + Math.round(far) + ' m');
const free = new Walker({ lat: 51.5, lon: -0.2 }, rng(9), 1.4); let freeFar = 0;
for (let i = 0; i < 6000; i++) { const { pos } = free.step(10, []); freeFar = Math.max(freeFar, Math.hypot((pos.lat - 51.5) * 111320, (pos.lon + 0.2) * 69300)); }
assert(freeFar > 2500, 'without a tether she wanders off: ' + Math.round(freeFar) + ' m');
console.log('affect: all checks passed');
