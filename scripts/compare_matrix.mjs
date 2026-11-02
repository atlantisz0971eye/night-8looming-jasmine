#!/usr/bin/env node
// Compares many seeds of many conditions (the folder scripts/run_matrix.mjs fills: <dir>/<setting>_<kind>/seed<N>/rows.csv).
// For each setting (s0, s3), every measure of scripts/compare_runs.mjs is given as mean and spread over the seeds, and each
// condition is set against the first one of its setting (the first mind) seed by seed, since the same seed walks the same
// way until something differs: the difference, and in how many of the seeds it went the better way. With a handful of seeds
// that count is the honest thing to read: "5 of 5" means something, "3 of 5" does not.
//   node scripts/compare_matrix.mjs <dir> [--out matrix.html] [--base first]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCSV, MEASURES } from './compare_runs.mjs';

const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const num = (r, k) => Number(r[k]) || 0;
const fmt = (x) => (Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(3));
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// 1 when a higher number is the better one, -1 when lower is, 0 when the measure has no better side
export function direction(hint) { return /lower is better|lower is more/.test(hint) ? -1 : /higher is/.test(hint) ? 1 : 0; }

// Only the columns the measures and the charts read are kept: 45 runs of 27000 rows with every column do not fit in memory.
const KEEP = ['energy', 'known', 'nodes', 'strength', 'forgot', 'recalls', 'rumination', 'P', 'A', 'mode', 'cells', 'dist_home_m', 'rescues', 'health_fixes', 'mood_P', 'hunger', 'frus'];
const slim = (rows) => rows.map((r) => { const o = {}; for (const k of KEEP) o[k] = r[k]; return o; });

// { setting: { cond: { seed: rows } } }
export function loadMatrix(dir) {
  const out = {};
  for (const cond of fs.readdirSync(dir).sort()) {
    const cdir = path.join(dir, cond); if (!fs.statSync(cdir).isDirectory() || !/^s\d+_\w+$/.test(cond)) continue;
    for (const sd_ of fs.readdirSync(cdir).sort()) {
      const f = path.join(cdir, sd_, 'rows.csv'); if (!/^seed\d+$/.test(sd_) || !fs.existsSync(f)) continue;
      const setting = cond.split('_')[0];
      ((out[setting] ||= {})[cond] ||= {})[Number(sd_.slice(4))] = slim(parseCSV(fs.readFileSync(f, 'utf8')));
    }
  }
  return out;
}

// One setting: its table, as numbers. conds: { cond: { seed: rows } }; base: the kind the others are set against.
export function summarize(conds, base = 'first') {
  const names = Object.keys(conds).sort((a, b) => (a.endsWith('_' + base) ? -1 : b.endsWith('_' + base) ? 1 : a.localeCompare(b)));
  const N = Math.min(...names.flatMap((c) => Object.values(conds[c]).map((r) => r.length)));
  const per = {};   // cond -> seed -> measure -> value
  for (const c of names) { per[c] = {}; for (const [sd_, rows] of Object.entries(conds[c])) per[c][sd_] = Object.fromEntries(MEASURES.map(([k, , , f]) => [k, f(rows.slice(0, N))])); }
  const stats = {}, vs = {}, b = names[0];
  for (const c of names) {
    stats[c] = {}; vs[c] = {};
    for (const [k, , hint] of MEASURES) {
      const vals = Object.values(per[c]).map((m) => m[k]); stats[c][k] = { mean: mean(vals), sd: sd(vals), n: vals.length };
      if (c === b) continue;
      const seeds = Object.keys(per[c]).filter((s) => per[b][s]), diffs = seeds.map((s) => per[c][s][k] - per[b][s][k]), dir = direction(hint);
      vs[c][k] = { diff: mean(diffs), n: diffs.length, better: dir ? diffs.filter((d) => d * dir > 1e-9).length : null, worse: dir ? diffs.filter((d) => d * dir < -1e-9).length : null };
    }
  }
  return { names, N, per, stats, vs, base: b };
}

