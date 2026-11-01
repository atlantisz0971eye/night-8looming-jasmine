// A human figure as a template for her body to grow towards: a small skeleton (pelvis, spine, neck, head, two arms, two legs) that walks, and a fixed set of
// points spread along its bones, in the order in which a body fills out (thin everywhere first, thicker as there are more). Pure (no drawing, no three.js).
// What it is for: when she is well her rooms are drawn towards these points (a figure that walks, as she walks London); when she is not, they are not (web/bodymodel.js).
// The figure is chosen, not found: web/mapping.js names it as artistic. The skeleton is the usual one of pose models (pelvis, spine, shoulders, elbows, wrists,
// hips, knees, ankles) in a simple walk cycle of our own; nothing is taken from a library, so another source of a figure can replace this file.
export const H = 15;   // the height of the figure, in the building's units (the tower is 16 high)

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
function hash(i) { let x = (Math.imul(i + 1, 2654435761) >>> 0); x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; }

// The joints at a moment of the walk. phase: radians of the cycle; vigor 0..1 (how much stride and swing: little when she has no energy); slump 0..1 (the lean forward of the spine).
export function skeleton(phase = 0, { vigor = 1, slump = 0 } = {}) {
  const v = clamp(vigor, 0, 1), lean = 0.04 + 0.4 * clamp(slump, 0, 1), s = H;
  const J = {};
  const side = { L: -1, R: 1 };
  const legAngle = {}, kneeFlex = {};
  for (const k of ['L', 'R']) {
    const ph = phase + (k === 'R' ? Math.PI : 0), a = (0.12 + 0.4 * v) * Math.sin(ph);
    legAngle[k] = a; kneeFlex[k] = (0.1 + 0.8 * v) * (0.5 + 0.5 * Math.cos(ph + 0.9)) * (0.4 + 0.6 * (Math.sin(ph) > -0.3 ? 1 : 0.5));
  }
  J.pelvis = [0, 0.52 * s, 0];
  J.chest = [0, J.pelvis[1] + 0.2 * s * Math.cos(lean), 0.2 * s * Math.sin(lean)];
  J.neck = [0, J.chest[1] + 0.09 * s * Math.cos(lean + 0.15 * slump), J.chest[2] + 0.09 * s * Math.sin(lean + 0.15 * slump)];
  J.head = [0, J.neck[1] + 0.085 * s, J.neck[2] + 0.02 * s * (1 + slump)];
  for (const k of ['L', 'R']) {
    const x = side[k], ph = phase + (k === 'R' ? Math.PI : 0);
    J['hip' + k] = [x * 0.055 * s, J.pelvis[1] - 0.01 * s, 0];
    const a = legAngle[k], f = kneeFlex[k];
    J['knee' + k] = [x * 0.055 * s, J['hip' + k][1] - 0.24 * s * Math.cos(a), 0.24 * s * Math.sin(a)];
    const b = a - f;
    J['ankle' + k] = [x * 0.055 * s, J['knee' + k][1] - 0.24 * s * Math.cos(b), J['knee' + k][2] + 0.24 * s * Math.sin(b)];
    J['foot' + k] = [x * 0.055 * s, J['ankle' + k][1] - 0.02 * s, J['ankle' + k][2] + 0.06 * s * Math.cos(b * 0.5)];
    J['shoulder' + k] = [x * 0.115 * s, J.chest[1] - 0.02 * s, J.chest[2]];
    const sa = -(0.1 + 0.5 * v) * Math.sin(ph), ea = sa + (0.2 + 0.35 * v) * (0.6 + 0.4 * Math.sin(ph + 1.2));
    J['elbow' + k] = [x * 0.16 * s, J['shoulder' + k][1] - 0.17 * s * Math.cos(sa), J['shoulder' + k][2] + 0.17 * s * Math.sin(sa)];
    J['wrist' + k] = [x * 0.175 * s, J['elbow' + k][1] - 0.15 * s * Math.cos(ea), J['elbow' + k][2] + 0.15 * s * Math.sin(ea)];
    J['hand' + k] = [x * 0.18 * s, J['wrist' + k][1] - 0.05 * s * Math.cos(ea), J['wrist' + k][2] + 0.05 * s * Math.sin(ea)];
  }
  // the feet stay on the ground: the figure is lifted so that the lower of the two is at its sole
  const lift = -Math.min(J.footL[1], J.footR[1]);
  for (const key of Object.keys(J)) J[key][1] += lift;
  return J;
}

// the zones of the body: [name, share of the points, bones as [from joint, to joint, radius at the start, radius at the end] (in fractions of the height)], core first
export const ZONES = [
  ['torso', 0.26, [['pelvis', 'chest', 0.08, 0.085]]],
  ['head', 0.08, [['neck', 'head', 0.055, 0.065]]],
  ['neck', 0.02, [['chest', 'neck', 0.03, 0.028]]],
  ['shoulders', 0.04, [['shoulderL', 'shoulderR', 0.03, 0.03]]],
  ['hips', 0.04, [['hipL', 'hipR', 0.035, 0.035]]],
  ['thighs', 0.16, [['hipL', 'kneeL', 0.045, 0.035], ['hipR', 'kneeR', 0.045, 0.035]]],
  ['upper arms', 0.10, [['shoulderL', 'elbowL', 0.03, 0.025], ['shoulderR', 'elbowR', 0.03, 0.025]]],
  ['shins', 0.12, [['kneeL', 'ankleL', 0.035, 0.025], ['kneeR', 'ankleR', 0.035, 0.025]]],
  ['forearms', 0.08, [['elbowL', 'wristL', 0.025, 0.018], ['elbowR', 'wristR', 0.025, 0.018]]],
  ['feet', 0.06, [['ankleL', 'footL', 0.025, 0.02], ['ankleR', 'footR', 0.025, 0.02]]],
  ['hands', 0.04, [['wristL', 'handL', 0.02, 0.018], ['wristR', 'handR', 0.02, 0.018]]],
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
