// Checks web/mapping.js (what in Yasmine corresponds to what in real training) against the code, the rows she writes, the generated
// document, and, for the rows marked 'toy', on a real SGD run. Run: node scripts/test_mapping.mjs
import assert from 'assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAPPING, GAPS, TYPES, EVIDENCE } from '../web/mapping.js';
import { render } from './build_mapping_doc.mjs';
import { Dynamics, rng } from '../web/learn.js';
import { Session } from '../web/session.js';

const here = path.dirname(fileURLToPath(import.meta.url));

// ---- the table itself
assert(MAPPING.length >= 30, 'the table has its rows');
const ids = MAPPING.map((m) => m.id); assert.strictEqual(new Set(ids).size, ids.length, 'ids are unique');
for (const m of MAPPING) {
  assert(/^[a-z_]+$/.test(m.id), 'an id: ' + m.id);
  for (const k of ['yasmine', 'real', 'same', 'differs']) assert(typeof m[k] === 'string' && m[k].length > 3, m.id + ': ' + k + ' is written');
  assert(Object.keys(TYPES).includes(m.type) && m.type !== 'X', m.id + ': a type (X is for the gaps)');
  assert(EVIDENCE.includes(m.evidence), m.id + ': an evidence level');
  assert(Array.isArray(m.columns), m.id + ': columns is a list');
  if (m.evidence === 'literature') assert(m.refs && m.refs.length > 0, m.id + ': a paper is named for evidence "literature"');
  if (m.type === 'A') assert(m.visual && m.visual.length > 3, m.id + ': an artistic correspondence says what it is drawn as');
  if (m.type === 'H') assert(m.tested || m.evidence !== 'proposal', m.id + ': a homologous claim is tested or rests on something');
  assert(m.tested === null || m.tested.split('+').every((t) => ['toy', 'log', 'code'].includes(t)), m.id + ': tested is toy, log, code (joined by +) or null');
  if (m.tested && m.tested.includes('code')) assert(m.testFile && fs.existsSync(path.join(here, m.testFile)), m.id + ': the test file ' + m.testFile + ' exists');
  if (m.tested && m.tested.includes('log')) assert(typeof m.log === 'string' && m.log.length > 20 || ['energy', 'expectation', 'plateau', 'drift'].includes(m.id), m.id + ': a row tested on the real log says what it showed');
}
assert(GAPS.length >= 6 && GAPS.some((g) => /gradient/.test(g)) && GAPS.some((g) => /validation|test set/.test(g)), 'what real training has and she has not is listed');

// ---- every column named is a column she writes
const io = { pois: async () => [], knowledge: async () => ({ places: [] }) };
const s = new Session({ seed: 4, io }); let row; for (let i = 0; i < 30; i++) row = (await s.step()) || row;
for (const m of MAPPING) for (const c of m.columns) assert(c in row, m.id + ': there is no column "' + c + '" in her rows');

// ---- the document is the table
assert.strictEqual(fs.readFileSync(path.join(here, '..', 'docs', 'mapping.md'), 'utf8'), render(), 'docs/mapping.md is out of date: run node scripts/build_mapping_doc.mjs');
for (const id of ids) assert(fs.readFileSync(path.join(here, '..', 'docs', 'mapping.md'), 'utf8').includes('### ' + id + '\n'), id + ' is in the document');

