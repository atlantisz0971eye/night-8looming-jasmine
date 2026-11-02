// Offline test of web/mimic.js (the audience's arms, steadied, and the pose landmarks turned into them). Run: node scripts/test_mimic.mjs
import assert from 'assert';
import { Audience, peopleFromPose, fakePeople } from '../web/mimic.js';

const person = (cx, up = [0, 1, 0], fore = [0, 1, 0], ok = true) => ({ cx, arms: { L: { up, fore, ok }, R: { up: [0, -1, 0], fore: [0, -1, 0], ok } } });
const run = (f, secs, dt = 1 / 30) => { for (let t = 0; t < secs; t += dt) f(dt); };

// ---- the arms
const a = new Audience();
assert(a.count() === 0 && a.pairs().every((p) => p.w === 0 && p.L.live === 0), 'nobody: all at rest');
run((dt) => a.update([person(0.5)], dt), 2);
assert(a.count() === 1 && a.pairs()[0].w > 0.6, 'a person is a pair of arms');
assert(a.pairs()[0].L.up[1] > 0.95 && a.pairs()[0].R.up[1] < -0.95 && a.pairs()[0].L.live > 0.9, 'the arms follow: left up, right down');
assert(a.pairs()[1].w === 0 && a.pairs()[2].w === 0, 'and the others have not budded');
// steadied: a flick of noise in one frame moves the arm only a little
const before = [...a.pairs()[0].L.up]; a.update([person(0.5, [1, 0, 0], [1, 0, 0])], 1 / 30);
assert(Math.hypot(...a.pairs()[0].L.up.map((v, i) => v - before[i])) < 0.4, 'one frame of noise does not throw the arm');
run((dt) => a.update([person(0.5, [1, 0, 0], [1, 0, 0])], dt), 2); assert(a.pairs()[0].L.up[0] > 0.95, 'but a held pose is taken up');
// every direction stays a unit vector
assert(a.pairs().every((p) => ['L', 'R'].every((s) => Math.abs(Math.hypot(...p[s].up) - 1) < 1e-6 && Math.abs(Math.hypot(...p[s].fore) - 1) < 1e-6)), 'unit directions');
// a second person buds a second pair, and the first person keeps their own
run((dt) => a.update([person(0.25, [0, 1, 0], [0, 1, 0]), person(0.75, [1, 0, 0], [1, 0, 0])], dt), 3);
assert(a.count() === 2 && a.pairs().filter((p) => p.w > 0.6).length === 2, 'two people, two pairs');
const left = a.slots.find((s) => s.cx < 0.5), right = a.slots.find((s) => s.cx > 0.5); assert(left.L.up[1] > 0.9 && right.L.up[0] > 0.9, 'each follows their own');
const idxLeft = a.slots.indexOf(left); run((dt) => a.update([person(0.28, [0, 1, 0], [0, 1, 0]), person(0.72, [1, 0, 0], [1, 0, 0])], dt), 1); assert(a.slots.indexOf(a.slots.find((s) => s.cx < 0.5)) === idxLeft, 'a person who moves a little keeps their slot');
// three at most; a fourth is not a fourth pair
run((dt) => a.update([person(0.1), person(0.4), person(0.6), person(0.9)], dt), 3); assert(a.count() <= 3, 'at most three pairs: ' + a.count());
// people leave: the pair withdraws after the hold, and the arms go to rest
run((dt) => a.update([], dt), 1); assert(a.count() === 3 || a.count() > 0, 'a moment after they go the pair is still there');
run((dt) => a.update([], dt), 6); assert(a.count() === 0 && a.pairs().every((p) => p.w < 0.05), 'later it is taken back');
assert(a.pairs()[0].L.up[1] < -0.8, 'the arms are at rest again (hanging): ' + a.pairs()[0].L.up.map((v) => v.toFixed(2)));
// an arm that is not seen (ok false) is let go to rest while the other is followed
const b = new Audience(); run((dt) => b.update([person(0.5)], dt), 2); run((dt) => b.update([{ cx: 0.5, arms: { L: { ok: false }, R: { up: [0, 1, 0], fore: [0, 1, 0], ok: true } } }], dt), 4);
assert(b.pairs()[0].L.live < 0.2 && b.pairs()[0].R.live > 0.9 && b.pairs()[0].L.up[1] < -0.5, 'an arm out of the picture rests, the other follows');
// bad input is not a crash
const c = new Audience(); c.update([null, { cx: NaN }, { cx: 0.5, arms: { L: { up: [NaN, 0, 0], fore: [0, 1], ok: true } } }, undefined], 0.05); c.update(undefined, 0.05);
assert(c.slots.every((s) => s.L.up.every(Number.isFinite) && Number.isFinite(s.w)), 'not a number is no change');

