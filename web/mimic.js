// The audience's arms, steadied, and the eyes that divide with their faces. Pure (no drawing, no camera): the camera layer (app/src/camera/camera.js) reads numbers, these make them calm.
// What is read from the camera, and all that is kept of it: for each person, where they stand across the picture and the direction of each upper arm and forearm. No picture.
//
//   Audience: people -> up to three slots; each slot has, for each arm, the direction of the upper arm and of the forearm, low-passed, and a weight that rises when someone is there
//   (an arm pair is budded) and falls when they have gone. Directions are unit vectors in the figure's frame: x to the viewer's right, y up, z towards the viewer.
//   EyeSwarm: how many eyes there are, and where each is in its dividing or its merging: one eye per face, a new one buds from the nearest eye, one that has lost its face is taken back.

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

// ---- the eyes
// faces: how many faces are seen now (0 gives one resting eye). Each eye: { id, x, scale, pinch, age, state: 'in' | 'on' | 'out', from } where x is its place in a row (units of eye widths from the middle),
// scale 0..1, pinch 0..1 (the squeeze of a dividing cell, for the drawing), from the eye that it budded from or that it is being taken back into.
export class EyeSwarm {
  constructor({ max = 6, spacing = 2.1, budSecs = 1.6, mergeSecs = 1.1, gap = 0.9 } = {}) {
    Object.assign(this, { max, spacing, budSecs, mergeSecs, gap }); this.t = 0; this.nextId = 1; this.lastBud = -1e9;
    this.eyes = [{ id: this.nextId++, x: 0, scale: 1, pinch: 0, age: 99, state: 'on', from: -1 }];
  }
  live() { return this.eyes.filter((e) => e.state !== 'out'); }
  target(faces) { return clamp(Math.round(Number.isFinite(faces) ? faces : 0), 1, this.max); }

  update(faces, dt) {
    dt = clamp(dt, 0, 0.25); this.t += dt; const want = this.target(faces);
    let live = this.live();
    // too few: one divides (at most one a gap); too many: the one at the end is taken back into its neighbour
    if (live.length < want && this.t - this.lastBud > this.gap) {
      const parent = live.reduce((a, b) => (b.x > a.x ? b : a), live[0]); this.lastBud = this.t;
      this.eyes.push({ id: this.nextId++, x: parent.x, scale: 0.25, pinch: 0, age: 0, state: 'in', from: parent.id }); parent.pinch = 0.001;
    } else if (live.length > want) {
      const e = live.filter((x) => x.state === 'on').pop(); if (e) { e.state = 'out'; e.age = 0; const near = live.filter((x) => x !== e).reduce((a, b) => (Math.abs(b.x - e.x) < Math.abs(a.x - e.x) ? b : a), live[0]); e.from = near.id; }
    }
    live = this.live();
    // the row, centred, in the order they are in now
    const order = [...live].sort((a, b) => a.x - b.x || a.id - b.id), slotX = (i) => (i - (order.length - 1) / 2) * this.spacing;
    order.forEach((e, i) => { e.tx = slotX(i); });
    for (const e of this.eyes) {
      e.age += dt;
      if (e.state === 'in') {
        const u = clamp(e.age / this.budSecs, 0, 1), s = u * u * (3 - 2 * u); e.scale = 0.25 + 0.75 * s; e.pinch = Math.sin(Math.PI * u);
        const p = this.eyes.find((q) => q.id === e.from); if (p && p.state !== 'out') p.pinch = Math.max(p.pinch, 0.8 * Math.sin(Math.PI * u));
        e.x += (e.tx - e.x) * ease(dt, 1.4 + 2 * u); if (u >= 1) { e.state = 'on'; e.pinch = 0; }
      } else if (e.state === 'on') { e.x += (e.tx - e.x) * ease(dt, 3); e.scale = 1; if (!this.eyes.some((q) => q.state === 'in' && q.from === e.id)) e.pinch *= Math.exp(-dt * 4); }
      else {   // out: towards the eye it is merging into, smaller
        const u = clamp(e.age / this.mergeSecs, 0, 1), p = this.eyes.find((q) => q.id === e.from && q.state !== 'out'); if (p) e.x += (p.x - e.x) * ease(dt, 4);
        e.scale = 1 - u * u * (3 - 2 * u); e.pinch = Math.sin(Math.PI * u) * 0.7; if (p) p.pinch = Math.max(p.pinch, 0.5 * Math.sin(Math.PI * u));
      }
    }
    this.eyes = this.eyes.filter((e) => !(e.state === 'out' && e.age >= this.mergeSecs));
    if (!this.eyes.length) this.eyes.push({ id: this.nextId++, x: 0, scale: 1, pinch: 0, age: 99, state: 'on', from: -1 });
  }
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

// the face landmarker's faces as gazes, left to right as seen in the mirror: [{ gx, gy, size }], gx and gy in -1..1 (gx to the right, gy up)
export function gazesFromFaces(faces) {
  return (faces || []).filter((f) => f && Number.isFinite(f.x) && Number.isFinite(f.y)).map((f) => ({ gx: (1 - f.x - 0.5) * 2, gy: -(f.y - 0.5) * 2, size: Number.isFinite(f.size) ? f.size : 0 })).sort((a, b) => a.gx - b.gx);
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
