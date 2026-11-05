// Offline test of web/learn.js. Run: node scripts/test_learn.mjs
import assert from 'assert';
import { rng, hashVector, normText, dedupeKey, otherScript, Predictor, GNG, Knowledge, Dynamics, Mind as Adapting } from '../web/learn.js';
// the five laws before adaptation (hedonic) are tested without it; the adaptation has its own checks at the end
class NewMind extends Adapting { constructor(o = {}) { super({ ...o, params: { hedonic: 0, ...(o.params || {}) } }); } }
// the checks up to the one on what hunger does are of the first mind (learning progress as feeling, no hunger effects on recall): the new laws are switched off for them
const FIRST = { foodAffect: 0, entropyRecall: 0, buff: 0, frustration: 0, arousalMemory: 0 };
class Mind extends NewMind { constructor(o = {}) { super({ ...o, params: { ...FIRST, ...(o.params || {}) } }); } }

const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const gauss = (r) => { let u = 0, v = 0; while (!u) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.28318 * v); };

// ---- text vectors
const v1 = hashVector('A Grade II listed Victorian public house on Acton High Street'), v2 = hashVector('Victorian pub on the High Street in Acton'), v3 = hashVector('A species of orchid found in Brazilian rainforests');
assert(Math.abs(Math.sqrt(dot(v1, v1)) - 1) < 1e-9, 'unit length');
assert(dot(v1, v2) > dot(v1, v3) + 0.2, 'similar texts are nearer: ' + dot(v1, v2).toFixed(2) + ' vs ' + dot(v1, v3).toFixed(2));
assert.deepStrictEqual(Array.from(hashVector('same')), Array.from(hashVector('same')), 'deterministic');
assert(hashVector('').every((x) => x === 0) && normText('  Café  Rocket! ') === 'cafe rocket');
// the encoder is script-independent, and for Latin letters it is exactly what it was (every English number of the earlier runs stands)
{
  const fnv = (x) => { let h = 2166136261; for (let i = 0; i < x.length; i++) { h ^= x.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const oldHash = (text, dim = 32) => { const v = new Float64Array(dim), t = normText(text); if (!t) return v; for (const w of t.split(' ')) { if (w.length < 3) continue; v[fnv('w' + w) % dim] += 1; for (let i = 0; i + 3 <= w.length; i++) v[fnv('t' + w.slice(i, i + 3)) % dim] += 0.35; } let n = 0; for (let i = 0; i < dim; i++) n += v[i] * v[i]; n = Math.sqrt(n) || 1; for (let i = 0; i < dim; i++) v[i] /= n; return v; };
  for (const t of ['A Grade II listed Victorian public house on Acton High Street', 'Café Rocket: crème brûlée, naïve façade, Zürich — Ångström', '', '  ', '12 34 5', 'Tokyo (東京) is the capital']) {
    const o = oldHash(t.replace(/[^\u0000-\u024f\s\p{P}\p{N}\p{S}]/gu, ' ')), nw = hashVector(t.replace(/[^\u0000-\u024f\s\p{P}\p{N}\p{S}]/gu, ' '));
    assert.deepStrictEqual(Array.from(nw), Array.from(o), 'Latin text is encoded as before: ' + t);
  }
  assert.deepStrictEqual(otherScript('A Grade II listed Victorian pub, Café, Zürich'), [], 'no other script in Latin text');
  const norm = (v) => Math.abs(Array.from(v).reduce((s, x) => s + x * x, 0) - 1) < 1e-9;
  const jp = hashVector('東京は日本の首都である。人口は約1400万人で、世界最大級の都市圏を形成している。'), jp2 = hashVector('東京は日本の首都であり、世界最大級の都市圏である。'), jp3 = hashVector('大阪は関西地方の中心都市で、食文化で知られている。');
  const cos = (a, b) => Array.from(a).reduce((s, x, i) => s + x * b[i], 0);
  assert(norm(jp) && norm(jp2), 'Japanese is encoded (it used to be all zeros)');
  assert(cos(jp, jp2) > cos(jp, jp3), 'two sentences about the same city are nearer than one about another: ' + cos(jp, jp2).toFixed(2) + ' vs ' + cos(jp, jp3).toFixed(2));
  for (const t of ['Москва — столица России и крупнейший город страны.', 'Η Αθήνα είναι η πρωτεύουσα της Ελλάδας και η μεγαλύτερη πόλη της.', 'القاهرة هي عاصمة مصر وأكبر مدنها.', '서울은 대한민국의 수도이자 최대 도시이다.', 'दिल्ली भारत की राजधानी है और एक बड़ा शहर है।', 'กรุงเทพมหานครเป็นเมืองหลวงของประเทศไทย', 'ירושלים היא עיר הבירה של ישראל']) assert(norm(hashVector(t)), 'encoded: ' + t);
  { const ru = hashVector('Москва — столица России и крупнейший город страны.'), ru2 = hashVector('Москва является столицей России и крупнейшим городом страны.'), ru3 = hashVector('Санкт-Петербург основан Петром Первым на берегу Невы.'), en = hashVector('Moscow is the capital of Russia and the largest city of the country.');
    assert(cos(ru, ru2) > cos(ru, ru3) && cos(ru, ru2) > cos(ru, en) + 0.2, 'within a script, a rewording is near; across scripts the same fact is no nearer than an unrelated one (no cross-lingual alignment): ' + [cos(ru, ru2), cos(ru, ru3), cos(ru, en)].map((x) => x.toFixed(2))); }
  assert(Array.from(hashVector('Tokyo 東京 is the capital of Japan')).some((x) => x > 0) && !Array.from(hashVector('Tokyo is the capital of Japan')).every((x, i) => x === hashVector('Tokyo 東京 is the capital of Japan')[i]), 'a mixed text carries both');
  assert(dedupeKey('東京は日本の首都である。') !== dedupeKey('大阪は関西地方の中心都市である。') && dedupeKey('東京は日本の首都である。') === dedupeKey('東京は日本の首都である。') && dedupeKey('Café Rocket!') === 'cafe rocket' && dedupeKey('東京は日本の首都である。').length >= 12, 'facts in another script are told apart (they used to all read as the same empty fact)');
  const kn = new Knowledge(); kn.add('place', ['東京は日本の首都である。人口は約1400万人である。', '大阪は関西地方の中心都市で、食文化で知られている。'], 1, 'wikipedia');
  assert(kn.items.length === 2, 'both Japanese facts are kept: ' + kn.items.length);
}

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
console.log('  energy after the barren stream:', mind.energy.toFixed(2), 'hunger', mind.state.hunger);
assert(mind.dream(3, rng(1)).tired === true || mind.energy >= mind.p.eMin, 'too tired to dream when out of energy');
mind.energy = 0.8;
const dreams = mind.dream(4, rng(1)); assert(dreams.length >= 3 && dreams.every((d) => d.provenance === 'inferred'), 'it dreams, and what it dreams is marked inferred');
assert(mind.gng.nodes.every((n) => n.w.every(Number.isFinite)), 'no NaNs after dreaming');

// ---- forgetting, recall and energy: the loop
function stream(mi, n, f, facts = () => [], place = 'P') { for (let i = 0; i < n; i++) mi.perceive(f(i), { name: place, facts: facts(i) }, (mi.count + 1) * 10); }
const sig = (c) => (i) => Array.from({ length: 10 }, (_, k) => clamp01(c + (k % 3) * 0.04 + (rs() - 0.5) * 0.02));
// time weakens a concept, and what was reinforced weakens more slowly
const fa = new Mind({ seed: 2 }); stream(fa, 80, sig(0.3)); const [na1, na2] = fa.gng.nodes;
na1.S = 0.9; na1.reinf = 0; na2.S = 0.9; na2.reinf = 8;
for (let i = 0; i < 300; i++) fa.forget(-1);
const A1 = fa.gng.node(na1.id), A2 = fa.gng.node(na2.id);
assert((A1 ? A1.S : 0) < 0.9 * 0.7, 'a concept that is not met fades: 0.90 -> ' + (A1 ? A1.S.toFixed(2) : 'gone'));
assert(A2 && A2.S > (A1 ? A1.S : 0) + 0.1, 'a reinforced concept fades more slowly: ' + (A2 ? A2.S.toFixed(2) : 'gone'));
// the weakest are forgotten for good, and the graph stays whole
const fb = new Mind({ seed: 3, params: { tau0: 40 } }); stream(fb, 80, sig(0.2)); const n0 = fb.gng.nodes.length; stream(fb, 400, sig(0.9));
assert(fb.forgotTotal > 0, 'concepts were forgotten: ' + fb.forgotTotal);
assert(fb.gng.nodes.every((n) => n.w.every(Number.isFinite)) && [...fb.gng.edges.values()].every((e) => fb.gng.node(e.a) && fb.gng.node(e.b)), 'no dangling edges after forgetting');
// massed repetition teaches less than spaced repetition
const massed = new Mind({ seed: 4 }), spaced = new Mind({ seed: 4 });
const noise = () => Array.from({ length: 10 }, () => rs());
stream(massed, 12, sig(0.4)); for (let r = 0; r < 12; r++) { stream(spaced, 1, sig(0.4)); stream(spaced, 40, noise); }
const best = (mi) => Math.max(...mi.gng.nodes.filter((n) => d2v(n.w.slice(0, 10), sig(0.4)(0)) < 0.2).map((n) => n.S), 0);
function d2v(a, b) { return a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0); }
assert(best(spaced) >= best(massed), 'spaced meetings strengthen at least as much as massed ones: ' + best(spaced).toFixed(2) + ' vs ' + best(massed).toFixed(2));
// recall: the cue picks near concepts, strengthens them, costs energy, and is refused when too tired
const rc = new Mind({ seed: 5 }); stream(rc, 150, (i) => sig(i % 2 ? 0.2 : 0.8)(i));
const cue = [...sig(0.8)(0), ...new Array(32).fill(0)]; rc.energy = 0.7; const eBefore = rc.energy;
const got = rc.recall(cue, { k: 2, random: rng(1) });
assert(got.items.length === 2 && rc.energy < eBefore, 'recall returns concepts and spends energy');
const nearIds = new Set(rc.gng.nodes.filter((n) => d2v(n.w.slice(0, 10), sig(0.8)(0)) < d2v(n.w.slice(0, 10), sig(0.2)(0))).map((n) => n.id));
assert(got.items.every((it) => nearIds.has(it.id)), 'the cue brings back what resembles it');
const nd = rc.gng.node(got.items[0].id); const S1 = nd.S; rc.energy = 0.7; rc.recall(cue, { k: 1, random: () => 0 }); assert(rc.gng.nodes.some((n) => n.recalls > 0), 'recalled concepts are counted');
rc.energy = 0.01; assert(rc.recall(cue).tired === true, 'too tired to recall');
// rumination rises when attention is narrow, falls when it is wide
const na = new Mind({ seed: 6 }), wide = new Mind({ seed: 6 }); stream(na, 200, (i) => sig(0.1 + (i % 10) * 0.08)(i)); stream(wide, 200, (i) => sig(0.1 + (i % 10) * 0.08)(i));
na.p.recallTemp = 0.01; wide.p.recallTemp = 5; const cue2 = [...sig(0.5)(0), ...new Array(32).fill(0)];
for (let i = 0; i < 60; i++) { na.energy = 0.9; wide.energy = 0.9; na.recall(cue2, { k: 1, random: rng(i + 1) }); wide.recall(cue2, { k: 1, random: rng(i + 100) }); }
assert(na.rumination() > wide.rumination(), 'a narrow attention ruminates: ' + na.rumination() + ' vs ' + wide.rumination());
// energy: facts feed it, a barren stream starves it, hunger follows
const rich = new Mind({ seed: 7 }), poor = new Mind({ seed: 7 });
stream(rich, 200, sig(0.5), (i) => [`A fact number ${i} about this place, long enough to count as one in the store`]); stream(poor, 200, sig(0.5));
assert(rich.energy > poor.energy + 0.2 && poor.state.hunger > rich.state.hunger, 'facts are food: ' + rich.energy.toFixed(2) + ' vs ' + poor.energy.toFixed(2) + ', hunger ' + poor.state.hunger);
// a slow mood next to the fast feeling
const mm = new Mind({ seed: 8 }); let hi = 0; stream(mm, 300, (i) => sig(i < 150 ? 0.2 : 0.9)(i)); assert(mm.state.mood && Math.abs(mm.state.mood.P) <= 1);
// save and load: the same mind comes back
const sv = new Mind({ seed: 9 }); stream(sv, 200, sig(0.5), (i) => (i % 20 === 0 ? [`Remembered fact ${i}: something long enough to be kept in the knowledge store`] : [])); sv.recall(cue, { k: 2, random: rng(3) });
const copy = Mind.fromJSON(JSON.parse(JSON.stringify(sv.toJSON())));
assert(copy.gng.nodes.length === sv.gng.nodes.length && copy.knowledge.total() === sv.knowledge.total() && Math.abs(copy.energy - sv.energy) < 1e-12, 'the same size after a round trip');
const probe = sig(0.5)(0), a1 = sv.perceive(probe, { name: 'P', facts: [] }, 99999), a2 = copy.perceive(probe, { name: 'P', facts: [] }, 99999);
assert(Math.abs(a1.surprise - a2.surprise) < 1e-9 && a1.winner === a2.winner, 'and it reacts the same way');
// the mind's clock and the gas's clock drift apart when she dreams a lot: strength must stay in range all the same
const dr = new Mind({ seed: 12 }); const rd = rng(21);
for (let i = 0; i < 2500; i++) { dr.perceive(sig(0.2 + 0.6 * ((i >> 6) % 2))(i), { name: 'P' + ((i >> 5) % 7), facts: i % 4 === 0 ? [`Fact ${i} about this place with enough words to count as a fact`] : [] }, i * 10); dr.energy = Math.max(dr.energy, 0.5); if (i % 20 === 0) dr.dream(3, rd); if (i % 5 === 0) dr.recall(dr.recent[dr.recent.length - 1], { k: 1, random: rd }); }
assert(dr.gng.count > dr.count + 100, 'the two clocks have drifted apart: ' + dr.gng.count + ' vs ' + dr.count);
assert(dr.gng.nodes.every((n) => n.S >= 0 && n.S <= 1 && n.reinf >= 0 && Number.isFinite(n.S + n.reinf + n.heat)), 'strength, reinforcement and heat stay in range');
const old = JSON.parse(JSON.stringify(dr.toJSON())); old.gng.nodes[0].S = 1e22; old.gng.nodes[1].reinf = -5000; old.gng.nodes[2].S = null;
const fixed = Mind.fromJSON(old); assert(fixed.gng.nodes.every((n) => n.S >= 0 && n.S <= 1 && n.reinf >= 0), 'an old, corrupted save is brought back into range');

// ---- what hunger does to her mind (the new laws; the first mind above is all three switched off)
{
  const mk = (e) => { const m = new NewMind({ seed: 21 }); m.energy = e; return m; };
  const cell = (expect, got, e) => { const m = mk(e); return m.appraise(got ? 0.8 : 0, expect, m.hungerNow()); };
  const yy = cell(1, 1, 0.1), yn = cell(1, 0, 0.1), ny = cell(0, 1, 0.1), nn = cell(0, 0, 0.1), nnFed = cell(0, 0, 0.9);
  assert(ny.P > yy.P && yy.P > 0, 'delight at what she did not expect beats content at what she did: ' + ny.P + ' ' + yy.P);
  assert(yn.P < nn.P && nn.P < 0 && yn.P < -0.5, 'expecting food and not getting it is the sharpest pain, worse than dull: ' + yn.P + ' ' + nn.P);
  assert(nnFed.P === 0, 'fed and nothing happening is neutral, not sad: ' + nnFed.P);
  assert(ny.A > yy.A && yn.A > nn.A && ny.A > nnFed.A, 'a surprise is arousal');
  assert(ny.ecstasy > 0 && yy.ecstasy === 0 && cell(0, 1, 0.9).ecstasy === 0, 'only food she did not expect, while hungry, is ecstasy');
  const b = mk(0.1); b.appraise(0.8, 0, b.hungerNow()); assert(b.aff.buff > 0.4, 'ecstasy leaves a buff: ' + b.aff.buff);
  const buffed = b.aff.buff; for (let i = 0; i < 200; i++) b.appraise(0, 0, 0); assert(b.aff.buff < 0.01 && buffed > b.aff.buff, 'the buff fades');
  // she judges food by what she was told to expect; without being told, by what she was given a moment ago
  const g = mk(0.1); g.appraise(0.8, undefined, 0.8); assert(g.appraise(0.8, undefined, 0.8).P < 0.8 && g.lastGot === 1, 'with no word of what to expect she expects what she just got');
  // the old feeling is still there to be read, and is the same as before when the new one is off
  const a = new NewMind({ seed: 22 }), f = new Mind({ seed: 22 }); let oa, of;
  for (let i = 0; i < 200; i++) { const x = sig(0.2 + 0.6 * ((i >> 5) % 2))(i); oa = a.perceive(x, { name: 'Q', facts: i % 9 === 0 ? [`Another fact ${i} with enough words in it to count`] : [] }, (i + 1) * 10); of = f.perceive(x, { name: 'Q', facts: i % 9 === 0 ? [`Another fact ${i} with enough words in it to count`] : [] }, (i + 1) * 10); }
  assert(Number.isFinite(oa.P_old) && Number.isFinite(oa.mood_old.P) && of.P === of.P_old && of.mood.P === of.mood_old.P, 'the old appraisal is recorded, and is the feeling when the new one is off');
  // energy: in the new mind learning progress no longer feeds her, only facts do
  const e0 = new NewMind({ seed: 23 }); const before = e0.energy; const o1 = e0.perceive(sig(0.5)(0), { name: 'Z', facts: [] }, 10); assert(Math.abs(e0.energy - (before - e0.p.eBase)) < 1e-12, 'no facts, no progress income: ' + (e0.energy - before));
  // recall: scattered when hungry, and she can still recall when empty
  const train = (M) => { const m = new M({ seed: 5 }); stream(m, 150, (i) => sig(i % 2 ? 0.2 : 0.8)(i)); return m; };
  const spread = (e) => { const m = train(NewMind), ids = new Set(); for (let i = 0; i < 80; i++) { m.energy = e; const r = m.recall([...sig(0.8)(0), ...new Array(32).fill(0)], { k: 1, random: rng(i + 7) }); for (const it of r.items) ids.add(it.id); } return ids.size; };
  assert(spread(0.05) > spread(0.9), 'hungry recall wanders over more of what she knows: ' + spread(0.05) + ' vs ' + spread(0.9));
  const em = train(NewMind); em.energy = 0; assert(em.recall([...sig(0.8)(0), ...new Array(32).fill(0)], { k: 2, random: rng(3) }).tired === false, 'empty, she still recalls');
  const em0 = train(Mind); em0.energy = 0; assert(em0.recall([...sig(0.8)(0), ...new Array(32).fill(0)], { k: 2, random: rng(3) }).tired === true, 'in the first mind she did not');
  // the cost of recalling falls as she gets hungrier, so the last flash cannot be what finishes her off
  const cost = (e, M) => { const m = train(M); m.energy = e; const before = m.energy; m.recall([...sig(0.8)(0), ...new Array(32).fill(0)], { k: 2, random: rng(9) }); return before - m.energy; };
  assert(cost(0.9, NewMind) > 0.019 && cost(0.3, NewMind) < cost(0.9, NewMind) * 0.6 && cost(0.0, NewMind) === 0, 'recalling costs less the hungrier she is: ' + [0.9, 0.3, 0].map((e) => cost(e, NewMind).toFixed(4)));
  assert(Math.abs(cost(0.3, Mind) - 0.02) < 1e-9, 'and the full price in the first mind');
  // forgetting: faster when hungry
  const wear = (e, M) => { const m = train(M); for (let i = 0; i < 400; i++) { m.energy = e; m.forget(); } return m.gng.nodes.reduce((s, n) => s + n.S, 0); };
  assert(wear(0, NewMind) < wear(0.9, NewMind) - 0.5, 'memories wear faster when hungry: ' + wear(0, NewMind).toFixed(2) + ' vs ' + wear(0.9, NewMind).toFixed(2));
  assert(Math.abs(wear(0, Mind) - wear(0.9, Mind)) < 1e-9, 'and not at all in the first mind');
  // save and load keep the feelings about food
  const sv = new NewMind({ seed: 24 }); sv.energy = 0.1; sv.appraise(0.8, 0, sv.hungerNow()); const rl = NewMind.fromJSON(JSON.parse(JSON.stringify(sv.toJSON())));
  assert(rl.aff.buff === sv.aff.buff && rl.aff.acc === sv.aff.acc && rl.lastGot === 1, 'the buff and how well she predicts food survive a save');
}

// ---- searching hurts more the longer it goes (frustration), the strongly felt is kept longer, and the training signal is a difference of potentials
{
  const mk = (e = 0.1) => { const m = new NewMind({ seed: 31 }); m.energy = e; return m; };
  const m = mk(); const first = m.appraise(0, 0, m.hungerNow()); let last;
  for (let i = 0; i < 200; i++) last = m.appraise(0, 0, m.hungerNow());
  assert(m.aff.frus > 0.4 && m.aff.frus <= 1 && last.P < first.P - 0.2 && last.A > first.A && last.D < first.D, 'a long search builds frustration, which hurts more, wakes her, and takes away her sense of control: frus ' + m.aff.frus.toFixed(2) + ' P ' + first.P + ' -> ' + last.P);
  assert(last.mood.P < -0.1, 'and the mood sinks with it: ' + last.mood.P);
  const dis = mk(); const d0 = dis.aff.frus; dis.appraise(0, 1, dis.hungerNow()); assert(dis.aff.frus - d0 >= dis.p.fJump, 'expecting food and finding none adds a jump of frustration');
  const fed = mk(); fed.aff.frus = 0.8; const eased = fed.appraise(0.8, 0, fed.hungerNow()); const fresh = mk().appraise(0.8, 0, 0.83);
  assert(fed.aff.frus < 0.8 * 0.81 && eased.ecstasy > fresh.ecstasy + 0.2, 'food eases it, and the more there was, the greater the joy: ' + eased.ecstasy.toFixed(2) + ' vs ' + fresh.ecstasy.toFixed(2));
  const off = new NewMind({ seed: 31, params: { frustration: 0 } }); off.energy = 0.1; for (let i = 0; i < 200; i++) off.appraise(0, 0, off.hungerNow()); assert.strictEqual(off.aff.frus, 0, 'frustration is switched off by 0');
  // the training signal: over any stretch it adds up to rewardScale x (the change in need), so being hungry earns nothing
  const rm = new NewMind({ seed: 32 }); const rr = rng(5); let sum = 0, p0 = rm.aff.phi, n = 0;
  for (let i = 0; i < 600; i++) { const o = rm.perceive(sig(0.4)(i), { name: 'R', facts: (i % 90 < 6 && rr() < 0.9) ? [`Reward fact ${i} written with enough words to be counted as one`] : [] }, (i + 1) * 10, { expect: i % 90 === 0 ? 1 : 0 }); sum += o.reward; n++; }
  const want = rm.p.rewardScale * (rm.aff.phi - p0);
  assert(Math.abs(sum - want) < n * 1e-4 + 1e-6 && Number.isFinite(sum), 'rewards telescope: sum ' + sum.toFixed(3) + ' vs ' + want.toFixed(3));
  assert(rm.aff.phi <= 0 && rm.aff.phi >= -2 && Math.abs(rm.aff.phi + rm.hungerNow() + rm.aff.frus) < 1e-9, 'the potential is minus (hunger + frustration)');
  // arousal makes memories last
  const train = (M) => { const mm = new M({ seed: 5 }); stream(mm, 150, (i) => sig(i % 2 ? 0.2 : 0.8)(i)); return mm; };
  const wear = (tag, M) => { const mm = train(M); for (const nd of mm.gng.nodes) nd.tag = tag; for (let i = 0; i < 400; i++) { mm.energy = 0.9; mm.forget(); } return mm.gng.nodes.reduce((t, nd) => t + nd.S, 0); };
  assert(wear(1, NewMind) > wear(0, NewMind) + 0.5, 'what was felt strongly is forgotten more slowly: ' + wear(1, NewMind).toFixed(2) + ' vs ' + wear(0, NewMind).toFixed(2));
  assert(Math.abs(wear(1, Mind) - wear(0, Mind)) < 1e-9, 'and not in the first mind');
  // save, load, and the health check
  const sv = mk(); for (let i = 0; i < 50; i++) sv.appraise(0, 0, sv.hungerNow()); const rl = NewMind.fromJSON(JSON.parse(JSON.stringify(sv.toJSON())));
  assert(Math.abs(rl.aff.frus - sv.aff.frus) < 1e-12 && Math.abs(rl.aff.phi - sv.aff.phi) < 1e-12, 'frustration and the potential survive a save');
  const { checkMind } = await import('../web/health.js'); sv.aff.frus = 5; sv.aff.phi = NaN;
  assert(checkMind(sv).fixed >= 2 && sv.aff.frus === 1 && Number.isFinite(sv.aff.phi), 'the health check repairs them');
}

// ---- the light of the room (a chosen law, off by default)
{
  const mk = (amb) => { const m = new NewMind({ seed: 41, params: { ambient: amb } }); m.energy = 0.5; return m; };
  const bright = mk(1).appraise(0, 0, 0.2, 3), dark = mk(1).appraise(0, 0, 0.2, -3), none = mk(1).appraise(0, 0, 0.2, 0);
  assert(bright.P > dark.P + 0.3 && Math.abs(bright.P - none.P - 0.25) < 1e-3, 'a room brighter than usual lifts the pleasure, a darker one lowers it, by at most ambientGain: ' + bright.P + ' ' + dark.P);
  assert(mk(0).appraise(0, 0, 0.2, 3).P === mk(0).appraise(0, 0, 0.2, -3).P, 'and with the law off the light does nothing');
  assert(Number.isFinite(mk(1).appraise(0, 0, 0.2, NaN).P) && Number.isFinite(mk(1).appraise(0, 0, 0.2).P), 'not a number, or no word of the light, is nothing');
}
// ---- adaptation: the pleasure of the moment against the level she has grown used to (hedonic)
{
  const mk = (par = {}) => { const m = new Adapting({ seed: 51, params: { hedonic: 1, ...par } }); m.energy = 0.1; return m; };
  const off = mk({ hedonic: 0 }), on = mk();
  let lo = 0, ln = 0; for (let i = 0; i < 1500; i++) { lo = off.appraise(0, 0, off.hungerNow()); ln = on.appraise(0, 0, on.hungerNow()); }
  assert(lo.P_raw === lo.P && ln.P_raw === lo.P_raw, 'with the law off the felt pleasure is the raw one: ' + lo.P);
  assert(ln.P > lo.P + 0.3 && ln.P < 0, 'a famine of an hour and more is felt less and less, though not forgotten: raw ' + lo.P + ' felt ' + ln.P);
  assert(on.aff.base < -0.5, 'the level she is used to follows it down: ' + on.aff.base);
  // after the famine, food she did not expect is a greater joy than it is to one who was never starved
  const fed = new Adapting({ seed: 52, params: { hedonic: 1 } }); fed.energy = 0.1; const fresh = new Adapting({ seed: 52, params: { hedonic: 1 } }); fresh.energy = 0.1;
  for (let i = 0; i < 1500; i++) fed.appraise(0, 0, fed.hungerNow());
  const jf = fed.appraise(0.8, 0, fed.hungerNow()), jn = fresh.appraise(0.8, 0, fresh.hungerNow());
  assert(jf.P >= jn.P, 'the same meal after a famine is felt at least as high: ' + jf.P + ' vs ' + jn.P);
  // and a long plenty makes a missed meal a loss that stands out
  const plenty = mk(); plenty.energy = 0.9; for (let i = 0; i < 1500; i++) plenty.appraise(0.8, 1, 0);
  const miss = plenty.appraise(0, 1, 0), miss0 = mk(); miss0.energy = 0.9; const m0 = miss0.appraise(0, 1, 0);
  assert(miss.P < m0.P - 0.1, 'after a long plenty a missed meal hurts more: ' + miss.P + ' vs ' + m0.P);
  // it survives a save
  const rl = Adapting.fromJSON(JSON.parse(JSON.stringify(on.toJSON()))); assert(Math.abs(rl.aff.base - on.aff.base) < 1e-9, 'the level she is used to survives a save');
  assert(Number.isFinite(on.appraise(0, 0, 1).P), 'and it stays a number');
}
// ---- curiosity: learning itself pleases, a plateau bores
{
  const mk = (par) => { const m = new Adapting({ seed: 53, params: { hedonic: 0, curiosity: 1, ...par } }); m.energy = 0.9; return m; };
  const on = mk({}), off = mk({ curiosity: 0 });
  const up = on.appraise(0, 0, 0, 0, 0.8).P - off.appraise(0, 0, 0, 0, 0.8).P, dn = mk({}).appraise(0, 0, 0, 0, -0.8).P - mk({ curiosity: 0 }).appraise(0, 0, 0, 0, -0.8).P;
  assert(Math.abs(up - 0.4) < 2e-3 && Math.abs(dn + 0.4) < 2e-3, 'fast learning lifts what she feels by curGain x the progress, going backwards lowers it: ' + up + ' ' + dn);
  assert(mk({}).appraise(0, 0, 0).P === mk({ curiosity: 0 }).appraise(0, 0, 0).P && Number.isFinite(mk({}).appraise(0, 0, 0, 0, NaN).P), 'with no word of progress it does nothing, and not a number is nothing');
}
  // dreamBouts: asleep and dreaming is a pleasure, and it costs energy
  {
    const mk = (on) => { const m = new NewMind({ seed: 43, params: { dreamBouts: on } }); m.energy = 0.9; return m; };
    const f = new Array(10).fill(0.5), a = mk(1), b = mk(1), off = mk(0);
    const ra = a.perceive(f, {}, undefined, { expect: 0, dreaming: true }), rb = b.perceive(f, {}, undefined, { expect: 0 }), ro = off.perceive(f, {}, undefined, { expect: 0, dreaming: true });
    assert(Math.abs(ra.P - rb.P - a.p.dreamJoy) < 1e-3, 'dreaming adds dreamJoy to her pleasure: ' + ra.P + ' ' + rb.P);
    assert(Math.abs(rb.energy - ra.energy - a.p.dreamCost) < 2e-3, 'and costs dreamCost: ' + ra.energy + ' ' + rb.energy);
    assert(Math.abs(ro.P - rb.P) < 1e-3, 'the law off, dreaming changes nothing');
  }
console.log('learn: all checks passed');
