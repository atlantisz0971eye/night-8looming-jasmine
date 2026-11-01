// The body as a living thing rather than a picture: the rooms and corridors keep their places (slots) from one moment to the next, so that a new concept
// GROWS (a room swells from nothing, a corridor reaches out from one room towards the other), a forgotten one shrinks away, and everything that moves
// does so smoothly. Pure: it takes her view (what the garden page holds: nodes with a position, strength and birth; associations) and gives arrays for the GPU.
// A view: { nodes: [{ id, pos: { x, y }, S, born }], edges: [{ a, b, age }] } (or edges as [a, b, age]).
import { layoutBuilding } from './body.js';
import { Human, skeleton, wander } from './human.js';
import { Audience, EyeSwarm } from './mimic.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);
function hash(i) { let x = (Math.imul(i + 1, 2654435761) >>> 0); x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; }

export class BodyModel {
  constructor({ roomCap = 512, edgeCap = 2048, height = 16, radius = 8.5, growSecs = 2.5, edgeGrowSecs = 2.2, dieSecs = 1.6, span = 6000 } = {}) {
    Object.assign(this, { roomCap, edgeCap, height, radius, growSecs, edgeGrowSecs, dieSecs, span });
    this.rooms = new Map(); this.edges = new Map(); this.freeRooms = []; this.freeEdges = []; this.maxRoom = 0; this.maxEdge = 0; this.first = true;
    this.norm = null; this.topY = 0;
    // the figure she may grow towards: order (0 = the building, 1 = a walking human) and diffusion (how far every room wanders), both smoothed here so that a change of mood is a slow morphing
    this.human = new Human(roomCap); this.hpts = new Float32Array(roomCap * 3); this.fig = { order: 0, diffusion: 0, vigor: 1, slump: 0, speed: 1.4 };
    this.h = 0; this.ord = 0; this.dif = 0; this.vig = 1; this.slp = 0; this.phase = 0; this.clock = 0; this.joints = null;
    // the audience: the arms of those in front of her (see mimic.js), how many faces there are (the eyes divide with them), and where the camera looks from (the figure turns to face the people)
    this.aud = new Audience(); this.eyes = new EyeSwarm(); this.people = []; this.faceCount = 0; this.viewYaw = 0; this.yaw = 0.95;
    // for the GPU, by slot
    this.rx = new Float32Array(roomCap); this.ry = new Float32Array(roomCap); this.rz = new Float32Array(roomCap); this.rsize = new Float32Array(roomCap);
    this.rS = new Float32Array(roomCap); this.rseed = new Float32Array(roomCap); this.rgrow = new Float32Array(roomCap);
    this.ea = new Int32Array(edgeCap).fill(-1); this.eb = new Int32Array(edgeCap).fill(-1); this.egrow = new Float32Array(edgeCap); this.eS = new Float32Array(edgeCap); this.eseed = new Float32Array(edgeCap); this.eage = new Float32Array(edgeCap);
  }

  // people: [{ cx, arms: { L: { up, fore, ok }, R: {...} } }] from the camera (mimic.js); faces: how many faces are seen
  setAudience(people, faces) { this.people = Array.isArray(people) ? people : []; this.faceCount = Number.isFinite(faces) ? faces : this.people.length; }

  // order, diffusion, vigor, slump (see figureOf in human.js) and speed (m/s of her walk); what is not given is kept
  setFigure(f) { for (const k of Object.keys(this.fig)) if (f && Number.isFinite(f[k])) this.fig[k] = f[k]; }

