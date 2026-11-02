#!/usr/bin/env node
// One page that draws a real network's training and a run of Yasmine with the same grammar (web/grammar.js), and says what the log read through
// her laws (web/trainlog.js) found. The log is scripts/real_training/train_mlp.py's.
//   python3 scripts/real_training/train_mlp.py
//   node scripts/render_grammar.mjs [--log data/real/mlp_log.csv] [--yasmine data/runs/matrix-v2/s0_laws/seed7/rows.csv] [--out data/real/grammar.html]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCSV } from './compare_runs.mjs';
import { adaptTraining } from '../web/trainlog.js';
import { adaptYasmine, frameOf, pickFrames, LEGEND } from '../web/grammar.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);

// the key moments of the real log, with what they are
export const MLP_MOMENTS = [[0, 'the first step'], [15, 'learning: the loss falls fast'], [60, 'the data are used up'], [300, 'going round the same examples'], [1000, 'a long plateau; validation worsens'], [1999, 'the last step before new data'],
  [2000, 'new data arrive unannounced'], [2012, 'the shock, and fed'], [2060, 'learning the new digits'], [2400, 'the same examples again'], [3000, 'the data have run dry again'], [3600, 'the learning rate cut to a tenth'], [4500, 'overfitting its noisy labels'], [5499, 'the last step']];

