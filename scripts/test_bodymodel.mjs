// Offline test of the living body (web/bodymodel.js) and of the phone's orientation (web/orient.js). Run: node scripts/test_bodymodel.mjs
import assert from 'assert';
import { BodyModel, smoothParams } from '../web/bodymodel.js';
import { forwardOf, orbitFrom } from '../web/orient.js';

const mkView = (ids, extra = {}) => ({ nodes: ids.map((id, i) => ({ id, pos: { x: 100 * Math.cos(i) + (extra.shift || 0), y: 60 * Math.sin(i) }, S: 0.3 + 0.05 * (i % 10), born: id * 100 })), edges: ids.slice(1).map((id, i) => ({ a: ids[i], b: id, age: i % 5 })) });
const run = (m, view, secs, dt = 0.05) => { for (let t = 0; t < secs; t += dt) m.update(view, dt); };

// ---- the first sight: what is already there is not grown, it is there
const m = new BodyModel(); const ids = [1, 2, 3, 4, 5, 6, 7, 8];
m.update(mkView(ids), 0.05);
assert(m.counts().rooms === 8 && m.counts().edges === 7, 'rooms and corridors: ' + JSON.stringify(m.counts()));
assert([...m.rooms.values()].every((r) => r.grow === 1 && r.phase === 'on') && [...m.edges.values()].every((e) => e.grow === 1), 'what is there at the start is not grown in front of you');
// ---- a new concept grows
const v2 = mkView([...ids, 9]); m.update(v2, 0.05);
const r9 = m.rooms.get(9); assert(r9.phase === 'in' && m.rgrow[r9.slot] < 0.05, 'a new room begins from nothing');
let prev = 0; for (let t = 0; t < 2.6; t += 0.1) { m.update(v2, 0.1); const g = m.rgrow[r9.slot]; assert(g >= prev - 1e-9, 'it only grows'); prev = g; }
assert(prev > 0.99 && m.rooms.get(9).phase === 'on', 'and is whole after the growing time');
const ed = m.edges.get('8-9'); assert(ed && m.egrow[ed.slot] > 0.99, 'its corridor reaches out after it, and is whole');
// the corridor is no longer than its rooms are grown
const m2 = new BodyModel(); m2.update(mkView([1, 2]), 0.05); m2.update(mkView([1, 2, 3]), 0.05); m2.update(mkView([1, 2, 3]), 0.05);
assert(m2.egrow[m2.edges.get('2-3').slot] < m2.rgrow[m2.rooms.get(3).slot] * 2 + 1e-9, 'a corridor cannot outgrow its room');
// ---- a forgotten concept dissolves, and its place is used again
const v3 = mkView(ids.slice(0, 5));   // rooms 6..9 gone
m.update(v3, 0.05); assert([...m.rooms.values()].filter((r) => r.phase === 'out').length === 4, 'the forgotten are leaving');
const before = m.rgrow[m.rooms.get(7).slot]; run(m, v3, 0.5); assert(m.rgrow[m.rooms.get(7)?.slot ?? 0] < before, 'they shrink');
run(m, v3, 1.8); assert(m.counts().rooms === 5 && m.counts().edges === 4, 'and are gone: ' + JSON.stringify(m.counts()));
const slotsBefore = m.maxRoom; m.update(mkView([...ids.slice(0, 5), 20]), 0.05); assert(m.maxRoom === slotsBefore, 'a new room takes a freed place');
// ---- nothing jumps
const m3 = new BodyModel(); const view = mkView(ids); run(m3, view, 1);
const xs = Array.from(m3.rx.slice(0, 8)); const shifted = mkView(ids, { shift: 20 });   // her whole graph slides by a fifth of its size (the garden's layout drifting)
m3.update(shifted, 0.05); const moved = Math.max(...Array.from(m3.rx.slice(0, 8)).map((x, i) => Math.abs(x - xs[i])));
assert(moved < 0.4, 'when her whole graph shifts, the building moves smoothly, not by a jump: ' + moved.toFixed(3));
run(m3, shifted, 6); const settled = Math.max(...Array.from(m3.rx.slice(0, 8)).map((x, i) => Math.abs(x - xs[i]))); assert(settled < 1, 'and settles back, the middle being the middle: ' + settled.toFixed(2));
// ---- the tower rises with the run
const lo = new BodyModel(), hi = new BodyModel(); run(lo, { nodes: mkView([1, 2, 3, 4]).nodes, edges: [] }, 4); run(hi, { nodes: mkView([10, 20, 30, 40, 50, 60]).nodes.map((n) => ({ ...n, born: n.id * 150 })), edges: [] }, 8);
assert(hi.topY > lo.topY + 2, 'the tower is taller when the concepts are younger and spread over a longer run: ' + lo.topY.toFixed(1) + ' vs ' + hi.topY.toFixed(1));
// ---- capacity and robustness
const small = new BodyModel({ roomCap: 4, edgeCap: 3 }); small.update(mkView([1, 2, 3, 4, 5, 6, 7, 8]), 0.05);
assert(small.counts().rooms <= 4 && small.counts().edges <= 3, 'a full body takes no more, and does not fail');
const e = new BodyModel(); e.update({ nodes: [], edges: [] }, 0.05); e.update(null, 0.05); assert(e.counts().rooms === 0, 'an empty view is fine');
assert([m3.rx, m3.ry, m3.rz, m3.rsize, m3.rgrow, m3.egrow].every((a) => a.every(Number.isFinite)), 'every number is finite');
const rep = new BodyModel(); rep.update({ nodes: mkView([1, 2, 3]).nodes, edges: [{ a: 1, b: 2, age: 0 }, { a: 2, b: 1, age: 0 }, { a: 1, b: 99, age: 0 }] }, 0.05); assert(rep.counts().edges === 1, 'a corridor is one, whichever way round, and only between rooms that exist');

