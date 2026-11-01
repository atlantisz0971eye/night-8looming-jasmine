// A human figure as a template for her body to grow towards: a small skeleton (pelvis, spine, neck, head, arms, two legs) whose arms follow the audience, and a fixed set of
// points spread along its bones, in the order in which a body fills out (thin everywhere first, thicker as there are more). Pure (no drawing, no three.js).
// What it is for: when she is well her rooms are drawn towards these points (a figure that stands and whose arms follow the people in front of her); when she is not, they are not (web/bodymodel.js).
// The figure is chosen, not found: web/mapping.js names it as artistic. The skeleton is the usual one of pose models (pelvis, spine, shoulders, elbows, wrists,
// hips, knees, ankles) with arm directions that come from the camera; nothing is taken from a library, so another source of a figure can replace this file.
export const H = 15;   // the height of the figure, in the building's units (the tower is 16 high)

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
function hash(i) { let x = (Math.imul(i + 1, 2654435761) >>> 0); x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; }

// The joints. The legs are a standing skeleton and do not move (a little stoop when she is hungry); the arms are what moves: up to three pairs (the usual one at the shoulders, and two
// more budded lower on the chest, one for each further person in front of her), each pair either at rest (a slow sway, phase is the time in radians) or following a person: pairs is
// [{ w, L: { up, fore, live }, R: { ... } }] from Audience.pairs() (web/mimic.js), where up and fore are unit directions of the upper arm and the forearm, w how much the pair has budded
// (0 = it lies on the first pair) and live how much that arm follows a person rather than rests. vigor 0..1 is the size of the sway; slump 0..1 the lean forward of the spine.
const ARM = { up: 0.17, fore: 0.15, hand: 0.05 };
const PAIR_SHOULDER = [[0.115, -0.02, 0], [0.1, -0.09, -0.015], [0.09, -0.16, -0.03]];   // x, y below the top of the chest, z (in height fractions)
export function skeleton(phase = 0, { vigor = 1, slump = 0, pairs = null } = {}) {
  const v = clamp(vigor, 0, 1), sl = clamp(slump, 0, 1), lean = 0.04 + 0.4 * sl, s = H, J = {};
  J.pelvis = [0, 0.52 * s, 0];
  J.chest = [0, J.pelvis[1] + 0.2 * s * Math.cos(lean), 0.2 * s * Math.sin(lean)];
  J.neck = [0, J.chest[1] + 0.09 * s * Math.cos(lean + 0.15 * sl), J.chest[2] + 0.09 * s * Math.sin(lean + 0.15 * sl)];
  J.head = [0, J.neck[1] + 0.085 * s, J.neck[2] + 0.02 * s * (1 + sl)];
  const arm = (shoulder, up, fore) => {
    const e = [shoulder[0] + up[0] * ARM.up * s, shoulder[1] + up[1] * ARM.up * s, shoulder[2] + up[2] * ARM.up * s];
    const w = [e[0] + fore[0] * ARM.fore * s, e[1] + fore[1] * ARM.fore * s, e[2] + fore[2] * ARM.fore * s];
    return [e, w, [w[0] + fore[0] * ARM.hand * s, w[1] + fore[1] * ARM.hand * s, w[2] + fore[2] * ARM.hand * s]];
  };
  const un = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
  for (const k of ['L', 'R']) {
    const x = k === 'L' ? -1 : 1, bend = 0.05 + 0.12 * sl;
    J['hip' + k] = [x * 0.055 * s, J.pelvis[1] - 0.01 * s, 0];
    J['knee' + k] = [x * 0.062 * s, J['hip' + k][1] - 0.24 * s * Math.cos(bend), 0.24 * s * Math.sin(bend)];
    J['ankle' + k] = [x * 0.07 * s, J['knee' + k][1] - 0.24 * s * Math.cos(bend * 0.5), J['knee' + k][2] - 0.24 * s * Math.sin(bend * 0.5) * 0.5];
    J['foot' + k] = [x * 0.075 * s, J['ankle' + k][1] - 0.02 * s, J['ankle' + k][2] + 0.06 * s];
    // the first pair's arms, at rest or following; then the others, each lying on the first until it has budded
    const rest = (side, i) => ({ up: un([side * 0.22, -1, 0.05 + 0.05 * v * Math.sin(phase + i + side)]), fore: un([side * 0.12, -1, 0.35 + 0.18 * v * Math.sin(phase * 1.3 + i * 2 + side)]) });
    const dir = (pair, i) => {
      const side = x, r = rest(side, i), p = pair && pair[k]; if (!p || !Array.isArray(p.up) || !Array.isArray(p.fore)) return r;
      const lv = clamp(p.live ?? 0, 0, 1); return { up: un(r.up.map((c, j) => c + ((p.up[j] ?? c) - c) * lv)), fore: un(r.fore.map((c, j) => c + ((p.fore[j] ?? c) - c) * lv)) };
    };
    const first = [];
    for (let i = 0; i < 3; i++) {
      const pr = pairs && pairs[i], w = i === 0 ? 1 : clamp(Number.isFinite(pr && pr.w) ? pr.w : 0, 0, 1), sh = PAIR_SHOULDER[i];
      const shoulder = [x * sh[0] * s, J.chest[1] + sh[1] * s, J.chest[2] + sh[2] * s], d = dir(pr, i), [e, wr, hd] = arm(shoulder, d.up, d.fore);
      const sfx = i === 0 ? '' : String(i);
      if (i === 0) first.push(shoulder, e, wr, hd);
      const lerp = (a, b) => a.map((c, j) => b[j] + (c - b[j]) * w);   // w = 0: the first pair's joint; w = 1: its own
      const [s0, e0, w0, h0] = first;
      J['shoulder' + k + sfx] = i === 0 ? shoulder : lerp(shoulder, s0); J['elbow' + k + sfx] = i === 0 ? e : lerp(e, e0); J['wrist' + k + sfx] = i === 0 ? wr : lerp(wr, w0); J['hand' + k + sfx] = i === 0 ? hd : lerp(hd, h0);
    }
  }
  // the feet are on the ground
  const lift = -Math.min(J.footL[1], J.footR[1]);
  for (const key of Object.keys(J)) J[key][1] += lift;
  return J;
}