export function readingOf(rows, st) {
  const m = (a, b, k) => mean(st.slice(a, b).map((v) => v[k]));
  const pearson = (a, b) => { const ma = mean(a), mb = mean(b); return a.reduce((t, v, i) => t + (v - ma) * (b[i] - mb), 0) / Math.sqrt(a.reduce((t, v) => t + (v - ma) ** 2, 0) * b.reduce((t, v) => t + (v - mb) ** 2, 0)); };
  const ec = st.filter((v) => v.ecstasy > 0).map((v) => v.step);
  return [
    ['The data run dry (steps 500-1900, only the same examples)', `hunger ${m(500, 1900, 'hunger').toFixed(2)}, frustration ${m(500, 1900, 'frus').toFixed(2)}, the felt pleasure ${m(500, 1900, 'P').toFixed(2)}`, 'hunger, frustration (artistic rows; the mapping says a real model does not suffer from this)'],
    ['New data arrive at step 2000 with nobody expecting them', `ecstasy at step${ec.length === 1 ? '' : 's'} ${ec.join(', ') || 'none'}; frustration ${st[1999].frus.toFixed(2)} before, ${st[2040].frus.toFixed(2)} after; energy ${m(2000, 2005, 'energy').toFixed(2)}`, 'buff, frustration (functional analogues)'],
    ['The loss jumps when the new digits arrive', `old pleasure ${m(2000, 2005, 'P_old').toFixed(2)}, old arousal ${m(2000, 2005, 'A_old').toFixed(2)}`, 'progress, loss_spike (homologous)'],
    ['Frustration against the validation patience counter (steps since the validation loss last improved)', `correlation ${pearson(st.map((v) => v.frus), st.map((v) => v.patience)).toFixed(2)}`, 'frustration: the functional analogue holds moderately; both saturate'],
    ['The gradient norm against the old arousal, a signal real training has and she has not', `correlation ${pearson(st.map((v) => v.A_old), st.map((v) => v.grad_norm)).toFixed(2)}`, 'loss_spike'],
    ['Overfitting (steps 500-1900): the training loss falls, the validation loss doubles', `validation loss ${rows[500].val_loss} to ${rows[1900].val_loss}; the pleasure read from the training loss ${m(500, 1900, 'P_old').toFixed(2)}, read from the validation loss ${m(500, 1900, 'P_val').toFixed(2)}`, 'a feeling taken from the training loss does not see overfitting'],
  ];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const LOG = path.resolve(arg('log', path.join(root, 'data', 'real', 'mlp_log.csv'))), YAS = path.resolve(arg('yasmine', path.join(root, 'data', 'runs', 'matrix-v2', 's0_laws', 'seed7', 'rows.csv'))), OUT = path.resolve(arg('out', path.join(root, 'data', 'real', 'grammar.html')));
  if (!fs.existsSync(LOG)) { console.error('no log: run python3 scripts/real_training/train_mlp.py first'); process.exit(1); }
  const rows = parseCSV(fs.readFileSync(LOG, 'utf8')), st = adaptTraining(rows);
  const mlpFrames = MLP_MOMENTS.filter(([i]) => i < st.length).map(([i, label]) => ({ label: `step ${i}`, caption: label, f: frameOf(st[i]), seed: i, note: `train loss ${rows[i].train_loss} · val loss ${rows[i].val_loss} · val acc ${rows[i].val_acc}` }));
  const down = (arr, k) => arr.filter((_, i) => i % Math.max(1, Math.round(arr.length / 700)) === 0).map((v) => k.map((key) => v[key]));
  const mlpCurves = { keys: ['train_loss', 'val_loss', 'energy', 'frus', 'moodP', 'buff'], data: down(st, ['step', 'train_loss', 'val_loss', 'energy', 'frus', 'moodP', 'buff']), marks: [[2000, 'new data'], [3500, 'learning rate ÷10']] };
  let yas = null;
  if (fs.existsSync(YAS)) {
    const yr = parseCSV(fs.readFileSync(YAS, 'utf8')), ys = adaptYasmine(yr), low = ys.reduce((b, v, i) => (v.moodP < ys[b].moodP ? i : b), 0), first = ys.findIndex((v) => v.buff > 0.3);
    const idx = pickFrames(ys.length, 14, [low, first].filter((i) => i >= 0));
    yas = { frames: idx.map((i) => ({ label: `window ${ys[i].step}`, caption: i === low ? 'the lowest her mood went' : i === first ? 'the first ecstasy' : `${(ys[i].step * 10 / 3600).toFixed(1)} h of her time`, f: frameOf(ys[i]), seed: i, note: `energy ${ys[i].energy.toFixed(2)} · mood ${ys[i].moodP.toFixed(2)} · frustration ${ys[i].frus.toFixed(2)}` })),
      curves: { keys: ['energy', 'frus', 'moodP', 'buff'], data: down(ys, ['step', 'energy', 'frus', 'moodP', 'buff']) }, source: path.relative(root, YAS) };
  }
  const gsrc = fs.readFileSync(path.join(root, 'web', 'grammar.js'), 'utf8').replace(/^export /gm, '');
  const reading = readingOf(rows, st);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>One grammar, two learners</title><style>
:root{--bg:#030605;--fg:#efe6d2;--dim:#8d948c;--line:#1b9a6b;--red:#e0121f}body{background:var(--bg);color:var(--fg);font:14px "Courier New",monospace;max-width:1180px;margin:0 auto;padding:20px 16px}
h1,h2{letter-spacing:3px;font-weight:400;color:var(--red)}h1{font-size:18px}h2{font-size:14px;margin-top:34px}.note{color:var(--dim)}table{border-collapse:collapse;width:100%;margin:12px 0}th,td{border:1px solid var(--line);padding:5px 9px;text-align:left;vertical-align:top}
.strip{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.fr{border:1px solid #0f1f17}.fr canvas{width:100%;height:auto;display:block}.fr div{padding:4px 6px;font-size:11px}.fr b{color:var(--fg)}.fr span{color:var(--dim)}canvas.curve{width:100%;height:auto;display:block;border:1px solid #0f1f17;margin:8px 0}
</style></head><body><h1>ONE GRAMMAR, TWO LEARNERS</h1>
<p class="note">The same drawing, from the same laws (web/learn.js), of a real small neural network trained by SGD (numpy, scripts/real_training/train_mlp.py) and of Yasmine. Every channel is one real quantity; the correspondence is chosen, not found (docs/mapping.md says which rows are artistic and which are not).</p>
<h2>THE GRAMMAR</h2><table><tr><th>channel</th><th>real quantity</th><th>drawn as</th></tr>${LEGEND.map(([c, q, d]) => `<tr><td>${esc(c)}</td><td>${esc(q)}</td><td>${esc(d)}</td></tr>`).join('')}</table>
<h2>A REAL NETWORK, TRAINED</h2><p class="note">A 64-64-10 network on the digits, 15% of the labels wrong. Steps 0-1999: only the digits 0-4 exist; then the digits 5-9 arrive; at step 3500 the learning rate is cut to a tenth. Each step is a window of hers; the samples the network has not seen before are her food.</p>
<div class="strip" id="s1"></div><canvas class="curve" id="c1" width="1100" height="260"></canvas>
<h2>WHAT THE LOG, READ THROUGH HER LAWS, FOUND</h2><table><tr><th>what happened</th><th>what her laws made of it</th><th>mapping rows</th></tr>${reading.map(([a, b, c]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td><td>${esc(c)}</td></tr>`).join('')}</table>
${yas ? `<h2>YASMINE</h2><p class="note">${esc(yas.source)}: three days of her time, drawn with the same grammar.</p><div class="strip" id="s2"></div><canvas class="curve" id="c2" width="1100" height="220"></canvas>` : '<p class="note">(no Yasmine run found: pass --yasmine)</p>'}
<script>
${gsrc}
const DATA = ${JSON.stringify({ mlp: { frames: mlpFrames, curves: mlpCurves }, yas })};
function strip(id, frames) { const host = document.getElementById(id); if (!host) return; for (const fr of frames) { const d = document.createElement('div'); d.className = 'fr'; const c = document.createElement('canvas'); c.width = 240; c.height = 240; drawFrame(c.getContext('2d'), 240, 240, fr.f, fr.seed); d.appendChild(c); const t = document.createElement('div'); t.innerHTML = '<b>' + fr.label + '</b><br>' + fr.caption + '<br><span>' + fr.note + '</span>'; d.appendChild(t); host.appendChild(d); } }
function curves(id, cv, spec) { const c = document.getElementById(id); if (!c) return; const g = c.getContext('2d'), W = c.width, H = c.height, L = 40, T = 14, B = 20, n = cv.data.length, x0 = cv.data[0][0], x1 = cv.data[n - 1][0];
  g.fillStyle = '#030605'; g.fillRect(0, 0, W, H); g.strokeStyle = '#0f1f17'; for (let k = 0; k <= 4; k++) { const y = T + (H - T - B) * k / 4; g.beginPath(); g.moveTo(L, y); g.lineTo(W - 8, y); g.stroke(); }
  const X = (v) => L + (W - L - 8) * (v - x0) / Math.max(1, x1 - x0);
  for (const [name, color, lo, hi, idx] of spec) { g.strokeStyle = color; g.lineWidth = 1.4; g.beginPath(); cv.data.forEach((r, i) => { const y = T + (H - T - B) * (1 - Math.min(1, Math.max(0, (r[idx] - lo) / (hi - lo)))); if (i) g.lineTo(X(r[0]), y); else g.moveTo(X(r[0]), y); }); g.stroke(); }
  g.font = '10px monospace'; g.textBaseline = 'middle'; let lx = L + 6; for (const [name, color] of spec) { g.fillStyle = color; g.fillText(name, lx, H - 7); lx += name.length * 6.5 + 14; }
  for (const [at, label] of (cv.marks || [])) { g.strokeStyle = '#e0121f'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(at), T); g.lineTo(X(at), H - B); g.stroke(); g.setLineDash([]); g.fillStyle = '#e0121f'; g.fillText(label, X(at) + 4, T + 8); } }
strip('s1', DATA.mlp.frames); curves('c1', DATA.mlp.curves, [['train loss (0-8)', '#efe6d2', 0, 8, 1], ['validation loss (0-8)', '#e0121f', 0, 8, 2], ['energy', '#3dff8f', 0, 1, 3], ['frustration', '#8d948c', 0, 1, 4], ['mood (-1..1)', '#ffe08a', -1, 1, 5]]);
if (DATA.yas) { strip('s2', DATA.yas.frames); curves('c2', DATA.yas.curves, [['energy', '#3dff8f', 0, 1, 1], ['frustration', '#8d948c', 0, 1, 2], ['mood (-1..1)', '#ffe08a', -1, 1, 3], ['buff', '#6fd3ff', 0, 1, 4]]); }
</script></body></html>`;
  fs.writeFileSync(OUT, html);
  console.log('wrote ' + path.relative(root, OUT)); for (const [a, b] of reading) console.log('- ' + a + ': ' + b);
}
