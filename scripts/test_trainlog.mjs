// Offline test of reading a real training log through her laws (web/trainlog.js), of the visual grammar (web/grammar.js), and of what the real
// log found (data/real/mlp_log.csv, from scripts/real_training/train_mlp.py). Run: node scripts/test_trainlog.mjs
import assert from 'assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCSV } from './compare_runs.mjs';
import { adaptTraining } from '../web/trainlog.js';
import { frameOf, drawFrame, pickFrames, adaptYasmine, LEGEND } from '../web/grammar.js';
import { readingOf, MLP_MOMENTS } from './render_grammar.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
const pearson = (a, b) => { const ma = mean(a), mb = mean(b); return a.reduce((t, v, i) => t + (v - ma) * (b[i] - mb), 0) / Math.sqrt(a.reduce((t, v) => t + (v - ma) ** 2, 0) * b.reduce((t, v) => t + (v - mb) ** 2, 0)); };

// ---- a made-up log: fresh data for 20 steps, the same examples for 300, then new data at step 320
const log = Array.from({ length: 400 }, (_, i) => ({ step: i, train_loss: i < 20 ? 2 - i * 0.08 : i === 320 ? 3 : 0.3, val_loss: 1, grad_norm: 1, fresh: i < 20 ? 8 : i >= 320 && i < 330 ? 8 : 0, unseen_left: i < 19 ? 100 : i >= 320 && i < 329 ? 50 : 0 }));
const st = adaptTraining(log);
assert(st.length === 400 && st.every((s) => Object.values(s).every(Number.isFinite)), 'a state per step, every number finite');
assert(st[10].hunger < 0.2 && st[310].hunger > 0.95 && st[310].frus > 0.4, 'fed while the data are fresh, starving and frustrated when only the same examples come: hunger ' + st[310].hunger.toFixed(2) + ' frus ' + st[310].frus.toFixed(2));
assert(st[320].ecstasy > 0.3 && st[320].buff > 0.3 && st.filter((s) => s.ecstasy > 0).length === 1, 'new data arriving unannounced after starvation is ecstasy, once');
assert(st[319].frus > st[335].frus + 0.25, 'and the frustration is eased by it');
const expectedNothing = adaptTraining(log.map((r, i) => ({ ...r, unseen_left: 100 })));
assert(expectedNothing[320].ecstasy === 0, 'when unseen data were known to be left, the same food is no surprise');
assert(Math.abs(st.reduce((s, v) => s + v.reward, 0) - 3 * (-(st[399].hunger + st[399].frus) - 0)) < 1e-6, 'the potential-based reward telescopes on a log too');

// ---- the grammar
const f0 = frameOf({ energy: 2, hunger: -1, frus: 0.5, buff: NaN, moodP: 3, A: 0 });
assert(f0.light === 1 && f0.edges === 0 && f0.static === 0.5 && f0.bloom === 0 && f0.colour === 1 && f0.tremor === 0.5, 'every channel is clipped to its range: ' + JSON.stringify(f0));
assert(LEGEND.length === 6 && LEGEND.every((l) => l.length === 4), 'a legend line for each channel');
const rec = () => { const calls = []; const grad = { addColorStop: () => {} }; return { calls, fillRect: (...a) => calls.push(['rect', ...a]), arc: (...a) => calls.push(['arc', ...a]), beginPath() {}, fill() {}, stroke() {}, createRadialGradient: (...a) => { calls.push(['grad', ...a]); return grad; }, set fillStyle(v) { calls.push(['fillStyle', v]); }, set strokeStyle(v) {}, set lineWidth(v) {} }; };
const draw = (s, seed = 1) => { const c = rec(); drawFrame(c, 200, 200, frameOf(s), seed); return c.calls; };
const radius = (calls) => calls.find((c) => c[0] === 'arc')[3];
assert(radius(draw({ energy: 0.9 })) > radius(draw({ energy: 0.2 })), 'the light is bigger with more energy');
const dots = (calls) => calls.filter((c) => c[0] === 'rect').length - 1;   // the first rect is the background
assert(dots(draw({ frus: 1 })) > 800 && dots(draw({ frus: 0 })) === 0 && dots(draw({ frus: 0.5 })) > 300 && dots(draw({ frus: 0.5 })) < dots(draw({ frus: 1 })), 'the static is thicker the longer the search');
assert(draw({ hunger: 1 }).filter((c) => c[0] === 'grad').length === draw({ hunger: 0 }).filter((c) => c[0] === 'grad').length + 1, 'hunger closes the edges in (one more gradient)');
assert(JSON.stringify(draw({ energy: 0.5, frus: 0.5, A: 0.4 }, 5)) === JSON.stringify(draw({ energy: 0.5, frus: 0.5, A: 0.4 }, 5)) && JSON.stringify(draw({ frus: 0.5 }, 5)) !== JSON.stringify(draw({ frus: 0.5 }, 6)), 'a frame is the same each time, and differs by seed');
const pf = pickFrames(1000, 14, [500, 999, 5000]); assert(pf.length >= 14 && pf.includes(500) && pf.includes(999) && !pf.includes(5000) && pf.every((v, i) => i === 0 || v > pf[i - 1]), 'frames: spread, sorted, the wanted ones in');
assert(adaptYasmine([{ id: '5', energy: '0.5', hunger: '0.1', frus: '', buff: '0.2', P: '0.1', A: '0', D: '0', mood_P: '-0.3' }])[0].moodP === -0.3, "Yasmine's rows are read as states");