export function renderText(groups) {
  const lines = [];
  for (const [setting, g] of Object.entries(groups)) {
    const seeds = [...new Set(g.names.flatMap((c) => Object.keys(g.per[c])))].sort((a, b) => a - b);
    lines.push(`setting ${setting}: ${g.names.length} conditions, seeds ${seeds.join(' ')}, compared over ${g.N} windows (${(g.N / 8640).toFixed(1)} days of her time); each cell mean ±sd over seeds`, '');
    const w = 12, label = 46;
    lines.push('measure'.padEnd(label) + g.names.map((c) => c.padStart(w + 8)).join(''));
    for (const [k, name] of MEASURES) lines.push(name.padEnd(label) + g.names.map((c) => `${fmt(g.stats[c][k].mean)} ±${fmt(g.stats[c][k].sd)}`.padStart(w + 8)).join(''));
    lines.push('', `against ${g.base}, seed by seed (difference of means; in how many seeds it went the better way, "-" when no side is better)`);
    lines.push('measure'.padEnd(label) + g.names.slice(1).map((c) => c.padStart(w + 10)).join(''));
    for (const [k, name] of MEASURES) lines.push(name.padEnd(label) + g.names.slice(1).map((c) => { const v = g.vs[c][k]; return `${v.diff >= 0 ? '+' : ''}${fmt(v.diff)} ${v.better === null ? '-' : v.better + '/' + v.n}`.padStart(w + 10); }).join(''));
    lines.push('');
  }
  return lines.join('\n');
}

const KIND_COLOR = { first: '#8d948c', laws: '#3dff8f', rule: '#6fd3ff', llm: '#e0121f', tune: '#ffb347' };
const colorOf = (c) => KIND_COLOR[c.split('_')[1]] || '#efe6d2';