// ---- the rows marked 'toy', on a real SGD run: online linear regression whose true weights change twice (a non-stationary stream)
const r = rng(21), gauss = () => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.28318 * r()); };
const D = 5, STEPS = 1800, DRIFTS = [600, 1200]; let wTrue = Array.from({ length: D }, gauss), w = new Array(D).fill(0);
const loss = [], dyn = new Dynamics(), P = [], A = [], prog = [];
for (let t = 0; t < STEPS; t++) {
  if (DRIFTS.includes(t)) wTrue = Array.from({ length: D }, gauss);
  const x = Array.from({ length: D }, gauss), y = wTrue.reduce((a, v, i) => a + v * x[i], 0) + 0.05 * gauss();
  const e = y - w.reduce((a, v, i) => a + v * x[i], 0);
  for (let i = 0; i < D; i++) w[i] += 0.03 * e * x[i];   // SGD on the squared error
  loss.push(Math.abs(e)); const o = dyn.update(Math.abs(e), 0); P.push(o.P); A.push(o.A); prog.push(o.progress);
}
const mean = (a) => a.reduce((s_, v) => s_ + v, 0) / a.length;
const seg = (a, from, to) => a.slice(from, to);
// the loss does what a loss does: it falls after the start and after each drift, and then sits on the noise floor
assert(mean(seg(loss, 0, 30)) > 3 * mean(seg(loss, 450, 600)) && mean(seg(loss, 600, 630)) > 3 * mean(seg(loss, 1000, 1200)), 'the toy run learns, is knocked by each drift, and learns again');
// a drift is a shock (the loss jumps: displeasure, and arousal), the recovery is pleasure (the loss falls), the plateau is neither (boredom)
const shockP = mean(seg(P, 600, 610)), recoveryP = mean(seg(P, 640, 700)), plateauP = mean(seg(P, 1000, 1200)), plateauA = mean(seg(A, 1000, 1200));
assert(shockP < -0.5 && recoveryP > 0.5 && Math.abs(plateauP) < 0.1, 'progress: displeasure when the loss jumps (' + shockP.toFixed(2) + '), pleasure while it falls (' + recoveryP.toFixed(2) + '), none on the plateau (' + plateauP.toFixed(2) + ')');
assert(mean(seg(A, 600, 625)) > plateauA + 0.4 && Math.max(...seg(A, 600, 625)) > 0.5, 'loss spike: the drift is arousal: ' + mean(seg(A, 600, 625)).toFixed(2) + ' against ' + plateauA.toFixed(2));
assert(Math.abs(mean(seg(prog, 1000, 1200))) < 0.1 && mean(seg(prog, 640, 700)) > 0.2, 'plateau: progress is about 0 when the loss sits on its floor');
assert(mean(seg(P, 30, 200)) > 0.5, 'the first learning is pleasure too (the loss falls from the start)');
// progress is what the table says it is: (slow - fast) / slow with averages of 0.03 and 0.2
{ let fast = loss[0], slow = loss[0], worst = 0; const d2 = new Dynamics();
  for (let t = 0; t < 300; t++) { const o = d2.update(loss[t], 0); if (t > 0) { fast += 0.2 * (loss[t] - fast); slow += 0.03 * (loss[t] - slow); } worst = Math.max(worst, Math.abs(o.progress - (slow - fast) / (slow + 1e-6))); }
  assert(worst < 1e-3, 'progress is the relative gap between a slow and a fast average of the loss: worst difference ' + worst.toExponential(1)); }
// and it follows the relative change of the smoothed loss, read another way (the pleasure saturates at 1 and the progress is a ratio, so the log, or ranks, not the plain difference)
const sm = (t) => mean(loss.slice(Math.max(0, t - 19), t + 1)), lg = [], lin = [], pp = [];
for (let t = 60; t < STEPS; t++) { lg.push(Math.log(sm(t - 20) + 1e-3) - Math.log(sm(t) + 1e-3)); lin.push(sm(t - 20) - sm(t)); pp.push(P[t]); }
const pearson = (a, b) => { const ma = mean(a), mb = mean(b); return a.reduce((t_, v, i) => t_ + (v - ma) * (b[i] - mb), 0) / Math.sqrt(a.reduce((t_, v) => t_ + (v - ma) ** 2, 0) * b.reduce((t_, v) => t_ + (v - mb) ** 2, 0)); };
const ranks = (a) => { const o = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), r_ = new Array(a.length); o.forEach(([, i], k) => { r_[i] = k; }); return r_; };
const cLog = pearson(lg, pp), cRank = pearson(ranks(lin), ranks(pp));
assert(cLog > 0.5 && cRank > 0.5, 'pleasure follows the fall of the loss, read another way: Pearson on the log change ' + cLog.toFixed(2) + ', Spearman on the plain change ' + cRank.toFixed(2) + ' (the plain Pearson is lower, about 0.4, because the pleasure saturates)');
console.log('mapping: all checks passed');