// ---- the real log
const file = path.join(root, 'data', 'real', 'mlp_log.csv');
assert(fs.existsSync(file), 'the real log is there (python3 scripts/real_training/train_mlp.py)');
const rows = parseCSV(fs.readFileSync(file, 'utf8')), rs = adaptTraining(rows), m = (a, b, k) => mean(rs.slice(a, b).map((v) => v[k]));
assert(rows.length === 5500 && rows[0].step === '0' && Number(rows[5499].val_acc) > 0.75, 'a real run of 5500 steps that ends at ' + rows[5499].val_acc + ' validation accuracy');
assert(m(0, 20, 'hunger') < 0.1 && m(500, 1900, 'hunger') > 0.95 && m(500, 1900, 'frus') > 0.9, 'the data run dry: hunger and frustration reach 1 (a real model does not suffer from it; this is the artistic row)');
assert(rs.filter((v) => v.ecstasy > 0).map((v) => v.step).join() === '2000' && rs[2000].buff > 0.9, 'ecstasy exactly once, at step 2000, when the new digits arrive unannounced');
assert(rs[1999].frus > 0.9 && rs[2040].frus < rs[1999].frus - 0.3, 'frustration is eased by the new data: ' + rs[1999].frus.toFixed(2) + ' -> ' + rs[2040].frus.toFixed(2));
assert(m(2000, 2005, 'P_old') < -0.9 && m(2000, 2005, 'A_old') > 0.5, 'the loss jumps with the new digits: old pleasure ' + m(2000, 2005, 'P_old').toFixed(2) + ', arousal ' + m(2000, 2005, 'A_old').toFixed(2));
assert(m(2020, 2100, 'progress') > 0 || m(2020, 2100, 'P_old') > 0, 'and falls again: pleasure while it learns the new digits');
const c1 = pearson(rs.map((v) => v.frus), rs.map((v) => v.patience));
assert(c1 > 0.4, 'frustration follows the validation patience counter: ' + c1.toFixed(2));
const c2 = pearson(rs.map((v) => v.A_old), rs.map((v) => v.grad_norm));
assert(c2 > 0.3, 'the old arousal follows the gradient norm, which she does not have: ' + c2.toFixed(2));
assert(Number(rows[1900].val_loss) > 1.5 * Number(rows[500].val_loss) && Number(rows[1900].train_loss) < Number(rows[500].train_loss) && m(500, 1900, 'P_old') > m(500, 1900, 'P_val') + 0.1, 'overfitting: the training loss falls and the validation loss rises; the feeling from the training loss is content (' + m(500, 1900, 'P_old').toFixed(2) + ') where the one from the validation loss is not (' + m(500, 1900, 'P_val').toFixed(2) + ')');
const rd = readingOf(rows, rs); assert(rd.length === 6 && rd.every((r) => r.length === 3 && !/NaN|undefined/.test(r.join())), 'the reading table');
assert(MLP_MOMENTS.every(([i]) => i < rows.length) && MLP_MOMENTS.some(([i]) => i === 2000), 'the key moments are in the log');
console.log('trainlog: all checks passed');