// ---- from the camera's numbers
const lm = (over = {}) => { const a = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 })); a[11] = { x: 0.6, y: 0.4, z: 0, visibility: 1 }; a[12] = { x: 0.4, y: 0.4, z: 0, visibility: 1 };   // the subject's left shoulder is on the image's right
  a[13] = { x: 0.62, y: 0.2, z: 0, visibility: 1 }; a[15] = { x: 0.62, y: 0.0, z: 0, visibility: 1 }; a[14] = { x: 0.4, y: 0.6, z: 0, visibility: 1 }; a[16] = { x: 0.4, y: 0.8, z: 0, visibility: 1 }; return Object.assign(a, over); };
const pp = peopleFromPose([lm()]);
assert(pp.length === 1 && Math.abs(pp[0].cx - 0.5) < 1e-9, 'one person, in the middle');
assert(pp[0].arms.L.ok && pp[0].arms.L.up[1] > 0.95 && pp[0].arms.L.fore[1] > 0.95, 'the left arm is up (y up in the figure though down in the picture)');
assert(pp[0].arms.R.ok && pp[0].arms.R.up[1] < -0.95, 'the right arm hangs');
// mirrored: a person whose arm goes out to the image's right (their left) reaches to the right in a mirror? their left is the figure's left: x negative
const out = peopleFromPose([lm({ 13: { x: 0.8, y: 0.4, z: 0, visibility: 1 }, 15: { x: 1.0, y: 0.4, z: 0, visibility: 1 } })])[0];
assert(out.arms.L.up[0] < -0.9, 'the subject\'s left arm out to the image\'s right is out to the figure\'s left (a mirror): ' + out.arms.L.up.map((v) => v.toFixed(2)));
const near = peopleFromPose([lm({ 13: { x: 0.6, y: 0.4, z: -0.3, visibility: 1 }, 15: { x: 0.6, y: 0.4, z: -0.6, visibility: 1 } })])[0];
assert(near.arms.L.up[2] > 0.9, 'an arm reaching to the camera (smaller z) reaches to the viewer (+z)');
assert(peopleFromPose([lm({ 15: { x: 0.6, y: 0, z: 0, visibility: 0.1 } })])[0].arms.L.ok === false, 'an arm that is hardly seen is not ok');
assert(peopleFromPose([lm({ 11: { x: 0.6, y: 0.4, z: 0, visibility: 0.1 } })]).length === 0, 'a person whose shoulder is not seen is not a person');
const two = peopleFromPose([lm(), lm({ 11: { x: 0.9, y: 0.4, z: 0, visibility: 1 }, 12: { x: 0.7, y: 0.4, z: 0, visibility: 1 } })]); assert(two.length === 2 && two[1].cx < two[0].cx, 'two people, the one further to the image\'s right is further to the left in the mirror');
assert(peopleFromPose(null).length === 0 && peopleFromPose([[], null, [{}]]).length === 0 && peopleFromPose([lm({ 13: { x: NaN, y: 0, z: 0, visibility: 1 } })])[0].arms.L.ok === false, 'bad input is nobody');
const fp = fakePeople(2, { x: 0.9, y: 0.1 }); assert(fp.length === 2 && fp[0].arms.L.up[0] > 0 && fp[0].arms.L.up[1] > 0 && fakePeople(9, null).length === 3 && fakePeople(0).length === 0, 'the fake people point at the mouse');
// a person through the whole chain
const au = new Audience(); run((dt) => au.update(peopleFromPose([lm()]), dt), 3); assert(au.count() === 1 && au.pairs()[0].L.up[1] > 0.9, 'a pose becomes a pair of arms');
console.log('mimic: all checks passed');
