// Offline test of the data layer of the body page (web/body.js) and of the replay file. Run: node scripts/test_body.mjs
import assert from 'assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildReplay, stateAt, layoutBuilding, bodyParams, pulsesFor } from '../web/body.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// ---- a small saved session
const nodes = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, pos: { x: 50 * Math.cos(i), y: 30 * Math.sin(i) + 100 }, S: 0.1 + i * 0.07, born: i * 100, hits: i, tone: i % 2 ? 'g' : 'r' }));
const state = { n: 1000, mind: { gng: { count: 1200, nodes, edges: [{ a: 1, b: 2, age: 0 }, { a: 2, b: 99, age: 0 }, { a: 5, b: 6, age: 3 }] } }, labels: [[1, [['street', 9], ['Alpha Hall', 4], ['Beta', 1]]], [2, [['street', 3]]]] };
const rows = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, energy: 0.5, hunger: 0.1, frus: 0, buff: 0, P: 0.1, A: 0, D: 0, mood_P: 0.2, recalls: i }));
const rp = buildReplay(state, rows, { every: 100, source: 'test' });
assert(rp.nodes.length === 12 && rp.nodes.every((n) => n.t >= 0 && n.t <= 1 && Math.hypot(n.x, n.y) <= 1.002), 'rooms: born as a share of the run, placed inside the unit circle');
assert(Math.max(...rp.nodes.map((n) => Math.hypot(n.x, n.y))) > 0.99, 'and the layout fills it');
assert(rp.nodes[0].label === 'Alpha Hall' && rp.nodes[1].label === '', 'a room is named by where she most often was, never "street"');
assert.deepStrictEqual(rp.edges, [[1, 2], [5, 6]], 'corridors only between rooms that exist');
assert(rp.states[0][0] === 1 && rp.states.at(-1)[0] === 1000 && rp.states.length === 11 && rp.states[1][0] === 101, 'one state every 100 windows, and the last one');
assert(rp.meta.note && /approximate/.test(rp.meta.note), 'the replay says that its times are approximate and that the forgotten are gone');

// ---- between two samples
const mid = stateAt(rp, 51); assert(Math.abs(mid.n - 51) < 1e-9 && mid.energy === 0.5, 'interpolated');
const rp2 = { keys: ['n', 'energy', 'recalls'], states: [[0, 0, 0], [100, 1, 10]] };
assert(stateAt(rp2, 50).energy === 0.5 && stateAt(rp2, 50).recalls === 0 && stateAt(rp2, -5).energy === 0 && stateAt(rp2, 500).energy === 1 && stateAt(rp2, 100).recalls === 10, 'halfway, clamped at both ends, recalls are a count and do not blend');

// ---- the building
const lay = layoutBuilding(rp.nodes), lay2 = layoutBuilding(rp.nodes);
assert.deepStrictEqual(lay, lay2, 'the same each time');
assert(lay.every((l) => [l.x, l.y, l.z, l.size].every(Number.isFinite)), 'finite');
const byT = rp.nodes.map((n, i) => [n.t, lay[i].y]).sort((a, b) => a[0] - b[0]);
assert(byT.at(-1)[1] > byT[0][1] + 10, 'the older concepts are lower: the floors are the order of birth');
const rad = (l) => Math.hypot(l.x, l.z);
const lo = layoutBuilding([{ id: 1, t: 0, x: 1, y: 0, S: 0.5 }])[0], hi = layoutBuilding([{ id: 1, t: 1, x: 1, y: 0, S: 0.5 }])[0];
assert(rad(lo) > rad(hi) * 1.5 && Math.abs(rad(hi) - 8.5 * 0.5) < 1e-9, 'the tower narrows as it rises');
assert(layoutBuilding([{ id: 1, t: 0.5, x: 0, y: 0, S: 1 }])[0].size > layoutBuilding([{ id: 1, t: 0.5, x: 0, y: 0, S: 0.1 }])[0].size, 'a stronger concept is a bigger room');

// ---- what the flesh does
const calm = bodyParams({ energy: 1, hunger: 0, frus: 0, buff: 0, moodP: 0.5, A: -0.5 }), starved = bodyParams({ energy: 0, hunger: 1, frus: 1, buff: 0, moodP: -0.8, A: 0.5 }), joy = bodyParams({ energy: 0.5, hunger: 0.5, frus: 0, buff: 1, moodP: 0.8, A: 1 });
assert(starved.thin === 1 && calm.thin === 0 && starved.static === 1 && calm.static === 0 && joy.bloom === 1 && starved.light === 0, 'the channels are the grammar\'s');
assert(calm.lid > starved.lid && joy.pupil > calm.pupil && joy.breath > calm.breath && starved.lid >= 0.08 && starved.lid <= 0.3, 'the lid is heavy without energy, the pupil opens and the breath quickens with arousal');
assert(calm.tint.length === 3 && [calm, starved, joy].every((p) => p.tint.every((v) => v >= 0 && v <= 1)) && starved.tint[2] > starved.tint[0] && joy.tint[0] > joy.tint[2], 'cold when the mood is bad, warm when it is good');
assert(pulsesFor(10, 13) === 3 && pulsesFor(10, 10) === 0 && pulsesFor(10, 5) === 0 && pulsesFor(0, 500) === 5 && pulsesFor(NaN, 3) === 3, 'pulses follow the recalls, at most five at a time');

// ---- the replay file the page loads
const file = path.join(root, 'web', 'replay', 'body.json');
assert(fs.existsSync(file), 'the replay file is there (node scripts/export_body_replay.mjs)');
const r = JSON.parse(fs.readFileSync(file, 'utf8')), ids = new Set(r.nodes.map((n) => n.id));
assert(r.nodes.length === 300 && r.edges.length > 500 && r.edges.every(([a, b]) => ids.has(a) && ids.has(b)), 'the real run: 300 rooms and the corridors between them');
assert(r.states.every((s, i) => i === 0 || s[0] > r.states[i - 1][0]) && r.states.every((s) => s.every(Number.isFinite)) && r.states.at(-1)[0] === r.meta.windows, 'states in order, finite, to the last window');
assert(r.nodes.some((n) => n.label.length > 3) && r.nodes.every((n) => !/^street$/i.test(n.label)), 'rooms carry the names of places');
assert(Math.max(...r.states.map((s) => s[3])) > 0.9 && Math.min(...r.states.map((s) => s[8])) < -0.5, 'and the run has its starvation and its low mood to show');
console.log('body: all checks passed');