// the zones of the body: [name, share of the points, bones as [from joint, to joint, radius at the start, radius at the end] (in fractions of the height)], core first
export const ZONES = [
  ['torso', 0.24, [['pelvis', 'chest', 0.08, 0.085]]],
  ['head', 0.07, [['neck', 'head', 0.055, 0.065]]],
  ['neck', 0.02, [['chest', 'neck', 0.03, 0.028]]],
  ['shoulders', 0.03, [['shoulderL', 'shoulderR', 0.03, 0.03]]],
  ['hips', 0.03, [['hipL', 'hipR', 0.035, 0.035]]],
  ['thighs', 0.13, [['hipL', 'kneeL', 0.045, 0.035], ['hipR', 'kneeR', 0.045, 0.035]]],
  ['upper arms', 0.14, [['shoulderL', 'elbowL', 0.03, 0.025], ['shoulderR', 'elbowR', 0.03, 0.025], ['shoulderL1', 'elbowL1', 0.03, 0.025], ['shoulderR1', 'elbowR1', 0.03, 0.025], ['shoulderL2', 'elbowL2', 0.03, 0.025], ['shoulderR2', 'elbowR2', 0.03, 0.025]]],
  ['shins', 0.10, [['kneeL', 'ankleL', 0.035, 0.025], ['kneeR', 'ankleR', 0.035, 0.025]]],
  ['forearms', 0.12, [['elbowL', 'wristL', 0.025, 0.018], ['elbowR', 'wristR', 0.025, 0.018], ['elbowL1', 'wristL1', 0.025, 0.018], ['elbowR1', 'wristR1', 0.025, 0.018], ['elbowL2', 'wristL2', 0.025, 0.018], ['elbowR2', 'wristR2', 0.025, 0.018]]],
  ['feet', 0.05, [['ankleL', 'footL', 0.025, 0.02], ['ankleR', 'footR', 0.025, 0.02]]],
  ['hands', 0.07, [['wristL', 'handL', 0.02, 0.018], ['wristR', 'handR', 0.02, 0.018], ['wristL1', 'handL1', 0.02, 0.018], ['wristR1', 'handR1', 0.02, 0.018], ['wristL2', 'handL2', 0.02, 0.018], ['wristR2', 'handR2', 0.02, 0.018]]],
];