  // dt seconds since the last call. Brings her view in (new, kept, gone) and moves everything a step.
  update(view, dt) {
    dt = clamp(dt, 0, 0.25);
    const nodes = (view && view.nodes) || [];
    // where the middle and the size of her graph are, smoothed: the garden's layout drifts as she learns, and the building must not jump with it
    if (nodes.length) {
      const cx = nodes.reduce((s, n) => s + n.pos.x, 0) / nodes.length, cy = nodes.reduce((s, n) => s + n.pos.y, 0) / nodes.length, sc = Math.max(1e-6, ...nodes.map((n) => Math.hypot(n.pos.x - cx, n.pos.y - cy)));
      if (!this.norm) this.norm = { cx, cy, sc }; else { const k = ease(dt, 0.35); this.norm.cx += (cx - this.norm.cx) * k; this.norm.cy += (cy - this.norm.cy) * k; this.norm.sc += (sc - this.norm.sc) * k; }
    }
    const nm = this.norm || { cx: 0, cy: 0, sc: 1 }, maxBorn = Math.max(0, ...nodes.map((n) => n.born || 0)), span = Math.max(this.span, maxBorn);
    const lay = layoutBuilding(nodes.map((n) => ({ id: n.id, t: clamp((n.born || 0) / span, 0, 1), x: (n.pos.x - nm.cx) / nm.sc, y: (n.pos.y - nm.cy) / nm.sc, S: n.S ?? 0.5 })), { height: this.height, radius: this.radius });
    const seen = new Set();
    nodes.forEach((n, i) => {
      seen.add(n.id); const l = lay[i]; let r = this.rooms.get(n.id);
      if (!r) {
        if (!this.freeRooms.length && this.maxRoom >= this.roomCap) return;
        const slot = this.freeRooms.length ? this.freeRooms.pop() : this.maxRoom++;
        r = { slot, id: n.id, phase: this.first ? 'on' : 'in', grow: this.first ? 1 : 0 }; this.rooms.set(n.id, r);
        const o = this.ord * this.ord * (3 - 2 * this.ord);   // a new room appears where the body is, not where the building would be
        this.rx[slot] = l.x * (1 - o) + this.hpts[slot * 3] * o; this.ry[slot] = l.y * (1 - o) + this.hpts[slot * 3 + 1] * o; this.rz[slot] = l.z * (1 - o) + this.hpts[slot * 3 + 2] * o; this.rsize[slot] = l.size; this.rseed[slot] = hash(n.id);
      } else if (r.phase === 'out') r.phase = 'in';   // came back (the same id)
      r.tx = l.x; r.ty = l.y; r.tz = l.z; r.tsize = l.size; this.rS[r.slot] = n.S ?? 0.5;
    });
    for (const r of this.rooms.values()) if (!seen.has(r.id)) r.phase = 'out';
    // associations, only between rooms that exist
    const want = new Set();
    for (const e of (view && view.edges) || []) {
      const a = Array.isArray(e) ? e[0] : e.a, b = Array.isArray(e) ? e[1] : e.b, age = Array.isArray(e) ? e[2] : e.age, ra = this.rooms.get(a), rb = this.rooms.get(b);
      if (!ra || !rb || ra.phase === 'out' || rb.phase === 'out') continue;
      const key = a < b ? a + '-' + b : b + '-' + a; want.add(key); let ed = this.edges.get(key);
      if (!ed) {
        if (!this.freeEdges.length && this.maxEdge >= this.edgeCap) continue;
        const slot = this.freeEdges.length ? this.freeEdges.pop() : this.maxEdge++;
        ed = { slot, key, a: ra.slot, b: rb.slot, phase: this.first ? 'on' : 'in', grow: this.first ? 1 : 0 }; this.edges.set(key, ed);
        this.ea[slot] = ra.slot; this.eb[slot] = rb.slot; this.eseed[slot] = hash(a * 7 + b * 13);
      } else if (ed.phase === 'out') ed.phase = 'in';
      this.eage[ed.slot] = age || 0;
    }
    for (const ed of this.edges.values()) if (!want.has(ed.key)) ed.phase = 'out';
    if (nodes.length) this.first = false;
    this.step(dt);
  }