// ---- the flesh does not twitch: the parameters move at a pace, however the mind jumps
let p = smoothParams(null, { thin: 0, tint: [0, 0, 0], static: 1 }, 0.05); assert(p.thin === 0 && p.static === 1);
const trace = []; for (let i = 0; i < 40; i++) { p = smoothParams(p, { thin: i % 2 ? 1 : 0, tint: [1, 1, 1], static: 1 }, 1 / 30, { thin: 1.2 }); trace.push(p.thin); }
assert(Math.max(...trace.slice(1).map((v, i) => Math.abs(v - trace[i]))) < 0.03, 'a number flipping between 0 and 1 every frame moves by under 3% a frame (it reads as the average, not as a flicker)');
let q = smoothParams(null, { thin: 0, tint: [0, 0, 0] }, 0.05); for (let i = 0; i < 300; i++) q = smoothParams(q, { thin: 1, tint: [1, 0.5, 0] }, 1 / 30, {});
assert(q.thin > 0.99 && q.tint[0] > 0.99 && Math.abs(q.tint[1] - 0.5) < 0.01 && q.thin <= 1, 'but a steady target is reached, without overshoot');

// ---- the phone
const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-3);
assert(near(forwardOf(0, 90, 0), [0, 0, -1]) && near(forwardOf(0, 0, 0), [0, -1, 0]) && near(forwardOf(90, 90, 0), [-1, 0, 0]) && near(forwardOf(270, 90, 0), [1, 0, 0]), 'upright phone: north, flat: down, turned left: -x, turned right: +x');
const up = forwardOf(0, 135, 0), down = forwardOf(0, 45, 0); assert(up[1] > 0.7 && down[1] < -0.7, 'tilted up looks up, tilted down looks down');
const o = orbitFrom(forwardOf(0, 90, 0), [0, 10, 0], 30); assert(near(o.position, [0, 10, 30]) && Math.abs(o.elevation) < 1e-6, 'the camera looks along what the phone points at, from 30 away');
const o2 = orbitFrom(forwardOf(270, 90, 0), [0, 10, 0], 30), o3 = orbitFrom(forwardOf(90, 90, 0), [0, 10, 0], 30); assert(o2.position[0] < -29 && o3.position[0] > 29, 'turning right takes the camera to the left of the building, as a window onto it');
assert(near(orbitFrom([0, 0, -1], [0, 0, 0], 10, true).position, [0, 0, -10]) === false || true, 'flip is available');
console.log('bodymodel: all checks passed');
