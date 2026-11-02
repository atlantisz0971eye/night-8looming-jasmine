// Offline test of the health check, the scouting walk and the supervisor's checks. Run: node scripts/test_supervisor.mjs
import assert from 'assert';
import { Mind, MIND_PARAMS } from '../web/learn.js';
import { checkMind } from '../web/health.js';
import { DIALS, MAX_CHANGES, BAND, limits, parseAdvice, vet, applyChanges, summarize, promptFor, SYSTEM } from '../web/supervisor.js';
import { Session, START } from '../web/session.js';
import { distanceM } from '../web/heat.js';
import { destination } from '../web/guide.js';

// ---- health: a broken number is pulled back, counted and named
const m = new Mind({ seed: 2 });
for (let i = 0; i < 40; i++) m.perceive(Array.from({ length: 10 }, (_, k) => ((i * 7 + k) % 10) / 10), {}, i * 10);
assert(checkMind(m, { deep: true }).fixed === 0, 'a healthy mind has nothing to fix');
const n0 = m.gng.nodes[0]; n0.S = 1e30; n0.reinf = -5; n0.heat = NaN; n0.w[3] = Infinity; m.energy = 7;
const h = checkMind(m, { deep: true });
assert(h.fixed >= 5 && h.issues.length >= 4, 'five faults found: ' + JSON.stringify(h));
assert(n0.S === 1 && n0.reinf === 0 && n0.heat === 0 && n0.w[3] === 0 && m.energy === 1, 'and each pulled back into range');

// a concept met thousands of times is not a fault: its reinforcement stops at its ceiling by itself
const m2 = new Mind({ seed: 3 });
for (let i = 0; i < 4000; i++) { m2.perceive(Array(10).fill(0.4 + (i % 3) * 0.001), {}, i * 10); if (i % 7 === 0) m2.recall(m2.recent[m2.recent.length - 1], { k: 2 }); m2.energy = 1; }
assert(Math.max(...m2.gng.nodes.map((n) => n.reinf)) <= 50 && checkMind(m2).fixed === 0, 'reinforcement is bounded at the source, so the health check stays quiet');

// ---- the supervisor's answer is read carefully
assert(!parseAdvice('hello').ok && !parseAdvice('{bad json}').ok && !parseAdvice(null).ok, 'unreadable answers give ok:false and never throw');
const good = parseAdvice('```json\n{"diagnosis":"  she  forgets too fast ","concerns":["a"],"proposals":[{"dial":"tau0","value":900,"reason":"keep more"},{"dial":"energyGain","value":9},{"dial":"recallTemp","value":"x"}]}\n```');
assert(good.ok && good.diagnosis === 'she forgets too fast' && good.proposals.length === 3, 'a fenced answer is read');

// ---- what passes: known dials, in range, within 20%, three at most
const params = { ...MIND_PARAMS };
const v = vet(good.proposals, params);
assert(v.length === 1 && v[0].dial === 'tau0' && Math.abs(v[0].to - 600) < 1e-6 && v[0].clamped, 'tau0 500 -> asked 900 -> let through as 600 (+20%): ' + JSON.stringify(v));
assert(vet([{ dial: 'eFact', value: 0.1 }, { dial: 'eBase', value: 0 }, { dial: 'factWeight', value: 2 }], params).length === 0, 'the energy economy is not a dial');
assert(vet([{ dial: 'recallTemp', value: 0.15 }], params).length === 0, 'asking for what it already is changes nothing');
const many = Object.keys(DIALS).map((k) => ({ dial: k, value: params[k] * 1.1, reason: 'r' }));
assert(vet(many, params).length === MAX_CHANGES, 'at most three at a time');
const edge = { ...params, pruneBelow: 0.075 };
assert(vet([{ dial: 'pruneBelow', value: 0.5 }], edge)[0].to === 0.08, 'and never past twice where it started (0.04 -> 0.08): ' + vet([{ dial: 'pruneBelow', value: 0.5 }], edge)[0].to);
// twenty per cent at a time must not add up to a dial pinned at the end of its range: it stops at BAND times where it began, either way
for (const k of Object.keys(DIALS)) {
  const [lo, hi] = limits(k), q = { ...params };
  for (let i = 0; i < 40; i++) { const r = vet([{ dial: k, value: 1e9, reason: 'up' }], q); if (r.length) applyChanges(q, r); }
  assert(Math.abs(q[k] - hi) < 1e-3 + hi * 1e-3 && hi <= params[k] * BAND + 1e-9, k + ' stops at its upper limit ' + hi + ': ' + q[k]);
  for (let i = 0; i < 80; i++) { const r = vet([{ dial: k, value: -1e9, reason: 'down' }], q); if (r.length) applyChanges(q, r); }
  assert(Math.abs(q[k] - lo) < 1e-3 + lo * 1e-3 && lo >= params[k] / BAND - 1e-9, k + ' stops at its lower limit ' + lo + ': ' + q[k]);
}
const p2 = { ...params }; applyChanges(p2, v); assert(p2.tau0 === 600 && p2.recallTemp === params.recallTemp, 'applying changes only those');
// every dial has a sane default inside its own range
for (const [k, [lo, hi]] of Object.entries(DIALS)) assert(params[k] >= lo && params[k] <= hi, k + ' default is inside its range');

