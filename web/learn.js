// Yasmine's small learning mind. Pure code, no network, no DOM, CPU only: it runs in the page, in node, or on any server.
//
// What it does, in the order it happens to a moment of her walk:
//   1. a Predictor guesses the next sensory features from the last ones; how wrong it was is her SURPRISE
//   2. a Growing Neural Gas (Fritzke, 1995) sorts the moment, together with the facts she knows about the place, into
//      concepts it grows itself: nodes are things she has come to think of, edges are the associations between them
//   3. a Knowledge store counts the facts she has been told, so she can be hungry for more
//   4. Dynamics turns how the learning is going into affect: valence is learning progress (the error is falling),
//      arousal is how big the surprise is, dominance is how well she is predicting; hunger is a stalled intake of facts
//   5. dream() makes things up from what she has learned (between two connected concepts), and learns a little from them
// The graph in (2) is also what the canvas draws, so the picture is the process, not a decoration about it.
// Valence as the rate of change of error follows the intrinsic-motivation literature (Schmidhuber's learning progress,
// Oudeyer and Kaplan; Joffily and Coricelli on valence and free energy). That is from memory: check before citing.

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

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

// ---------- text -> vector, with no model: hashed words and letter triples, so similar texts land near each other ----------
function fnv(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function normText(s) { return String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
export function hashVector(text, dim = 32) {
  const v = new Float64Array(dim), t = normText(text);
  if (!t) return v;
  for (const w of t.split(' ')) {
    if (w.length < 3) continue;
    v[fnv('w' + w) % dim] += 1;
    for (let i = 0; i + 3 <= w.length; i++) v[fnv('t' + w.slice(i, i + 3)) % dim] += 0.35;
  }
  let n = 0; for (let i = 0; i < dim; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1; for (let i = 0; i < dim; i++) v[i] /= n;
  return v;
}

// ---------- 1. prediction ----------
// A linear guess of the next features from the current ones, learned online (normalised least mean squares).
export class Predictor {
  constructor(dim, mu = 0.3) {
    this.dim = dim; this.mu = mu;
    this.W = Array.from({ length: dim }, () => new Float64Array(dim + 1)); // each row: weights and a bias
    this.last = null;
  }

  predict(x) { return this.W.map((row) => { let s = row[this.dim]; for (let i = 0; i < this.dim; i++) s += row[i] * x[i]; return s; }); }

  // call with each new moment: returns the error of the guess made from the previous moment (null the first time)
  observe(x) {
    let err = null;
    if (this.last) {
      const yhat = this.predict(this.last), e = x.map((v, i) => v - yhat[i]);
      let n2 = 1e-6; for (const v of this.last) n2 += v * v; n2 += 1;
      for (let r = 0; r < this.dim; r++) {
        const g = (this.mu * e[r]) / n2;
        for (let i = 0; i < this.dim; i++) this.W[r][i] += g * this.last[i];
        this.W[r][this.dim] += g;
      }
      err = Math.sqrt(e.reduce((s, v) => s + v * v, 0) / this.dim);
    }
    this.last = Float64Array.from(x);
    return err;
  }
}

// ---------- 2. concepts: a Growing Neural Gas ----------
const d2 = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return s; };

export class GNG {
  constructor(dim, o = {}) {
    this.dim = dim;
    this.o = { maxNodes: 160, epsB: 0.08, epsN: 0.01, maxAge: 40, lambda: 15, alpha: 0.5, beta: 0.995, ...o };
    this.nodes = []; this.edges = new Map(); this.count = 0; this.nextId = 1; this.random = rng(o.seed ?? 1);
  }

  static key(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
  node(id) { return this.nodes.find((n) => n.id === id); }
  neighbours(id) { const out = []; for (const e of this.edges.values()) if (e.a === id) out.push(e.b); else if (e.b === id) out.push(e.a); return out; }

  add(w, pos) {
    const n = { id: this.nextId++, w: Float64Array.from(w), err: 0, hits: 0, born: this.count, pos: pos || { x: (this.random() - 0.5) * 20, y: (this.random() - 0.5) * 20 }, v: { x: 0, y: 0 } };
    this.nodes.push(n); return n;
  }

  connect(a, b) { this.edges.set(GNG.key(a, b), { a: Math.min(a, b), b: Math.max(a, b), age: 0 }); }

  // one input. Returns { winner, quant (distance to the winner before it moved), inserted (node id or null), added }
  learn(x, rate = 1) {
    this.count++;
    if (this.nodes.length < 2) { const n = this.add(x); return { winner: n.id, quant: 0, inserted: n.id }; }
    let s1 = null, s2 = null, a = Infinity, b = Infinity;
    for (const n of this.nodes) { const d = d2(n.w, x); if (d < a) { b = a; s2 = s1; a = d; s1 = n; } else if (d < b) { b = d; s2 = n; } }
    const o = this.o;
    s1.err += a; s1.hits++;
    for (let i = 0; i < this.dim; i++) s1.w[i] += o.epsB * rate * (x[i] - s1.w[i]);
    for (const [k, e] of this.edges) {
      if (e.a === s1.id || e.b === s1.id) {
        e.age++;
        const other = this.node(e.a === s1.id ? e.b : e.a);
        if (other) for (let i = 0; i < this.dim; i++) other.w[i] += o.epsN * rate * (x[i] - other.w[i]);
      }
    }
    this.connect(s1.id, s2.id);
    for (const [k, e] of this.edges) if (e.age > o.maxAge) this.edges.delete(k);
    if (this.nodes.length > 2) {
      const linked = new Set(); for (const e of this.edges.values()) { linked.add(e.a); linked.add(e.b); }
      this.nodes = this.nodes.filter((n) => linked.has(n.id)); // a concept with no association left is forgotten
      if (this.nodes.length < 2) this.nodes = [s1, s2];
    }
    let inserted = null;
    if (this.count % o.lambda === 0 && this.nodes.length < o.maxNodes) {
      let q = this.nodes[0]; for (const n of this.nodes) if (n.err > q.err) q = n;
      let f = null; for (const id of this.neighbours(q.id)) { const n = this.node(id); if (n && (!f || n.err > f.err)) f = n; }
      if (f) {
        const r = this.add(q.w.map((v, i) => (v + f.w[i]) / 2), { x: (q.pos.x + f.pos.x) / 2 + (this.random() - 0.5), y: (q.pos.y + f.pos.y) / 2 + (this.random() - 0.5) });
        this.edges.delete(GNG.key(q.id, f.id)); this.connect(q.id, r.id); this.connect(r.id, f.id);
        q.err *= o.alpha; f.err *= o.alpha; r.err = q.err; inserted = r.id;
      }
    }
    for (const n of this.nodes) n.err *= o.beta;
    return { winner: s1.id, quant: Math.sqrt(a), inserted };
  }

  // the nearest node and its distance
  nearest(x) { let best = null, bd = Infinity; for (const n of this.nodes) { const d = d2(n.w, x); if (d < bd) { bd = d; best = n; } } return best ? { node: best, dist: Math.sqrt(bd) } : null; }

  // mean distance from the inputs to their nearest node: how well the concepts cover what she has met
  quantisation(samples) { if (!this.nodes.length || !samples.length) return 0; return samples.reduce((s, x) => s + this.nearest(x).dist, 0) / samples.length; }

  // Spring layout on the canvas, so the picture settles into a map of the graph: edges pull, nodes push apart.
  layout(iterations = 3, { rest = 9, push = 60, damp = 0.6 } = {}) {
    for (let it = 0; it < iterations; it++) {
      for (const n of this.nodes) { n.f = { x: 0, y: 0 }; }
      for (let i = 0; i < this.nodes.length; i++) for (let j = i + 1; j < this.nodes.length; j++) {
        const A = this.nodes[i], B = this.nodes[j];
        let dx = A.pos.x - B.pos.x, dy = A.pos.y - B.pos.y, r2 = dx * dx + dy * dy;
        if (r2 < 1e-6) { dx = this.random() - 0.5; dy = this.random() - 0.5; r2 = dx * dx + dy * dy + 1e-3; }
        if (r2 > 900) continue;
        const f = push / r2, r = Math.sqrt(r2);
        A.f.x += (dx / r) * f; A.f.y += (dy / r) * f; B.f.x -= (dx / r) * f; B.f.y -= (dy / r) * f;
      }
      for (const e of this.edges.values()) {
        const A = this.node(e.a), B = this.node(e.b); if (!A || !B) continue;
        const dx = B.pos.x - A.pos.x, dy = B.pos.y - A.pos.y, r = Math.hypot(dx, dy) || 1e-3, f = 0.15 * (r - rest);
        A.f.x += (dx / r) * f; A.f.y += (dy / r) * f; B.f.x -= (dx / r) * f; B.f.y -= (dy / r) * f;
      }
      for (const n of this.nodes) {
        n.v.x = (n.v.x + n.f.x) * damp; n.v.y = (n.v.y + n.f.y) * damp;
        n.pos.x += clamp(n.v.x, -3, 3); n.pos.y += clamp(n.v.y, -3, 3);
      }
    }
  }

  // Something she makes up: a point between two concepts that are linked, as she might imagine a place she has not
  // seen from two she knows. Returns the vector, where it sits on the canvas, and what it was made from.
  imagine(random = this.random) {
    const es = [...this.edges.values()].filter((e) => e.age < this.o.maxAge);
    if (!es.length) return null;
    const e = es[Math.floor(random() * es.length)], A = this.node(e.a), B = this.node(e.b);
    if (!A || !B) return null;
    const t = 0.25 + 0.5 * random();
    return { vec: A.w.map((v, i) => v + (B.w[i] - v) * t), pos: { x: A.pos.x + (B.pos.x - A.pos.x) * t, y: A.pos.y + (B.pos.y - A.pos.y) * t }, from: [A.id, B.id], t, provenance: 'inferred' };
  }
}

// ---------- 3. what she has been told ----------
export class Knowledge {
  constructor() { this.items = []; this.seen = new Set(); this.byPlace = new Map(); }

  // facts: array of strings. Returns the weighted number of new ones (what she gained) and which were new.
  add(place, facts, t = 0, source = 'told') {
    let gain = 0; const fresh = [];
    for (const f of facts || []) {
      const key = normText(f).slice(0, 160); if (key.length < 12 || this.seen.has(key)) continue;
      this.seen.add(key);
      const item = { id: this.items.length + 1, place, text: f, t, source, vec: hashVector(f) };
      this.items.push(item); fresh.push(item);
      if (!this.byPlace.has(place)) this.byPlace.set(place, []);
      this.byPlace.get(place).push(item);
      gain += Math.log1p(Math.min(f.length, 600) / 80); // a longer fact is worth more, with diminishing returns
    }
    return { gain, fresh };
  }

  // how much she knows about a place, 0 to 1, with diminishing returns
  depth(place) { const n = (this.byPlace.get(place) || []).length; return clamp(Math.log1p(n) / Math.log1p(8), 0, 1); }
  total() { return this.items.length; }
}

// ---------- 4. how the learning is going, as affect ----------
export class Dynamics {
  constructor(p = {}) {
    this.p = { fast: 0.2, slow: 0.03, gainTarget: 0.05, gainAlpha: 0.02, ...p };
    this.fast = null; this.slow = null; this.mean = null; this.var = 0.01; this.gain = 0.05; this.n = 0;
  }

  // err: how wrong she was (any positive number); gain: facts learned this moment
  update(err, gain = 0) {
    const { fast, slow, gainAlpha } = this.p;
    if (this.fast === null) { this.fast = this.slow = this.mean = err; }
    const d = err - this.mean; this.mean += 0.02 * d; this.var = 0.98 * (this.var + 0.02 * d * d);
    const z = (err - this.mean) / (Math.sqrt(this.var) + 1e-3);
    this.fast += fast * (err - this.fast); this.slow += slow * (err - this.slow);
    this.gain += gainAlpha * (gain - this.gain); this.n++;
    const progress = (this.slow - this.fast) / (this.slow + 1e-6);          // positive while the error is falling
    return {
      P: Math.round(Math.tanh(3 * progress) * 1000) / 1000,                  // valence: learning progress
      A: Math.round(Math.tanh(z / 2) * 1000) / 1000,                         // arousal: how large the surprise is
      D: Math.round(Math.tanh(1 - this.fast / (this.mean + 1e-6)) * 1000) / 1000, // dominance: predicting better than usual
      hunger: Math.round(clamp(1 - this.gain / this.p.gainTarget, 0, 1) * 1000) / 1000,
      surprise: err, progress,
    };
  }
}

// ---------- the whole mind ----------
export class Mind {
  constructor({ featureDim = 10, factDim = 32, factWeight = 0.6, seed = 1, gng = {} } = {}) {
    this.fd = featureDim; this.kd = factDim; this.factWeight = factWeight;
    this.predictor = new Predictor(featureDim);
    this.gng = new GNG(featureDim + factDim, { seed, ...gng });
    this.knowledge = new Knowledge();
    this.dynamics = new Dynamics();
    this.placeVec = new Float64Array(factDim); this.recent = []; this.t = 0;
    this.err = 0.1; this.state = { P: 0, A: 0, D: 0, hunger: 0 };
  }

  // One moment. features: array in 0..1 (length featureDim). place: { name, facts: [string] } (facts she can be told here).
  perceive(features, place = {}, t = this.t + 10) {
    this.t = t;
    let gain = 0, fresh = [];
    if (place.clear) this.placeVec = new Float64Array(this.kd); // nowhere she has been told about
    if (place.name && place.facts) {
      const r = this.knowledge.add(place.name, place.facts, t); gain = r.gain; fresh = r.fresh;
      const all = this.knowledge.byPlace.get(place.name) || [];
      if (all.length) { const v = new Float64Array(this.kd); for (const it of all) for (let i = 0; i < this.kd; i++) v[i] += it.vec[i]; let n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1; for (let i = 0; i < this.kd; i++) v[i] /= n; this.placeVec = v; }
    }
    const predErr = this.predictor.observe(features);
    const x = [...features, ...Array.from(this.placeVec, (v) => v * this.factWeight)];
    const l = this.gng.learn(x);
    this.recent.push(x); if (this.recent.length > 300) this.recent.shift();
    this.gng.layout(2);
    // surprise: the prediction miss and the distance from anything she already has a concept for
    const err = predErr === null ? this.err : Math.sqrt((predErr * predErr + l.quant * l.quant) / 2);
    this.err = err;
    this.state = this.dynamics.update(err, gain);
    return { ...this.state, predErr, quant: l.quant, inserted: l.inserted, winner: l.winner, gain, fresh, nodes: this.gng.nodes.length, edges: this.gng.edges.size, known: this.knowledge.total() };
  }

  // Dreaming: she imagines a few things from her concepts and learns from them gently (replay). Returns what she imagined.
  dream(n = 3, random = Math.random) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const im = this.gng.imagine(random); if (!im) break;
      this.gng.learn(im.vec, 0.3);
      const near = this.gng.nearest(im.vec);
      out.push({ ...im, nearest: near ? near.node.id : null });
    }
    return out;
  }
}
