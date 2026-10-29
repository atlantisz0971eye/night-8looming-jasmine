// Offline test of web/learn.js. Run: node scripts/test_learn.mjs
import assert from 'assert';
import { rng, hashVector, normText, Predictor, GNG, Knowledge, Dynamics, Mind } from '../web/learn.js';

const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const gauss = (r) => { let u = 0, v = 0; while (!u) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.28318 * v); };

// ---- text vectors
const v1 = hashVector('A Grade II listed Victorian public house on Acton High Street'), v2 = hashVector('Victorian pub on the High Street in Acton'), v3 = hashVector('A species of orchid found in Brazilian rainforests');
assert(Math.abs(Math.sqrt(dot(v1, v1)) - 1) < 1e-9, 'unit length');
assert(dot(v1, v2) > dot(v1, v3) + 0.2, 'similar texts are nearer: ' + dot(v1, v2).toFixed(2) + ' vs ' + dot(v1, v3).toFixed(2));
assert.deepStrictEqual(Array.from(hashVector('same')), Array.from(hashVector('same')), 'deterministic');
assert(hashVector('').every((x) => x === 0) && normText('  Café  Rocket! ') === 'cafe rocket');

// ---- predictor learns a drifting signal
const r = rng(3); const A = [[0.9, 0.1], [-0.1, 0.9]];
const p = new Predictor(2); let x = [0.5, 0.2]; const errs = [];
for (let i = 0; i < 600; i++) { const e = p.observe(x); if (e !== null) errs.push(e); x = [A[0][0] * x[0] + A[0][1] * x[1] + 0.3 + (r() - 0.5) * 0.01, A[1][0] * x[0] + A[1][1] * x[1] + 0.3 + (r() - 0.5) * 0.01]; }
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
assert(mean(errs.slice(-100)) < mean(errs.slice(0, 50)) * 0.2, 'prediction error falls as it learns');

// ---- the gas grows concepts for what it meets
const g = new GNG(2, { seed: 4, maxNodes: 60, lambda: 10 });
const centres = [[0, 0], [10, 0], [5, 9]]; const rr = rng(8); const samples = [];
for (let i = 0; i < 3000; i++) { const c = centres[i % 3]; const s = [c[0] + gauss(rr) * 0.5, c[1] + gauss(rr) * 0.5]; samples.push(s); g.learn(s); }
assert(g.nodes.length >= 3 && g.nodes.length <= 60, 'it grew a handful of nodes: ' + g.nodes.length);
for (const c of centres) assert(g.nearest(c).dist < 1.5, 'there is a concept near each cluster ' + c);
assert(g.quantisation(samples.slice(-300)) < 1.2, 'quantisation error is small: ' + g.quantisation(samples.slice(-300)).toFixed(2));
assert(g.edges.size >= 2 && [...g.edges.values()].every((e) => g.node(e.a) && g.node(e.b)), 'edges join existing nodes');
const small = new GNG(2, { seed: 1, maxNodes: 8, lambda: 5 }); for (let i = 0; i < 500; i++) small.learn([rr() * 20, rr() * 20]); assert(small.nodes.length <= 8, 'the node limit holds');
// a new regime makes new concepts
const before = g.nodes.length; for (let i = 0; i < 600; i++) g.learn([-15 + gauss(rr) * 0.4, 15 + gauss(rr) * 0.4]);
assert(g.nearest([-15, 15]).dist < 2 && g.nodes.length > before - 5, 'something new gets a concept of its own');

// ---- layout: the graph settles on the canvas without piling up
g.layout(80);
assert(g.nodes.every((n) => Number.isFinite(n.pos.x) && Number.isFinite(n.pos.y)));
let minD = Infinity; for (let i = 0; i < g.nodes.length; i++) for (let j = i + 1; j < g.nodes.length; j++) minD = Math.min(minD, Math.hypot(g.nodes[i].pos.x - g.nodes[j].pos.x, g.nodes[i].pos.y - g.nodes[j].pos.y));
assert(minD > 0.5, 'nodes do not sit on top of each other: ' + minD.toFixed(2));

// ---- imagining: between two linked concepts
const im = g.imagine(rng(2)); assert(im && im.provenance === 'inferred' && im.t >= 0.25 && im.t <= 0.75);
const [a, b] = im.from.map((id) => g.node(id)); for (let i = 0; i < 2; i++) assert(im.vec[i] >= Math.min(a.w[i], b.w[i]) - 1e-9 && im.vec[i] <= Math.max(a.w[i], b.w[i]) + 1e-9, 'it lies between its parents');
assert.strictEqual(new GNG(2).imagine(), null, 'nothing to imagine from nothing');