// n points spread over the bones. Point k is the k-th to be taken up: they are sorted so that any first few are spread over the whole body (a thin figure), the rest thickening it,
// and so that where there is a choice the core comes first. A point is a place on a bone (which, how far along, which way round and how far from the axis), so the same
// point follows the bone through the walk.
export class Human {
  constructor(n = 512) {
    this.n = n; const pts = [];
    ZONES.forEach(([name, share, bones], zi) => {
      const cnt = Math.max(bones.length, Math.round(share * n));
      for (let i = 0; i < cnt; i++) {
        const b = i % bones.length, j = Math.floor(i / bones.length), per = Math.ceil(cnt / bones.length);
        const u = (j * 0.6180339887 + 0.5 + 0.17 * b) % 1, ang = j * 2.399963 + b * 1.7, rad = 0.35 + 0.65 * Math.sqrt(hash(zi * 1000 + i));
        pts.push({ key: (j + 0.5) / per + zi * 1e-3, zone: zi, b, bone: bones[b], u, ang, rad });
      }
    });
    pts.sort((p, q) => p.key - q.key);
    while (pts.length < n) pts.push({ ...pts[pts.length % Math.max(1, pts.length)] });
    this.pts = pts.slice(0, n);
  }

  // the places of all n points for a skeleton, into out (3 numbers each; made if not given)
  points(J, out = new Float32Array(this.n * 3)) {
    const cache = new Map();
    const frame = (bone) => {
      let f = cache.get(bone); if (f) return f;
      const a = J[bone[0]], b = J[bone[1]]; let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const len = Math.hypot(dx, dy, dz) || 1e-6; dx /= len; dy /= len; dz /= len;
      // any two directions across the bone
      let px = 0, py = 0, pz = 1; if (Math.abs(dz) > 0.9) { px = 1; pz = 0; }
      let ux = dy * pz - dz * py, uy = dz * px - dx * pz, uz = dx * py - dy * px; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
      const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
      f = { a, b, ux, uy, uz, vx, vy, vz, ra: bone[2] * H, rb: bone[3] * H }; cache.set(bone, f); return f;
    };
    for (let k = 0; k < this.n; k++) {
      const p = this.pts[k], f = frame(p.bone), r = (f.ra + (f.rb - f.ra) * p.u) * p.rad, c = Math.cos(p.ang) * r, s = Math.sin(p.ang) * r;
      out[k * 3] = f.a[0] + (f.b[0] - f.a[0]) * p.u + f.ux * c + f.vx * s;
      out[k * 3 + 1] = f.a[1] + (f.b[1] - f.a[1]) * p.u + f.uy * c + f.vy * s;
      out[k * 3 + 2] = f.a[2] + (f.b[2] - f.a[2]) * p.u + f.uz * c + f.vz * s;
    }
    return out;
  }
}

// How well she is and how scattered, from her state: order 0..1 (how much her rooms are drawn to the figure) from her pleasure of the last minute or two, and
// diffusion 0..1 (how far they wander) from how little order there is and how frustrated she is. vigor and slump from her energy and hunger.
export function figureOf({ P = 0, frus = 0, energy = 0.6, hunger = 0 } = {}) {
  // her pleasure of the last half minute or so sat, in 75 hours of runs, between -0.15 and 0.19 (a tenth to nine tenths) when fed and -0.32 and 0.17 when hungry, round 0.02: so the gain
  // of 6 about 0.02 takes the fed range to order 0.1 - 0.9 and the hungry to the bottom, which is what is seen
  const order = clamp(0.5 + 0.5 * Math.tanh(6 * (P - 0.02)), 0, 1);
  const diffusion = clamp(0.1 + 0.65 * (1 - order) + 0.35 * clamp(frus, 0, 1), 0, 1);
  return { order, diffusion, vigor: clamp(0.25 + 0.75 * energy, 0, 1), slump: clamp(hunger, 0, 1) };
}

// a smooth wander for a slot at time t (seconds), each of its three coordinates a sum of two slow sines with periods of 8 to 40 seconds: nothing in it jumps from frame to frame
export function wander(seed, t) {
  const o = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    const w1 = 0.16 + 0.55 * hash(seed * 3 + a), w2 = 0.2 + 0.7 * hash(seed * 5 + a + 11), p1 = 6.283 * hash(seed * 7 + a), p2 = 6.283 * hash(seed * 11 + a + 3);
    o[a] = 0.6 * Math.sin(w1 * t + p1) + 0.4 * Math.sin(w2 * t + p2);
  }
  return o;
}
