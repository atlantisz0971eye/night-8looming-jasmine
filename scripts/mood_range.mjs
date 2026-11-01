#!/usr/bin/env node
// Does her mood keep its highs and lows over a long run?  node scripts/mood_range.mjs <dir of conditions/seedN/rows.csv> [--cond a,b]
// Per condition, over all its seeds: the mood (the slow average of her pleasure), its mean and spread, how much of the time it was low (< -0.3) or high (> 0.3),
// how often it turned from one side to the other (a swing: through the band of 0.1 either side of nothing), the mean of the last third against the first third
// (a mind that sinks is the problem), and the longest stretch low, in hours of her time (a window is ten seconds).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCSV } from './compare_runs.mjs';

const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0), sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); };

export function moodRange(mood, { low = -0.3, high = 0.3, band = 0.1, windowSeconds = 10 } = {}) {
  const n = mood.length; let swings = 0, side = 0, run = 0, longest = 0;
  for (const v of mood) {
    if (v > band && side !== 1) { if (side === -1) swings++; side = 1; } else if (v < -band && side !== -1) { if (side === 1) swings++; side = -1; }
    if (v < low) { run++; longest = Math.max(longest, run); } else run = 0;
  }
  const third = Math.floor(n / 3);
  return {
    n, mean: mean(mood), sd: sd(mood), low: n ? mood.filter((v) => v < low).length / n : 0, high: n ? mood.filter((v) => v > high).length / n : 0,
    swingsPerDay: n ? swings / ((n * windowSeconds) / 86400) : 0, first: mean(mood.slice(0, third)), last: mean(mood.slice(n - third)), longestLowHours: (longest * windowSeconds) / 3600,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(process.argv[2] || '.'), only = (process.argv.includes('--cond') ? process.argv[process.argv.indexOf('--cond') + 1].split(',') : null);
  const conds = fs.readdirSync(dir).filter((c) => fs.statSync(path.join(dir, c)).isDirectory() && (!only || only.includes(c)));
  const f = (x, d = 2) => (x >= 0 ? ' ' : '') + x.toFixed(d);
  console.log('condition      seeds  mood  sd    low%  high%  swings/day  first  last   longest-low(h)');
  for (const c of conds) {
    const rs = fs.readdirSync(path.join(dir, c)).filter((s) => fs.existsSync(path.join(dir, c, s, 'rows.csv'))).map((s) => moodRange(parseCSV(fs.readFileSync(path.join(dir, c, s, 'rows.csv'), 'utf8')).map((r) => Number(r.mood_P))));
    if (!rs.length) continue;
    const m = (k) => mean(rs.map((r) => r[k]));
    console.log(`${c.padEnd(14)} ${String(rs.length).padStart(4)}  ${f(m('mean'))} ${f(m('sd'))}  ${(m('low') * 100).toFixed(0).padStart(4)}  ${(m('high') * 100).toFixed(0).padStart(5)}  ${m('swingsPerDay').toFixed(1).padStart(9)}  ${f(m('first'))} ${f(m('last'))}  ${m('longestLowHours').toFixed(1).padStart(8)}`);
  }
}
