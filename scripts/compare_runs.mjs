#!/usr/bin/env node
// Puts several runs of the background mind side by side: a table of the measures fixed before the runs, and her energy (and a few
// other curves) drawn on top of one another. Runs are compared over the same number of windows (the shortest), so a run that went
// on longer is not favoured. Two or more runs whose changes are not applied (--llm off, or report: it changes nothing) give the noise: how much two runs differ with nothing but the seed.
//
//   node scripts/compare_runs.mjs data/runA data/runB [data/runC ...] [--names raw,raw2,supervised] [--out data/compare/report.html]
//
// Each directory is a --dir of mind_daemon.mjs (rows.csv, run.json, supervisor.jsonl).
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2), opt = {}, dirs = [];
for (let i = 0; i < argv.length; i++) { if (argv[i].startsWith('--')) { opt[argv[i].slice(2)] = argv[i + 1]; i++; } else dirs.push(argv[i]); }

// a csv reader that copes with quotes and commas inside a value
export function parseCSV(text) {
  const rows = []; let row = [], v = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(v); v = ''; }
    else if (c === '\n') { row.push(v); v = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; }
    else if (c !== '\r') v += c;
  }
  if (v !== '' || row.length) { row.push(v); rows.push(row); }
  const head = rows.shift() || [];
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const num = (r, k) => Number(r[k]) || 0;
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };

// the measures, decided before any run: [key, label, how to read it, function(rows over the common window)]
export const MEASURES = [
  ['energy_mean', 'mean energy', 'higher is better fed', (r) => mean(r.map((x) => num(x, 'energy')))],
  ['energy_end', 'energy at the end', '', (r) => num(r[r.length - 1], 'energy')],
  ['starving', 'share of time energy < 0.36', 'lower is better', (r) => mean(r.map((x) => (num(x, 'energy') < 0.36 ? 1 : 0)))],
  ['hungry', 'share of time hungry (< 0.6)', 'lower is better', (r) => mean(r.map((x) => (num(x, 'energy') < 0.6 ? 1 : 0)))],
  ['facts_per100', 'new facts per 100 windows', 'higher is more learned', (r) => ((num(r[r.length - 1], 'known') - num(r[0], 'known')) / r.length) * 100],
  ['concepts_mean', 'concepts alive (mean)', '', (r) => mean(r.map((x) => num(x, 'nodes')))],
  ['strength_mean', 'mean strength', '', (r) => mean(r.map((x) => num(x, 'strength')))],
  ['forgot_per100', 'forgotten per 100 windows', '', (r) => mean(r.map((x) => num(x, 'forgot'))) * 100], // `forgot` is per window, not a running total
  ['recalls_per100', 'recalls per 100 windows', '', (r) => ((num(r[r.length - 1], 'recalls') - num(r[0], 'recalls')) / r.length) * 100],
  ['rumination', 'rumination (mean)', 'lower is more spread out', (r) => mean(r.map((x) => num(x, 'rumination')))],
  ['valence_sd', 'valence P, spread (sd)', '', (r) => sd(r.map((x) => num(x, 'P')))],
  ['arousal', 'arousal A (mean)', '', (r) => mean(r.map((x) => num(x, 'A')))],
  ['cells', 'ground covered (450 m cells)', '', (r) => num(r[r.length - 1], 'cells')],
  ['far_km', 'furthest from start (km)', '', (r) => Math.max(...r.map((x) => num(x, 'dist_home_m'))) / 1000],
  ['travelling', 'share of time travelling to find food', '', (r) => mean(r.map((x) => (x.mode === 'travelling' ? 1 : 0)))],
  ['empty', 'share of time with no energy at all (< 0.01)', 'lower is better', (r) => mean(r.map((x) => (num(x, 'energy') < 0.01 ? 1 : 0)))],
  ['rescues', 'times the parent put her down where there is food', '', (r) => num(r[r.length - 1], 'rescues')],
  // what the headline energy hides: a parent that puts her down where there is food raises it. So the cost of help and what she manages alone are set beside it.
  ['help_per_day', 'times the parent moved her, per day of her time', 'lower is better', (r) => num(r[r.length - 1], 'rescues') / (r.length / 8640)],
  ['unaided_energy', 'mean energy, leaving out the hour after each move', 'higher is better', (r) => { let skip = 0, prev = 0; const e = []; for (const x of r) { const c = num(x, 'rescues'); if (c > prev) skip = 360; prev = c; if (skip > 0) skip--; else e.push(num(x, 'energy')); } return mean(e); }],
  ['longest_starve', 'longest stretch with no energy (< 0.05), in windows', 'lower is better', (r) => { let best = 0, cur = 0; for (const x of r) { cur = num(x, 'energy') < 0.05 ? cur + 1 : 0; if (cur > best) best = cur; } return best; }],
  ['mood_low', 'lowest the slow mood (pleasure) went', '', (r) => Math.min(...r.map((x) => num(x, 'mood_P')))],
  ['frus_mean', 'mean frustration (the pain of searching)', '', (r) => mean(r.map((x) => num(x, 'frus')))],
  ['health', 'numbers repaired by the health check', 'should be 0', (r) => num(r[r.length - 1], 'health_fixes')],
];