// ---- knowledge: only new facts count
const k = new Knowledge();
const r1 = k.add('The Rocket', ['A Victorian public house on Acton High Street, built in 1890.', 'Opening hours: 12:00-23:00 every day.']);
assert(r1.fresh.length === 2 && r1.gain > 0);
const r2 = k.add('The Rocket', ['A Victorian public house on Acton High Street, built in 1890.']);
assert(r2.fresh.length === 0 && r2.gain === 0, 'the same fact twice is nothing new');
assert(k.depth('The Rocket') > 0 && k.depth('Nowhere') === 0);
k.add('The Rocket', Array.from({ length: 12 }, (_, i) => `A distinct fact number ${i} about this place and its history of trading`));
assert(k.depth('The Rocket') === 1 && k.total() >= 14, 'depth saturates');
assert(k.add('x', ['short']).fresh.length === 0, 'scraps are ignored');

// ---- affect from the learning dynamics
const falling = new Dynamics(); let s;
for (let i = 0; i < 120; i++) s = falling.update(1 * Math.exp(-i / 25) + 0.05, 0.06);
assert(s.P > 0.05, 'error falling is pleasure: ' + s.P);
const rising = new Dynamics(); for (let i = 0; i < 120; i++) s = rising.update(0.2 + i * 0.01, 0.06);
assert(s.P < -0.05, 'error rising is displeasure: ' + s.P);
const calm = new Dynamics(); for (let i = 0; i < 200; i++) calm.update(0.2 + (i % 2) * 0.01, 0.06); const spike = calm.update(1.5, 0.06);
assert(spike.A > 0.7 && calm.update(0.2, 0.06).A < spike.A, 'a surprise is arousal: ' + spike.A);
const starved = new Dynamics(); for (let i = 0; i < 400; i++) s = starved.update(0.2, 0);
assert(s.hunger > 0.9, 'no new facts for a long time is hunger: ' + s.hunger);
const fed = new Dynamics(); for (let i = 0; i < 400; i++) s = fed.update(0.2, 0.3);
assert(s.hunger < 0.05, 'a steady intake is not');
for (const v of [spike.P, spike.A, spike.D, spike.hunger]) assert(v >= -1 && v <= 1);

// ---- the whole mind on a stream with three regimes
const mind = new Mind({ seed: 5 }); const rs = rng(11); const regimes = [0.2, 0.7, 0.45];
const log = [];
for (let t = 0; t < 1500; t++) {
  const reg = Math.floor(t / 500), base = regimes[reg];
  const f = Array.from({ length: 10 }, (_, i) => clamp01(base + (i % 3) * 0.05 + (rs() - 0.5) * 0.04));
  const place = { name: 'Regime ' + reg, facts: t % 250 === 0 ? [`Fact about regime ${reg} number ${t}: a longer sentence so that it counts as one`] : [] };
  log.push(mind.perceive(f, place, t * 10));
}
function clamp01(x) { return Math.min(1, Math.max(0, x)); }
const sw = log.slice(500, 520), settled = log.slice(900, 1000), early = log.slice(0, 20);
assert(mean(sw.map((l) => l.surprise)) > mean(settled.map((l) => l.surprise)) * 2, 'a new regime is a surprise, then it is learned: ' + mean(sw.map((l) => l.surprise)).toFixed(3) + ' vs ' + mean(settled.map((l) => l.surprise)).toFixed(3));
assert(log[1499].nodes > 3 && log[1499].nodes < 160, 'concepts were formed: ' + log[1499].nodes);
assert(mean(log.slice(1100, 1300).map((l) => l.P)) >= mean(sw.map((l) => l.P)) - 1e-9, 'it feels better once it has learned');
assert(log.some((l) => l.fresh.length) && log[1499].known >= 6, 'facts were gained');
const dreams = mind.dream(4, rng(1)); assert(dreams.length === 4 && dreams.every((d) => d.provenance === 'inferred'), 'it dreams, and what it dreams is marked inferred');
assert(mind.gng.nodes.every((n) => n.w.every(Number.isFinite)), 'no NaNs after dreaming');
console.log('learn: all checks passed');
