// Offline test of web/matrix.js (no canvas): colours, columns, hit testing, drawing against a stub. Run: node scripts/test_matrix.mjs
import assert from 'assert';
import { ROWS, valueFor, colorFor, columnsFor, drawMatrix, hit, clockOf, rowClock, LAYOUT } from '../web/matrix.js';
import { FEATURES } from '../web/affect.js';

const rgbOf = (s) => s.match(/\d+/g).map(Number);
const def = (key) => ROWS.find((r) => r.key === key);

// colours: green above, red below, near black at rest, clipped at the ends
const z = def('loudness_rel');
const up = rgbOf(colorFor(z, 3)), down = rgbOf(colorFor(z, -3)), rest = rgbOf(colorFor(z, 0));
assert(up[1] > up[0] && down[0] > down[1], 'positive is green, negative is red');
assert(rest[0] < 20 && rest[1] < 30 && rest[2] < 30, 'zero is nearly black');
assert.deepStrictEqual(colorFor(z, 9), colorFor(z, 3), 'clipped at +-3');
assert(rgbOf(colorFor(z, 1))[1] < up[1] && rgbOf(colorFor(z, 1))[1] > rest[1], 'stronger deviations are brighter');
const sig = def('P'); assert(rgbOf(colorFor(sig, 1))[1] > rgbOf(colorFor(sig, 0.2))[1] && rgbOf(colorFor(sig, -1))[0] > 150);
const auto = def('nodes'); const sc = { min: 3, max: 33 };
assert(rgbOf(colorFor(auto, 33, 'z', sc))[0] > 200 && rgbOf(colorFor(auto, 18, 'z', sc))[1] > rgbOf(colorFor(auto, 4, 'z', sc))[1], 'a quantity is scaled to what is on screen: biggest is brightest');
const unit = def('depth'); assert(rgbOf(colorFor(unit, 1))[0] > 200 && rgbOf(colorFor(unit, 0.5))[1] > rgbOf(colorFor(unit, 0.1))[1], 'a unit ramp goes from black through green to cream');
assert(colorFor(z, null).startsWith('rgb(8,'), 'missing values are dark');
const raw = def('luminance_mean'); assert(rgbOf(colorFor(raw, 0.9, 'raw'))[1] > rgbOf(colorFor(raw, 0.1, 'raw'))[1], 'raw values are a ramp');

// rows hold what valueFor expects
const fe = Object.fromEntries(FEATURES.map((k) => [k, 0.5]));
const mkrow = (id, place) => ({ id, t: id * 10, lat: 51.5, lon: -0.2, place, ...fe, ...Object.fromEntries(FEATURES.map((k) => ['z_' + k, 1.5])), pred_err: 0.1, quant: 0.2, surprise: 0.15, progress: 0.2, nodes: id % 30, gain: 0, known: id % 50, depth: 0.5, energy: 0.6, strength: 0.5, recalls: id, forgot: 0, rumination: 0.2, P: 0.1, A: -0.2, D: 0.3, hunger: 0.4, mood_P: 0.05, mood_A: 0, mood_D: 0.1 });
const rows = Array.from({ length: 300 }, (_, i) => mkrow(i + 1, i < 150 ? 'The Rocket' : 'Hopper Coffee'));
assert.strictEqual(valueFor(z, rows[0], 'z'), 1.5); assert.strictEqual(valueFor(z, rows[0], 'raw'), 0.5);
assert.strictEqual(valueFor(def('P'), rows[0]), 0.1); assert.strictEqual(valueFor(def('hunger'), rows[0]), 0.4);
for (const d of ROWS) assert(valueFor(d, rows[0], 'z') !== undefined, 'every row has data: ' + d.key);

// columns: the last N, or all, binned when there are more windows than pixels
assert.strictEqual(columnsFor(300, 120, 500).length, 120);
assert.strictEqual(columnsFor(50, 120, 500).length, 50, 'fewer windows than the window');
const all = columnsFor(300, 'all', 100); assert(all.length <= 100 && all[0].from === 0 && all[all.length - 1].to === 300, 'binned to fit, nothing lost');
assert.strictEqual(columnsFor(0, 120, 100).length, 0);

// drawing against a stub, and turning a mouse position back into a window and a row
const calls = { fillRect: 0, text: 0 };
const ctx = { clearRect() {}, fillRect() { calls.fillRect++; }, fillText() { calls.text++; }, strokeRect() {}, measureText: (s) => ({ width: s.length * 6 }) };
const geo = drawMatrix(ctx, 900, 330, rows, { window: 120, mode: 'z', pinned: 250, hover: 260, events: [{ id: 200, type: 'ask' }, { id: 280, type: 'dream' }] });
assert(geo.cols.length === 120 && geo.rowYs.length === ROWS.length && geo.cw > 5, 'geometry');
assert(calls.fillRect > ROWS.length * 100, 'a cell per row and window');
for (let i = 1; i < geo.rowYs.length; i++) assert(geo.rowYs[i] > geo.rowYs[i - 1], 'rows go down the page');
assert(geo.bottom <= 330 - LAYOUT.axisH + 2, 'the matrix leaves room for the time axis: ' + geo.bottom);
const mid = hit(geo, rows, geo.labelW + geo.cw * 60.5, geo.rowYs[10] + 2);
assert(mid.col === 60 && mid.rowIndex === 10 && mid.row.id === 300 - 120 + 60 + 1, 'mouse to window and row: ' + JSON.stringify([mid.col, mid.rowIndex, mid.row.id]));
assert.strictEqual(hit(geo, rows, 5, 100), null, 'outside the columns is nothing');
assert.strictEqual(hit(geo, rows, geo.labelW + 1, 2).rowIndex, -1, 'the top strip is not a row');
assert(clockOf(0) === '17:30' && clockOf(3600) === '18:30');
assert(rowClock({ t: 3600, utc: Date.UTC(2026, 10, 1, 9, 5, 30) }) === '09:05' && rowClock({ t: 3600 }) === '18:30', 'a row shows the real UTC moment it was collected, and the sped-up clock only when it has none');
console.log('matrix: all checks passed');