// mean over seeds, in blocks, of one column; plus each seed's own
function blocks(conds, cond, key, N, nb = 240) {
  const size = Math.max(1, Math.floor(N / nb)), series = Object.values(conds[cond]).map((rows) => { const o = []; for (let i = 0; i + size <= N; i += size) { let s = 0; for (let j = i; j < i + size; j++) s += num(rows[j], key); o.push(s / size); } return o; });
  const len = Math.min(...series.map((s) => s.length)), avg = Array.from({ length: len }, (_, i) => mean(series.map((s) => s[i])));
  return { avg, series };
}
function chart(title, conds, g, key, { top = null } = {}) {
  const W = 880, H = 230, L = 46, T = 22, B = 26, R = 10, w = W - L - R, h = H - T - B;
  const data = g.names.map((c) => ({ c, ...blocks(conds, c, key, g.N) }));
  const max = top || Math.max(1e-9, ...data.flatMap((d) => d.avg)) * 1.08, len = Math.max(...data.map((d) => d.avg.length));
  const x = (i) => L + (w * i) / Math.max(1, len - 1), y = (v) => T + h * (1 - Math.min(1, v / max));
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg"><text x="${L}" y="14" fill="#e0121f" font-size="12" letter-spacing="2">${esc(title)}</text>`;
  for (let k = 0; k <= 4; k++) { const v = (max * k) / 4; s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#0f1f17"/><text x="${L - 4}" y="${y(v) + 3}" fill="#8d948c" font-size="10" text-anchor="end">${v < 10 ? v.toFixed(2) : Math.round(v)}</text>`; }
  for (const d of data) {
    for (const ser of d.series) s += `<polyline fill="none" stroke="${colorOf(d.c)}" stroke-opacity="0.18" stroke-width="1" points="${ser.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ')}"/>`;
    s += `<polyline fill="none" stroke="${colorOf(d.c)}" stroke-width="2" points="${d.avg.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ')}"/>`;
  }
  s += data.map((d, i) => `<text x="${L + 8 + i * 118}" y="${H - 6}" fill="${colorOf(d.c)}" font-size="11">${esc(d.c)}</text>`).join('') + '</svg>';
  return s;
}

export function renderHTML(matrix, groups) {
  const body = Object.entries(groups).map(([setting, g]) => {
    const conds = matrix[setting], seeds = [...new Set(g.names.flatMap((c) => Object.keys(g.per[c])))].sort((a, b) => a - b);
    const head = `<tr><th>measure</th>${g.names.map((c) => `<th style="color:${colorOf(c)}">${esc(c)}</th>`).join('')}</tr>`;
    const rows = MEASURES.map(([k, name, hint]) => `<tr><td>${esc(name)}<small>${esc(hint)}</small></td>${g.names.map((c, i) => {
      const st = g.stats[c][k], v = i ? g.vs[c][k] : null;
      const tag = v ? `<small class="${v.better === null ? '' : v.better === v.n ? 'good' : v.worse === v.n ? 'bad' : ''}">${v.diff >= 0 ? '+' : ''}${fmt(v.diff)}${v.better === null ? '' : ` · better in ${v.better}/${v.n}`}</small>` : '<small>(the baseline)</small>';
      return `<td>${fmt(st.mean)} <span class="sd">±${fmt(st.sd)}</span>${tag}</td>`;
    }).join('')}</tr>`).join('');
    return `<h2>setting ${esc(setting)}</h2><p class="note">${g.names.length} conditions, seeds ${seeds.join(', ')}, over ${g.N} windows (${(g.N / 8640).toFixed(1)} days of her time). Cells: mean ±sd over seeds; under each, the difference from ${esc(g.base)} seed by seed and in how many seeds it went the better way.</p>
      ${chart('ENERGY (mean over seeds, thin lines are single seeds)', conds, g, 'energy', { top: 1 })}${chart('FACTS KNOWN', conds, g, 'known')}${chart('MOOD P (feeling)', conds, g, 'mood_P', { top: 1 })}
      <table>${head}${rows}</table>`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Matrix of runs</title><style>
:root{--bg:#030605;--fg:#efe6d2;--dim:#8d948c;--line:#1b9a6b;--red:#e0121f}body{background:var(--bg);color:var(--fg);font:14px "Courier New",monospace;margin:0;padding:20px 16px;max-width:1000px;margin:0 auto}
h1,h2{letter-spacing:3px;font-weight:400}h1{color:var(--red);font-size:18px}h2{color:var(--red);font-size:14px;margin-top:34px}.note{color:var(--dim)}svg{width:100%;height:auto;display:block;margin:10px 0}
table{border-collapse:collapse;width:100%;margin:14px 0}th,td{border:1px solid var(--line);padding:6px 9px;text-align:right}td:first-child,th:first-child{text-align:left}small{display:block;color:var(--dim);font-size:11px}.sd{color:var(--dim)}.good{color:#3dff8f}.bad{color:var(--red)}
</style></head><body><h1>MATRIX OF RUNS</h1><p class="note">Same seeds in every condition, so differences are read seed by seed. They are not exact pairs: on the live map two runs with the same seed drift apart, which is what a repeat of a condition (kind repeat) measures. Few seeds: look at "better in k/n", not at the size of a difference.</p>${body}</body></html>`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2]; if (!dir || dir.startsWith('--')) { console.error('usage: node scripts/compare_matrix.mjs <dir> [--out matrix.html] [--base first]'); process.exit(1); }
  const oi = process.argv.indexOf('--out'), bi = process.argv.indexOf('--base'), matrix = loadMatrix(dir);
  if (!Object.keys(matrix).length) { console.error('no runs found in ' + dir); process.exit(1); }
  const groups = Object.fromEntries(Object.entries(matrix).map(([s, c]) => [s, summarize(c, bi < 0 ? 'first' : process.argv[bi + 1])]));
  console.log(renderText(groups));
  if (oi >= 0) { fs.writeFileSync(process.argv[oi + 1], renderHTML(matrix, groups)); console.log('wrote ' + process.argv[oi + 1]); }
}
