// Offline test of the energy curve's arithmetic and drawing (a recording stand-in for the canvas). Run: node scripts/test_curve.mjs
import assert from 'assert';
import { drawCurve, pointAt, describePoint, niceStep, timeLabel, visible, ALSO, COLS } from '../web/curve.js';

assert(timeLabel(6) === '1 min' && timeLabel(360) === '60 min' && timeLabel(1080) === '3.0 h' && timeLabel(25920) === '3.0 d', 'axis labels: ' + [timeLabel(360), timeLabel(1080), timeLabel(25920)]);
assert(niceStep(100, 5) === 20 && niceStep(37, 6) === 5 && niceStep(0, 4) > 0, 'steps are round numbers');

// a series: energy falls, then she sets out and it recovers
const series = Array.from({ length: 200 }, (_, i) => [i * 5, i < 100 ? 0.9 - i * 0.008 : 0.1 + (i - 100) * 0.008, 0.5, 20 + i, 100 + i * 3, 0, 0.3, i / 50, 0.1]);
assert(visible(series, 'all').length === 200 && visible(series, 100).every((r) => r[0] >= series[199][0] - 100) && visible([], 50).length === 0, 'the span picks the last windows');

const calls = [], ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => { calls.push([k, a]); return undefined; }), set: (t, k, v) => { t[k] = v; return true; } });
ctx.measureText = (s) => ({ width: s.length * 6 });
const geo = drawCurve(ctx, 800, 240, series, { also: ['strength', 'facts'], events: [{ id: 300, type: 'scout' }, { id: 500, type: 'tuned' }, { id: 5000, type: 'scout' }, { id: 10, type: 'nonsense' }] });
assert(geo.pts.length === 200 && geo.marks.length === 2, 'two marks inside the span, the rest left out: ' + geo.marks.length);
const labels = calls.filter((c) => c[0] === 'fillText').map((c) => c[1][0]);
for (const w of ['energy', 'hungry below', 'goes looking below', 'mean strength']) assert(labels.includes(w), 'drawn: ' + w);
assert(labels.some((l) => /facts known \(max/.test(l)), 'a line with its own scale says what the top is');
assert(calls.filter((c) => c[0] === 'stroke').length > 8, 'lines were drawn');
// nothing to draw yet
drawCurve(ctx, 800, 240, [], {}); drawCurve(ctx, 800, 240, [[0, 0.6, 0, 3, 0, 0, 0, 0, 0]], {});

// reading it back
const p = pointAt(geo, geo.left + geo.w / 2);
assert(p && Math.abs(p.n - 500) < 10 && p.energy > 0 && /energy/.test(describePoint(p)), 'the middle of the plot is the middle of the run: ' + (p && p.n));
assert(pointAt(geo, 0) === null || pointAt(geo, 0).n <= 5, 'left of the plot is nothing');
assert(pointAt(null, 10) === null && describePoint(null) === '', 'and no curve gives no point');
assert(ALSO.strength[1] === COLS.strength, 'columns line up with Session.sample');
console.log('curve: all checks passed');
