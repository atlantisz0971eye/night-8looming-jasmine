// Offline test of the many-seed comparison (scripts/compare_matrix.mjs) and of how the matrix runner starts a run. Run: node scripts/test_experiment.mjs
import assert from 'assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadMatrix, summarize, renderText, renderHTML, direction } from './compare_matrix.mjs';
import { daemonArgs, KINDS, SETTINGS, ALL, NO_KEY } from './run_matrix.mjs';

assert(direction('higher is better fed') === 1 && direction('lower is better') === -1 && direction('lower is more spread out') === -1 && direction('') === 0 && direction('should be 0') === 0, 'which side of a measure is the better one');

// ---- three seeds of two conditions, written the way the daemon writes them
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'matrix-'));
const cols = ['id', 'energy', 'known', 'nodes', 'strength', 'forgot', 'recalls', 'rumination', 'P', 'mood_P', 'mode', 'cells', 'dist_home_m', 'rescues', 'health_fixes'];
function write(cond, seed, n, energy) {
  const d = path.join(dir, cond, 'seed' + seed); fs.mkdirSync(d, { recursive: true });
  const rows = Array.from({ length: n }, (_, i) => [i + 1, energy(i), i, 100, 0.5, 0, i, 0.3, 0.1, 0.1, i % 10 === 0 ? 'travelling' : 'local', i, 1000, 0, 0].join(','));
  fs.writeFileSync(path.join(d, 'rows.csv'), cols.join(',') + '\n' + rows.join('\n') + '\n');
}
for (const sd of [1, 2, 3]) { write('s0_first', sd, 300, (i) => 0.3 + 0.01 * sd); write('s0_laws', sd, 280, (i) => 0.6 + 0.01 * sd); write('s3_first', sd, 300, () => 0.8); write('s3_laws', sd, 300, (i) => (sd === 2 ? 0.7 : 0.9)); }
fs.mkdirSync(path.join(dir, 'ignored_folder')); fs.mkdirSync(path.join(dir, 's0_laws', 'notaseed'));
const m = loadMatrix(dir);
assert.deepStrictEqual(Object.keys(m).sort(), ['s0', 's3'], 'settings are found, other folders are not');
assert.deepStrictEqual(Object.keys(m.s0.s0_laws), ['1', '2', '3'], 'seeds are found');
const g = summarize(m.s0);
assert.deepStrictEqual(g.names, ['s0_first', 's0_laws'], 'the first mind comes first');
assert.strictEqual(g.N, 280, 'compared over the shortest run');
assert(Math.abs(g.stats.s0_first.energy_mean.mean - 0.32) < 1e-9 && g.stats.s0_first.energy_mean.n === 3, 'mean over seeds');
assert(Math.abs(g.stats.s0_first.energy_mean.sd - Math.sqrt(2 / 3) * 0.01) < 1e-9, 'spread over seeds');
const v = g.vs.s0_laws;
assert(Math.abs(v.energy_mean.diff - 0.3) < 1e-9 && v.energy_mean.better === 3 && v.energy_mean.worse === 0, 'better in 3 of 3 seeds: ' + JSON.stringify(v.energy_mean));
assert(v.empty.better === 0 && v.empty.worse === 0 && v.starving.better === 3, 'no change is neither better nor worse; the time spent starving fell in all seeds');
assert(v.cells.better === null, 'a measure with no better side is not counted');
const g3 = summarize(m.s3); assert(g3.vs.s3_laws.energy_mean.better === 2 && g3.vs.s3_laws.energy_mean.worse === 1, 'one seed worse: ' + JSON.stringify(g3.vs.s3_laws.energy_mean));
const txt = renderText({ s0: g, s3: g3 }), html = renderHTML(m, { s0: g, s3: g3 });
assert(/setting s0/.test(txt) && /better/.test(txt) && !/NaN|undefined/.test(txt), 'the text report');
assert(/<svg/.test(html) && /MATRIX OF RUNS/.test(html) && !/NaN|undefined/.test(html) && html.split('<polyline').length > 12, 'the page has charts and no NaN');
fs.rmSync(dir, { recursive: true });

// ---- the measures that set the cost of help beside the energy
{
  const { MEASURES } = await import('./compare_runs.mjs'), f = (k) => MEASURES.find(([x]) => x === k)[3];
  const mk = (energy, rescues, mood = 0) => energy.map((e, i) => ({ energy: String(e), rescues: String(rescues[i] || 0), mood_P: String(mood), frus: '0.2' }));
  const e = [...Array(400).fill(0.8), ...Array(10).fill(0), ...Array(20).fill(0.04), ...Array(500).fill(0.8)], rs = e.map((_, i) => (i >= 420 ? 1 : 0)), rows = mk(e, rs, -0.3);
  assert(Math.abs(f('help_per_day')(rows) - 1 / (rows.length / 8640)) < 1e-9, 'help per day');
  // windows 420 to 779 (the hour after the move) are left out: (400 x 0.8 + 10 x 0 + 10 x 0.04 + 150 x 0.8) / 570
  assert(Math.abs(f('unaided_energy')(rows) - 440.4 / 570) < 1e-9, 'leaving out the hour after a move: ' + f('unaided_energy')(rows));
  assert(f('longest_starve')(rows) === 30 && f('mood_low')(rows) === -0.3 && Math.abs(f('frus_mean')(rows) - 0.2) < 1e-9, 'longest starvation, deepest mood, mean frustration');
}

// ---- starting a run
const a = daemonArgs('s0_first', 9, { windows: 100, rate: 400, dir: '/x', port: 8800 });
assert(a.includes('--sense') && a[a.indexOf('--sense') + 1] === '0' && a[a.indexOf('--laws') + 1] === 'foodAffect=0,entropyRecall=0,buff=0,frustration=0,arousalMemory=0,hedonic=0,curiosity=0' && a[a.indexOf('--seed') + 1] === '9' && a[a.indexOf('--llm') + 1] === 'off', 'the first mind with no sense of food');
const b = daemonArgs('s3_llm', 9, { windows: 100, rate: 400, dir: '/x', port: 8801, model: 'm' });
assert(b[b.indexOf('--sense') + 1] === '3000' && b[b.indexOf('--parent') + 1] === 'llm' && b[b.indexOf('--llm-model') + 1] === 'm', 'a DeepSeek parent with the sense of food');
for (const c of ALL) { const x = daemonArgs(c, 1, { windows: 1, rate: 1, dir: 'd', port: 1 }); assert(x.filter((t) => t === '--llm').length === 1, c + ': exactly one --llm (the daemon reads the first it finds)'); }
assert.strictEqual((() => { const x = daemonArgs('s0_tune', 1, { windows: 1, rate: 1, dir: 'd', port: 1 }); return x[x.indexOf('--llm') + 1]; })(), 'apply', 'tuning is --llm apply');
assert.strictEqual((() => { const x = daemonArgs('s0_llm', 1, { windows: 1, rate: 1, dir: 'd', port: 1 }); return x[x.indexOf('--llm') + 1]; })(), 'off', 'a parent run does not also tune');
assert.throws(() => daemonArgs('s9_first', 1, { windows: 1, rate: 1, dir: 'd', port: 1 }) && daemonArgs('s0_nothing', 1, { windows: 1, rate: 1, dir: 'd', port: 1 }), /unknown/, 'an unknown condition is refused');
assert(NO_KEY.every((c) => !KINDS[c.split('_')[1]].key) && ALL.filter((c) => !NO_KEY.includes(c)).every((c) => KINDS[c.split('_')[1]].key), 'the conditions without a key are exactly the ones that need none');
console.log('experiment: all checks passed');
