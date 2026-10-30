// Offline test of web/parent.js and of the rescue in web/session.js. Run: node scripts/test_parent.mjs
import assert from 'assert';
import { SYSTEM, rescuePrompt, parseChoice, pickRule } from '../web/parent.js';
import { Session, START } from '../web/session.js';
import { distanceM } from '../web/heat.js';

// ---- reading the parent's answer
assert.deepStrictEqual(parseChoice('{"choice": 2, "reason": "richest"}', [1, 2, 3]), { ok: true, choice: 2, reason: 'richest' });
assert(parseChoice('```json\n{"choice": 3}\n```', [1, 2, 3]).choice === 3, 'a fenced answer is read');
assert(parseChoice('Sure! {"choice": 1, "reason": "x"} hope that helps', [1, 2]).choice === 1, 'JSON inside talk is found');
assert(parseChoice('{"choice": 0, "reason": "she can find her own"}', [1, 2]).choice === 0, '0 leaves her');
for (const bad of ['', 'nonsense', '{"choice": 9}', '{"choice": 1.5}', '{"choice": -1}', '{"reason": "no choice"}', '[1]', 'null']) {
  const r = parseChoice(bad, [1, 2, 3]); assert(r.ok === false && typeof r.error === 'string', 'an unusable answer is refused: ' + JSON.stringify(bad));
}
assert.strictEqual(parseChoice('{"choice": "2"}', [1, 2]).choice, 2, 'a number written as text is still a number');
// the rule: the richest, the nearer on a tie, nobody when there is nowhere
assert.strictEqual(pickRule([{ id: 1, left: 10, km: 3 }, { id: 2, left: 30, km: 9 }, { id: 3, left: 30, km: 4 }]).choice, 3);
assert.strictEqual(pickRule([]).choice, 0);
// what the parent is shown: numbers, no names, no positions
const prompt = rescuePrompt({ at_window: 5, windows_starving: 100 }, [{ id: 1, left: 12, km: 3.2, walked: 0.1, name: 'Secret Park', lat: 51.5, lon: -0.2 }]);
assert(!/Secret Park|51\.5|-0\.2|"lat"|"lon"|"name"/.test(prompt) && /facts_left_within_500m/.test(prompt), 'the prompt has numbers only: ' + prompt);
assert(!/DEEPSEEK|sk-/.test(SYSTEM), 'no keys in the prompt');

// ---- in a session
const M_LAT = 1 / 111200, M_LON = 1 / (111200 * Math.cos((START.lat * Math.PI) / 180));
const at = (north, east) => ({ lat: START.lat + north * M_LAT, lon: START.lon + east * M_LON });
const idx = [
  { name: 'near-poor', ...at(800, 0), n: 2 },
  ...Array.from({ length: 6 }, (_, i) => ({ name: 'rich-' + i, ...at(i * 50, 2500 + i * 30), n: 6 })),
  ...Array.from({ length: 4 }, (_, i) => ({ name: 'north-' + i, ...at(5000 + i * 40, 100), n: 4 })),
  ...Array.from({ length: 3 }, (_, i) => ({ name: 'west-' + i, ...at(0, -7000 - i * 40), n: 3 })),
];
const io = {
  pois: async () => [], foodIndex: async () => idx,
  knowledge: async (pos) => ({ places: idx.filter((a) => distanceM(pos.lat, pos.lon, a.lat, a.lon) <= 300).map((a) => ({ name: a.name, lat: a.lat, lon: a.lon, facts: Array.from({ length: a.n }, (_, k) => `${a.name} fact number ${k}: some sentence long enough to be counted as a fact`) })) }),
};
const mk = (o = {}) => new Session({ seed: 3, io, sense: 0, waitForFacts: true, knowledgeMinMs: 0, ...o });
async function until(s, f, max) { for (let i = 0; i < max; i++) { await s.step(); if (f()) return true; } return false; }

