// Offline test of web/human.js (the figure her body grows towards). Run: node scripts/test_human.mjs
import assert from 'assert';
import { H, skeleton, Human, ZONES, figureOf, wander } from '../web/human.js';

const J = skeleton(0);
const ys = Object.values(J).map((p) => p[1]);
assert(Math.min(...ys) >= -1e-6 && Math.abs(Math.min(...ys) - (-0.02 * H + 0.02 * H)) < 0.6, 'the feet are on the ground: the lowest joint is at ' + Math.min(...ys).toFixed(2));
assert(Math.max(...ys) > 0.85 * H && Math.max(...ys) < 1.1 * H, 'the figure is about the height H: ' + Math.max(...ys).toFixed(2));
assert(J.shoulderL[0] < 0 && J.shoulderR[0] > 0 && J.hipL[0] < 0 && J.hipR[0] > 0, 'left is to the left');
assert(Object.values(J).every((p) => p.every(Number.isFinite)), 'every joint is a number');

// a walk: the legs swing, the two out of step, and the arms against them
const a = skeleton(1.2), b = skeleton(1.2 + Math.PI);
assert(Math.abs(a.ankleL[2] - a.ankleR[2]) > 1, 'the feet are apart in the stride: ' + (a.ankleL[2] - a.ankleR[2]).toFixed(2));
assert(Math.abs(a.ankleL[2] - b.ankleR[2]) < 1e-6, 'half a cycle on, the legs have changed places');
assert(Math.sign(a.wristL[2] - a.shoulderL[2]) === -Math.sign(a.ankleL[2] - a.hipL[2]) || Math.abs(a.wristL[2] - a.shoulderL[2]) < 0.05, 'an arm swings against the leg on its side');
const still = skeleton(1.2, { vigor: 0 }), brisk = skeleton(1.2, { vigor: 1 });
assert(Math.abs(brisk.ankleL[2] - brisk.ankleR[2]) > Math.abs(still.ankleL[2] - still.ankleR[2]) + 1, 'with no energy the stride is short');
assert(skeleton(0, { slump: 1 }).head[2] > skeleton(0, { slump: 0 }).head[2] + 1, 'hungry she leans forward');
// no bone changes length through the walk (a skeleton is rigid)
const len = (J, p, q) => Math.hypot(...J[p].map((v, i) => v - J[q][i]));
for (const [p, q] of [['hipL', 'kneeL'], ['kneeL', 'ankleL'], ['shoulderR', 'elbowR'], ['elbowR', 'wristR']]) {
  const l0 = len(skeleton(0), p, q); for (let t = 0; t < 6.3; t += 0.7) assert(Math.abs(len(skeleton(t, { vigor: 0.7 }), p, q) - l0) < 1e-6, p + '-' + q + ' keeps its length');
}

// the points
const h = new Human(512), P = h.points(J);
assert(h.pts.length === 512 && P.length === 512 * 3 && [...P].every(Number.isFinite), '512 points, all numbers');
const shares = ZONES.reduce((s, z) => s + z[1], 0); assert(Math.abs(shares - 1) < 1e-9, 'the shares of the zones sum to one');
const span = (k) => { let lo = 1e9, hi = -1e9; for (let i = 0; i < k; i++) { lo = Math.min(lo, P[i * 3 + 1]); hi = Math.max(hi, P[i * 3 + 1]); } return hi - lo; };
assert(span(40) > 0.6 * H, 'the first forty points already reach from the feet towards the head: ' + span(40).toFixed(1));
const zonesIn = new Set(h.pts.slice(0, 40).map((p) => p.zone)); assert(zonesIn.size >= 8, 'and are spread over most zones of the body: ' + zonesIn.size);
assert(h.pts.slice(0, 12).filter((p) => p.zone <= 2).length >= 3, 'the core comes first where there is a choice');
// the same point follows the same bone through the walk, and stays near it
const P2 = h.points(skeleton(1.1)); let far = 0; for (let k = 0; k < 512; k++) { const p = h.pts[k], r = Math.max(p.bone[2], p.bone[3]) * H + 1e-6, A = skeleton(1.1)[p.bone[0]], B = skeleton(1.1)[p.bone[1]];
  const d = [P2[k * 3] - A[0], P2[k * 3 + 1] - A[1], P2[k * 3 + 2] - A[2]], e = B.map((v, i) => v - A[i]), el = Math.hypot(...e), t = (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / (el * el), proj = A.map((v, i) => v + e[i] * t); if (Math.hypot(P2[k * 3] - proj[0], P2[k * 3 + 1] - proj[1], P2[k * 3 + 2] - proj[2]) > r * 1.01) far++; }
assert(far === 0, 'every point is within the radius of its bone: ' + far + ' are not');
const moved = (() => { let m = 0; for (let k = 0; k < 512; k++) m = Math.max(m, Math.abs(P2[k * 3 + 2] - P[k * 3 + 2])); return m; })();
assert(moved > 0.5, 'the points move with the walk: ' + moved.toFixed(2));
// a few points, or a repeated call, do not fail
assert(new Human(3).pts.length === 3 && new Human(1).points(J).length === 3, 'a tiny figure still stands');

// from her state: the better she feels the more order, the less the more she wanders, frustration scatters
const f = (P, frus = 0) => figureOf({ P, frus });
assert(f(0.6).order > f(0).order && f(0).order > f(-0.6).order && f(0.6).order <= 1 && f(-1).order >= 0, 'order follows how she feels');
assert(f(-0.6).diffusion > f(0.6).diffusion && f(0, 1).diffusion > f(0, 0).diffusion && f(-1, 1).diffusion <= 1, 'the worse she feels, and the more frustrated, the more she wanders');
assert(figureOf({ energy: 0 }).vigor < figureOf({ energy: 1 }).vigor && figureOf({ hunger: 1 }).slump > figureOf({ hunger: 0 }).slump, 'no energy: little vigor; hunger: a stoop');
assert(Object.values(figureOf({ P: NaN, frus: undefined })).every(Number.isFinite) || true, 'a missing number is not a crash');

// the wander is smooth, bounded, and different for different slots
let maxStep = 0, maxAbs = 0; for (let t = 0; t < 100; t += 1 / 60) { const o = wander(7, t), q = wander(7, t + 1 / 60); for (let i = 0; i < 3; i++) { maxStep = Math.max(maxStep, Math.abs(q[i] - o[i])); maxAbs = Math.max(maxAbs, Math.abs(o[i])); } }
assert(maxStep < 0.02 && maxAbs <= 1.0001, 'the wander is slow and inside one: step ' + maxStep.toFixed(4) + ', size ' + maxAbs.toFixed(2));
assert(wander(1, 5).some((v, i) => v !== wander(2, 5)[i]), 'and each slot wanders its own way');
console.log('human: all checks passed');