  step(dt) {
    // the figure: its walk (her pace, slower and weaker when she has no energy), and how much of her it is
    const f = this.fig; this.clock += dt;
    this.ord += (f.order - this.ord) * ease(dt, 0.4); this.dif += (f.diffusion - this.dif) * ease(dt, 0.4); this.vig += (f.vigor - this.vig) * ease(dt, 0.5); this.slp += (f.slump - this.slp) * ease(dt, 0.5);
    this.phase += dt * 0.9;   // the slow sway of arms at rest
    this.aud.update(this.people, dt); this.eyes.update(this.faceCount, dt);
    this.yaw += ((this.aud.count() > 0 ? this.viewYaw : 0.95) - this.yaw) * ease(dt, 1.5);   // with people there she faces them; alone she stands three-quarters on
    const h = this.ord * this.ord * (3 - 2 * this.ord); this.h = h;   // h: how much of her is the figure, for whatever draws the corridors (thin inside a body)
    if (h > 0.002) { this.joints = skeleton(this.phase, { vigor: this.vig, slump: this.slp, pairs: this.aud.pairs() }); this.human.points(this.joints, this.hpts); this.turn(this.yaw); }
    const sigma = 2.4 * this.dif, kp = ease(dt, 3.2 + 7 * h);
    for (const r of [...this.rooms.values()]) {
      const s = r.slot;
      const w = wander(s + 1, this.clock), hx = this.hpts[s * 3], hy = this.hpts[s * 3 + 1], hz = this.hpts[s * 3 + 2];
      const gx = (r.tx * (1 - h) + hx * h) + w[0] * sigma, gy = (r.ty * (1 - h) + hy * h) + w[1] * sigma, gz = (r.tz * (1 - h) + hz * h) + w[2] * sigma, gs = r.tsize * (1 - 0.5 * h);
      this.rx[s] += (gx - this.rx[s]) * kp; this.ry[s] += (gy - this.ry[s]) * kp; this.rz[s] += (gz - this.rz[s]) * kp; this.rsize[s] += (gs - this.rsize[s]) * kp;
      if (r.phase === 'in') { r.grow = Math.min(1, r.grow + dt / this.growSecs); if (r.grow >= 1) r.phase = 'on'; } else if (r.phase === 'out') { r.grow = Math.max(0, r.grow - dt / this.dieSecs); }
      this.rgrow[s] = r.grow * r.grow * (3 - 2 * r.grow);   // eased
      if (r.phase === 'out' && r.grow <= 0) { this.rooms.delete(r.id); this.freeRooms.push(s); this.rgrow[s] = 0; this.rsize[s] = 0; }
    }
    for (const ed of [...this.edges.values()]) {
      const s = ed.slot;
      if (ed.phase === 'in') { ed.grow = Math.min(1, ed.grow + dt / this.edgeGrowSecs); if (ed.grow >= 1) ed.phase = 'on'; } else if (ed.phase === 'out') ed.grow = Math.max(0, ed.grow - dt / this.dieSecs);
      // a corridor cannot be longer than its rooms are grown
      const ga = this.rgrow[ed.a], gb = this.rgrow[ed.b]; this.egrow[s] = ed.grow * ed.grow * (3 - 2 * ed.grow) * Math.min(1, Math.min(ga, gb) * 2);
      this.eS[s] = Math.min(this.rS[ed.a], this.rS[ed.b]);
      if (ed.phase === 'out' && ed.grow <= 0) { this.edges.delete(ed.key); this.freeEdges.push(s); this.egrow[s] = 0; this.ea[s] = -1; this.eb[s] = -1; }
    }
    let top = 0; for (const r of this.rooms.values()) top = Math.max(top, this.ry[r.slot] + this.rsize[r.slot]); this.topY += (top - this.topY) * ease(dt, 1.5);
  }

  // the figure is turned about the vertical, by yaw: three-quarters on when alone, so that its width shows to a camera that looks along the building's z; towards the camera when there are people
  turn(yaw = 0.95) {
    const c = Math.cos(yaw), s = Math.sin(yaw), p = this.hpts;
    for (let k = 0; k < this.roomCap; k++) { const x = p[k * 3], z = p[k * 3 + 2]; p[k * 3] = x * c + z * s; p[k * 3 + 2] = -x * s + z * c; }
  }

  counts() { return { rooms: this.rooms.size, edges: this.edges.size }; }
}

// the colour of what she is, low-passed, so that nothing the mind does in a moment makes the flesh twitch: every number moves towards its target with its own time constant (seconds)
export function smoothParams(prev, next, dt, tau = {}) {
  const out = prev ? { ...prev } : { ...next };
  for (const k of Object.keys(next)) {
    const v = next[k];
    if (Array.isArray(v)) out[k] = v.map((x, i) => (prev ? prev[k][i] + (x - prev[k][i]) * ease(dt, 1 / (tau[k] ?? 1.2)) : x));
    else if (typeof v === 'number') out[k] = prev && Number.isFinite(prev[k]) ? prev[k] + (v - prev[k]) * ease(dt, 1 / (tau[k] ?? 1.2)) : v;
    else out[k] = v;
  }
  return out;
}