{
  const off = mk(); off.mind.energy = 0.0; await until(off, () => false, 200);
  assert(off.starving > 90 && !off.needsRescue() && off.map === null, 'with no parent she is never offered a rescue, and no map is built for it');
}
{
  const s = mk({ rescue: true }); s.mind.energy = 0.0;
  assert(await until(s, () => s.needsRescue(), 400), 'starving with nothing to eat for 90 windows she needs rescuing (starving ' + s.starving + ')');
  const info = s.rescueInfo(), cands = s.rescueCandidates(4);
  assert(info.windows_starving >= 90 && info.times_moved_before === 0 && info.windows_since_last_move === null, 'the parent is told how she has been');
  assert(cands.length >= 3 && cands.map((c) => c.id).join() === [1, 2, 3, 4].slice(0, cands.length).join(), 'a few places, numbered from 1');
  assert(cands.every((c, i) => i === 0 || c.left <= cands[i - 1].left), 'the richest first');
  for (let i = 0; i < cands.length; i++) for (let j = 0; j < i; j++) assert(distanceM(cands[i].lat, cands[i].lon, cands[j].lat, cands[j].lon) >= 1500, 'places are well apart');
  assert(cands[0].name.startsWith('rich') && cands.every((c) => c.walked >= 0 && c.walked <= 1 && c.km > 0), 'the richest is the rich cluster');
  const before = s.walker.pos, rec = s.rescue(cands[0], { by: 'rule', reason: 'test' });
  assert(rec.moved && rec.km > 1 && distanceM(s.walker.pos.lat, s.walker.pos.lon, cands[0].lat, cands[0].lon) < 1 && s.walker.target === null, 'she is put down there: ' + JSON.stringify(rec));
  assert(s.starving === 0 && s.marks.some((m) => m.type === 'rescue') && !s.needsRescue(), 'it is marked, and she is not rescued again at once');
  const rows = []; for (let i = 0; i < 40; i++) { const r = await s.step(); if (r) rows.push(r); }
  assert(rows.some((r) => r.gain > 0) && rows.every((r) => r.rescues === 1), 'she eats where she was put, and the rows count the rescue: ' + rows.at(-1).known + ' facts');
  assert.strictEqual(s.moved(), 1);
  // a declined rescue is recorded, does not count as a move, and she is asked about again in 60 windows
  const d = mk({ rescue: true }); d.mind.energy = 0; await until(d, () => d.needsRescue(), 400);
  const n0 = d.n; d.rescue(null, { by: 'llm', reason: 'she can find her own' });
  assert(d.moved() === 0 && d.rescues.length === 1 && !d.needsRescue(), 'declined: recorded, no move, not asked at once');
  await until(d, () => d.n - n0 >= 59, 70); d.starving = 100; await d.step();
  assert(d.needsRescue() || d.n - d.lastRescueAt >= d.rescueCooldown - 61, 'and asked again after about 60 windows');
  // the cap on moves
  const c = mk({ rescue: true, rescueMax: 1, rescueCooldown: 10 }); c.mind.energy = 0; await until(c, () => c.needsRescue(), 400); c.rescue(c.rescueCandidates(1)[0], { by: 'rule' });
  c.starving = 500; c.lastRescueAt = -1e9; assert(!c.needsRescue(), 'at most rescueMax moves');
  // save and load
  const j = JSON.parse(JSON.stringify(s.toJSON())), back = Session.fromJSON(j, io, { sense: 0, rescue: true, waitForFacts: true, knowledgeMinMs: 0 });
  assert(back.rescues.length === s.rescues.length && back.lastRescueAt === s.lastRescueAt && back.starving === s.starving, 'rescues survive a save');
  await back.initFood(); assert.strictEqual(back.map.total(), s.map.total(), 'and so does what is left to eat');
}
{
  // nowhere with food: no candidates
  const none = mk({ rescue: true }); await none.initFood(); for (const a of none.map.items) a.rem = 0;
  assert.deepStrictEqual(none.rescueCandidates(4), [], 'nothing left, nothing to offer');
}
console.log('parent: all checks passed');
