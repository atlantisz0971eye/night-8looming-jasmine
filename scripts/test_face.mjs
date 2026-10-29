// Offline test of web/face.js. Run: node scripts/test_face.mjs
import assert from 'assert';
import { faceParams, drawFace, FACE_W, FACE_H } from '../web/face.js';

const base = faceParams({});
assert(faceParams({ P: 0.8 }).mouthCurve > base.mouthCurve && faceParams({ P: -0.8 }).mouthCurve < base.mouthCurve, 'happy smiles, unhappy frowns');
assert(faceParams({ A: 0.9 }).eyeOpen > faceParams({ A: -0.9 }).eyeOpen, 'aroused eyes are wider');
assert(faceParams({ energy: 0.05 }).eyeOpen < faceParams({ energy: 0.95 }).eyeOpen, 'no energy, heavy lids');
assert(faceParams({ surprise: 0.8 }).mouthOpen > 0.8 && faceParams({ surprise: 0.1 }).mouthOpen === 0 && faceParams({ surprise: 0.8 }).pupil > faceParams({ surprise: 0.1 }).pupil, 'a surprise opens the mouth and widens the pupils');
assert(faceParams({ P: -0.8 }).browTilt > faceParams({ P: 0.8 }).browTilt, 'brows tilt when unhappy');
assert(faceParams({ D: 0.9 }).browLift > faceParams({ D: -0.9 }).browLift);
assert(faceParams({ hunger: 0.9 }).cheeks === 1 && faceParams({ hunger: 0.1 }).cheeks === 0 && faceParams({ P: -0.8 }).tone === 'red' && base.tone === 'green');
for (const v of Object.values(faceParams({ P: 9, A: -9, D: 9, energy: 9, hunger: 9, surprise: 9 }))) assert(typeof v === 'string' || (v >= -1 && v <= 1), 'params stay in range');

function paint(state, t = 1) { const grid = new Set(); const stray = []; drawFace((x, y, c, a) => { if (x < 0 || y < 0 || x >= FACE_W || y >= FACE_H) stray.push([x, y]); else grid.add(x + ',' + y); }, faceParams(state), t); return { grid, stray }; }
for (const s of [{}, { P: 1, A: 1, D: 1, surprise: 1 }, { P: -1, A: -1, D: -1, hunger: 1, energy: 0 }, { P: 0.5, surprise: 0.9 }]) {
  const r = paint(s); assert(r.stray.length === 0, 'everything is drawn inside the grid: ' + JSON.stringify(s) + ' ' + JSON.stringify(r.stray.slice(0, 3)));
  assert(r.grid.size > 40, 'something is drawn');
}
assert(paint({ A: 0.9 }).grid.size > paint({ A: -0.9, energy: 0 }).grid.size, 'wide eyes light more dots');
const blink = paint({}, 0.05).grid.size, open = paint({}, 1).grid.size; assert(blink < open, 'she blinks');
console.log('face: all checks passed');
