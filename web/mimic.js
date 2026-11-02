// The audience's arms, steadied. Pure (no drawing, no camera): the camera layer (app/src/camera/camera.js) reads numbers, these make them calm.
// What is read from the camera, and all that is kept of it: for each person, where they stand across the picture and the direction of each upper arm and forearm. No picture.
//
//   Audience: people -> up to three slots; each slot has, for each arm, the direction of the upper arm and of the forearm, low-passed, and a weight that rises when someone is there
//   (an arm pair is budded) and falls when they have gone. Directions are unit vectors in the figure's frame: x to the viewer's right, y up, z towards the viewer.

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : [0, -1, 0]; };
const okVec = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const IDLE = { up: [0.2, -1, 0.05], fore: [0.1, -1, 0.35] };

export class Audience {
  constructor({ slots = 3, hold = 1.5, rate = 7, bud = 1.1 } = {}) {
    this.n = slots; this.hold = hold; this.rate = rate; this.bud = bud; this.t = 0;
    this.slots = Array.from({ length: slots }, () => ({ active: false, w: 0, cx: 0.5, seen: -1e9, L: { up: [...IDLE.up], fore: [...IDLE.fore], live: 0 }, R: { up: [...IDLE.up], fore: [...IDLE.fore], live: 0 } }));
    this.slots.forEach((s) => { s.L.up[0] *= -1; s.L.fore[0] *= -1; });
  }

  // people: [{ cx, arms: { L: { up, fore, ok }, R: { up, fore, ok } } }], cx 0..1 across the (mirrored) picture
  update(people, dt) {
    dt = clamp(dt, 0, 0.25); this.t += dt;
    const taken = new Set(), list = (people || []).filter((p) => p && Number.isFinite(p.cx)).sort((a, b) => a.cx - b.cx).slice(0, this.n);
    // each person keeps their slot: the nearest active one within a quarter of the picture, else a free one (then the oldest)
    for (const p of list) {
      let best = -1, bd = 0.25;
      this.slots.forEach((s, i) => { if (s.active && !taken.has(i) && Math.abs(s.cx - p.cx) < bd) { bd = Math.abs(s.cx - p.cx); best = i; } });
      if (best < 0) { best = this.slots.findIndex((s, i) => !s.active && !taken.has(i)); if (best < 0) best = this.slots.reduce((m, s, i) => (!taken.has(i) && s.seen < this.slots[m].seen ? i : m), this.slots.findIndex((_, i) => !taken.has(i))); }
      if (best < 0) continue;
      taken.add(best); const s = this.slots[best]; s.active = true; s.seen = this.t; s.cx += (p.cx - s.cx) * ease(dt, 4);
      for (const side of ['L', 'R']) {
        const a = p.arms && p.arms[side], d = s[side];
        if (a && a.ok !== false && okVec(a.up) && okVec(a.fore)) { const k = ease(dt, this.rate); d.up = unit(d.up.map((v, i) => v + (a.up[i] - v) * k)); d.fore = unit(d.fore.map((v, i) => v + (a.fore[i] - v) * k)); d.live += (1 - d.live) * ease(dt, 4); }
        else d.live += (0 - d.live) * ease(dt, 2);   // an arm that is not seen (out of the picture) is let go towards rest
      }
    }
    for (const [i, s] of this.slots.entries()) {
      if (s.active && !taken.has(i) && this.t - s.seen > this.hold) s.active = false;
      s.w += ((s.active ? 1 : 0) - s.w) * ease(dt, 1 / this.bud * 2.2); if (s.w < 1e-3 && !s.active) s.w = 0;
      for (const side of ['L', 'R']) { const d = s[side]; if (!taken.has(i)) d.live += (0 - d.live) * ease(dt, 2); if (!s.active || d.live < 0.5) { const side1 = side === 'L' ? -1 : 1, k = ease(dt, 1.2); d.up = unit(d.up.map((v, j) => v + ((j === 0 ? IDLE.up[0] * side1 : IDLE.up[j]) - v) * k * (1 - d.live))); d.fore = unit(d.fore.map((v, j) => v + ((j === 0 ? IDLE.fore[0] * side1 : IDLE.fore[j]) - v) * k * (1 - d.live))); } }
    }
  }

  count() { return this.slots.filter((s) => s.active).length; }
  // for the skeleton: one pair of arms per slot, with its weight and the live share of each arm (0 = at rest, 1 = following a person)
  pairs() { return this.slots.map((s) => ({ w: s.w, L: { up: s.L.up, fore: s.L.fore, live: s.L.live }, R: { up: s.R.up, fore: s.R.fore, live: s.R.live } })); }
}

// ---- from the camera's numbers to people
// poses: MediaPipe's pose landmarks, one list of 33 per person, x and y across and down the picture (0..1), z depth (roughly the scale of x, smaller is nearer the camera), visibility 0..1.
// Mirrored, as in a mirror: the person's left arm is on the left. Gives [{ cx, arms: { L: { up, fore, ok }, R } }] with unit directions in the figure's frame (x to the viewer's right,
// y up, z towards the viewer). An arm is ok when its three points are seen well enough. aspect: the picture's width over its height.
const POSE = { shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16] };
export function peopleFromPose(poses, { aspect = 4 / 3, minVis = 0.5 } = {}) {
  const out = [];
  for (const lm of poses || []) {
    if (!Array.isArray(lm) || lm.length < 17) continue;
    const sl = lm[POSE.shoulder[0]], sr = lm[POSE.shoulder[1]]; if (!sl || !sr || !(sl.visibility >= minVis) || !(sr.visibility >= minVis)) continue;
    const dir = (a, b) => unit([-(b.x - a.x) * aspect, -(b.y - a.y), -(b.z - a.z) * aspect * 0.7]);
    const arm = (i) => {
      const s = lm[POSE.shoulder[i]], e = lm[POSE.elbow[i]], w = lm[POSE.wrist[i]];
      if (![s, e, w].every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)) || !(Math.min(s.visibility, e.visibility, w.visibility) >= minVis)) return { ok: false };
      const z = (p) => (Number.isFinite(p.z) ? p : { ...p, z: 0 });
      return { up: dir(z(s), z(e)), fore: dir(z(e), z(w)), ok: true };
    };
    out.push({ cx: 1 - (sl.x + sr.x) / 2, arms: { L: arm(0), R: arm(1) } });
  }
  return out;
}

// a stand-in for the camera, for trying it with a mouse: n people side by side, each with the left arm pointing to the mouse and the right arm hanging. mouse: { x, y } 0..1 across the window
export function fakePeople(n, mouse) {
  const m = mouse || { x: 0.5, y: 0.5 }, people = [];
  for (let i = 0; i < Math.max(0, Math.min(3, n)); i++) {
    const cx = (i + 1) / (Math.max(1, n) + 1), toward = unit([(m.x - cx) * 2, (0.4 - m.y) * 2.2, 0.35]), fore = unit([toward[0] * 1.1, toward[1] * 0.8 + 0.1, toward[2]]);
    people.push({ cx, arms: { L: { up: toward, fore, ok: true }, R: { up: [0.12, -1, 0.05], fore: [0.1, -1, 0.1], ok: true } } });
  }
  return people;
}