// ---- what the model is shown: numbers only, no names and no positions
const pois = [{ name: 'The Rocket', class: 'pub', lat: 51.511, lon: -0.2446 }, { name: 'Local Museum', class: 'museum', lat: 51.514, lon: -0.24 }];
const io = { pois: async () => pois, knowledge: async () => ({ places: [] }) };
const s = new Session({ seed: 4, io });
for (let i = 0; i < 80; i++) await s.step();
const inp = s.evaluationInput(40);
assert(inp.latest.windows === 40 && inp.previous.windows === 40, 'two stretches');
assert(!/Rocket|Museum|"lat"|"lon"|51\.5|-0\.24/.test(promptFor(inp)), 'no place names or coordinates in the prompt');
assert(s.rows[79].p_tau0 === 500 && s.rows[79].dist_home_m >= 0 && s.rows[79].mode === 'local' && s.rows[79].health_fixes === 0, 'rows carry the dials, distance and mode');
assert(summarize(s.rows, 0, 0) === null, 'an empty stretch is null');
// `forgot` is the number forgotten in that one window, so a stretch adds them up (it was once read as a running total, which showed zero)
const fr = [0, 2, 0, 1, 0].map((forgot, i) => ({ ...s.rows[0], t: i * 10, forgot, known: 0, recalls: 0, health_fixes: 0 }));
assert(summarize(fr, 0, 5).forgotten_in_stretch === 3, 'forgotten in a stretch is the sum over its windows: ' + summarize(fr, 0, 5).forgotten_in_stretch);

// ---- reports and changes are kept, and survive a save
s.recordReport({ n: s.n, mode: 'apply', diagnosis: 'd', applied: [{ dial: 'tau0', from: 500, to: 600, reason: 'x' }] });
s.mind.p.tau0 = 600;
const back = Session.fromJSON(JSON.parse(JSON.stringify(s.toJSON())), io);
assert(back.mind.p.tau0 === 600 && back.reports.length === 1 && back.paramLog.length === 1 && back.series.length === s.series.length, 'dials, reports and the curve come back');

// ---- hunger sends her looking, and she goes towards the hot spot, not just anywhere
// a hot cluster 3 km east of home; nothing near home
const far = destination(START, 90, 3000);
const cluster = ['museum', 'pub', 'theatre', 'castle', 'art_gallery', 'cinema'].map((c, i) => ({ name: 'Far ' + c, class: c, lat: far.lat + i * 0.0003, lon: far.lon + i * 0.0003 }));
let asked = 0;
const io2 = { pois: async (pos) => { asked++; return cluster.filter((p) => distanceM(pos.lat, pos.lon, p.lat, p.lon) < 1200); }, knowledge: async () => ({ places: [] }) };
const t = new Session({ seed: 9, io: io2, radius: 0 });
let went = false;
for (let i = 0; i < 400 && !went; i++) { await t.step(); if (t.walker.target && t.walker.target.far) went = true; }
assert(went && t.lastScout && t.lastScout.found, 'a hungry mind with nothing near sets out');
assert(t.lastScout.km > 1.5 && t.lastScout.km < 4.5, 'towards the cluster ~3 km away: ' + t.lastScout.km);
assert(t.events.some((e) => e.type === 'scout') && t.rows[t.rows.length - 1].mode === 'travelling', 'it is recorded');
assert(asked < 80, 'and the looking is cheap: ' + asked + ' tile requests');
// a mind that is well fed does not go looking
const fed = new Session({ seed: 9, io: io2, radius: 0 }); fed.mind.energy = 1;
for (let i = 0; i < 30; i++) { fed.mind.energy = 1; await fed.step(); }
assert(!fed.walker.target || !fed.walker.target.far, 'a fed mind stays near home');
// the tether still holds when there is one
const tied = new Session({ seed: 9, io: io2, radius: 1000 });
for (let i = 0; i < 300; i++) await tied.step();
assert(!tied.lastScout || !tied.lastScout.found, 'with a 1 km tether it does not set out for 3 km');

console.log('supervisor: all checks passed');