export function loadRun(dir) {
  const meta = fs.existsSync(path.join(dir, 'run.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'run.json'), 'utf8')) : {};
  const rows = parseCSV(fs.readFileSync(path.join(dir, 'rows.csv'), 'utf8'));
  const rep = path.join(dir, 'supervisor.jsonl');
  const reports = fs.existsSync(rep) ? fs.readFileSync(rep, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : [];
  return { dir, meta, rows, reports };
}

export function compare(runs, names) {
  const N = Math.min(...runs.map((r) => r.rows.length));
  const table = runs.map((r) => Object.fromEntries(MEASURES.map(([k, , , f]) => [k, f(r.rows.slice(0, N))])));
  const off = runs.map((r, i) => i).filter((i) => (runs[i].meta.llm || 'off') !== 'apply');   // a report-only run walks exactly the raw walk
  const noise = off.length >= 2 ? Object.fromEntries(MEASURES.map(([k]) => [k, Math.abs(table[off[0]][k] - table[off[1]][k])])) : null;
  return { N, table, noise, names };
}

const COLORS = ['#3dff8f', '#e0121f', '#efe6d2', '#6fd3ff', '#ffb347', '#d6a5ff'];
function svgChart(title, runs, names, key, N, { top = null, scale = 1, unit = '' } = {}) {
  const W = 860, H = 210, L = 46, T = 20, B = 24, R = 10, w = W - L - R, h = H - T - B;
  const step = Math.max(1, Math.floor(N / 700));
  const ser = runs.map((r) => { const o = []; for (let i = 0; i < N; i += step) o.push([i, num(r.rows[i], key) * scale]); return o; });
  const max = top || Math.max(1e-9, ...ser.flat().map((p) => p[1])) * 1.05;
  const x = (i) => L + (w * i) / Math.max(1, N - 1), y = (v) => T + h * (1 - Math.min(1, v / max));
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg"><text x="${L}" y="13" fill="#e0121f" font-size="12" letter-spacing="2">${title}</text>`;
  for (let k = 0; k <= 4; k++) { const v = (max * k) / 4; s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#0f1f17"/><text x="${L - 5}" y="${y(v) + 3}" fill="#8d948c" font-size="9" text-anchor="end">${v < 10 ? v.toFixed(2) : Math.round(v)}${unit}</text>`; }
  const hours = N / 360, tick = hours > 48 ? 24 : hours > 12 ? 6 : hours > 4 ? 1 : 0.5;
  for (let t = 0; t <= hours; t += tick) s += `<text x="${x(t * 360)}" y="${H - 8}" fill="#8d948c" font-size="9" text-anchor="middle">${t >= 48 ? (t / 24).toFixed(0) + ' d' : t.toFixed(t < 10 && tick < 1 ? 1 : 0) + ' h'}</text>`;
  if (key === 'energy') s += `<line x1="${L}" x2="${W - R}" y1="${y(0.6)}" y2="${y(0.6)}" stroke="#8d948c" stroke-dasharray="4 4"/><line x1="${L}" x2="${W - R}" y1="${y(0.36)}" y2="${y(0.36)}" stroke="#e0121f" stroke-dasharray="4 4"/>`;
  ser.forEach((o, i) => { s += `<polyline fill="none" stroke="${COLORS[i % COLORS.length]}" stroke-width="${i === 0 ? 1.8 : 1.4}" points="${o.map((p) => x(p[0]).toFixed(1) + ',' + y(p[1]).toFixed(1)).join(' ')}"/>`; });
  runs.forEach((r, i) => { s += `<text x="${W - R - 4}" y="${T + 12 + i * 12}" fill="${COLORS[i % COLORS.length]}" font-size="10" text-anchor="end">${names[i]}</text>`; });
  return s + '</svg>';
}

export function renderHTML(runs, names, cmp) {
  const f = (v) => (Number.isFinite(v) ? (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 1000) / 1000) : '-');
  const head = `<tr><th>measure</th>${names.map((n, i) => `<th style="color:${COLORS[i % COLORS.length]}">${n}<br><small>${runs[i].meta.llm || 'off'} · seed ${runs[i].meta.seed ?? '?'}</small></th>`).join('')}${cmp.noise ? '<th>noise<br><small>|raw − raw|</small></th>' : ''}</tr>`;
  const body = MEASURES.map(([k, label, hint], mi) => `<tr><td>${label}${hint ? `<br><small>${hint}</small>` : ''}</td>${cmp.table.map((t) => `<td>${f(t[k])}</td>`).join('')}${cmp.noise ? `<td>${f(cmp.noise[k])}</td>` : ''}</tr>`).join('');
  const reps = runs.map((r, i) => r.reports.length ? `<h3 style="color:${COLORS[i % COLORS.length]}">${names[i]}: what the supervisor said (${r.reports.length} reports, ${r.reports.filter((x) => x.mode === 'apply').reduce((s, x) => s + (x.applied || []).length, 0)} changes made)</h3>` + r.reports.map((x) => `<p><b>window ${x.n}</b> ${x.ok ? '' : '(no usable answer) '}${esc(x.diagnosis || x.error || '')}${(x.proposals || []).map((p) => `<br>&nbsp;&nbsp;${p.dial} ${p.from} → ${p.to}${x.mode === 'apply' ? '' : ' (would)'}: ${esc(p.reason || '')}`).join('')}</p>`).join('') : '').join('');
  return `<!doctype html><meta charset="utf-8"><title>Yasmine runs compared</title><style>body{background:#020403;color:#efe6d2;font:13px/1.45 "Courier New",monospace;margin:24px;max-width:960px}h1{color:#3dff8f;font-weight:400;letter-spacing:.12em}h3{font-weight:400}table{border-collapse:collapse;margin:14px 0}td,th{border:1px solid #1b6b45;padding:4px 10px;text-align:right}td:first-child,th:first-child{text-align:left}small{color:#8d948c}svg{width:100%;margin:6px 0;background:#030605;border:1px solid #1b6b45}p{margin:6px 0}</style>
<h1>YASMINE: RUNS COMPARED</h1><p><small>over the first ${cmp.N} windows of each run (${(cmp.N / 360).toFixed(1)} h of her time), the same number for all, so a longer run is not favoured. ${cmp.noise ? 'The noise column is the difference between the first two runs whose changes were not applied (off or report-only): a difference between runs smaller than that is not evidence of anything.' : 'Fewer than two runs without applied changes were given, so there is no noise baseline: add a raw run with another seed.'}</small></p>
${svgChart('ENERGY', runs, names, 'energy', cmp.N, { top: 1 })}<table>${head}${body}</table>
${svgChart('MEAN STRENGTH', runs, names, 'strength', cmp.N, { top: 1 })}${svgChart('FACTS KNOWN', runs, names, 'known', cmp.N)}${svgChart('CONCEPTS ALIVE', runs, names, 'nodes', cmp.N)}${svgChart('DISTANCE FROM START (km)', runs, names, 'dist_home_m', cmp.N, { scale: 0.001 })}${svgChart('RUMINATION', runs, names, 'rumination', cmp.N, { top: 1 })}
${reps}`;
}
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  if (dirs.length < 2) { console.error('usage: node scripts/compare_runs.mjs dirA dirB [dirC ...] [--names a,b,c] [--out report.html]'); process.exit(1); }
  const runs = dirs.map(loadRun);
  const names = (opt.names ? opt.names.split(',') : runs.map((r, i) => (r.meta.llm && r.meta.llm !== 'off' ? r.meta.llm : 'raw') + (i ? ' ' + (i + 1) : ''))).slice(0, runs.length);
  while (names.length < runs.length) names.push(path.basename(dirs[names.length]));
  const cmp = compare(runs, names);
  console.log(`compared over ${cmp.N} windows (${(cmp.N / 360).toFixed(1)} h of her time)\n`);
  console.log('measure'.padEnd(40) + names.map((n) => n.padStart(12)).join('') + (cmp.noise ? '       noise' : ''));
  for (const [k, label] of MEASURES) console.log(label.padEnd(40) + cmp.table.map((t) => String(Math.round(t[k] * 1000) / 1000).padStart(12)).join('') + (cmp.noise ? String(Math.round(cmp.noise[k] * 1000) / 1000).padStart(12) : ''));
  const out = path.resolve(opt.out || 'data/compare/report.html');
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, renderHTML(runs, names, cmp));
  console.log('\nwrote ' + out);
}
