#!/usr/bin/env node
// The whole experiment in one command, to leave running overnight: three background minds side by side, each stopped at exactly
// the same window, then the comparison written for you. Keeps the Mac awake while it runs (caffeinate).
//   1_report   --llm report  seed 7   DeepSeek writes reports, changes nothing (the raw walk)
//   2_apply    --llm apply   seed 7   the same walk until the first change lands, then DeepSeek's changes are applied (within limits)
//   3_raw      --llm off     seed 8   no model, another seed: the noise
//
//   export DEEPSEEK_API_KEY=...        (in this terminal, set by you)
//   node scripts/run_experiment.mjs [--windows 27000] [--rate 1.6] [--hours-cap 6] [--seed 7] [--noise-seed 8] [--out data/runs/<date>] [--llm-model deepseek-chat] [--sense 3000] [--urgency 1] [--laws foodAffect=1,entropyRecall=1,buff=1] [--parent off|rule|llm]
// 27000 windows are three days of her time; at 1.6 windows a second that is about five hours (a little more with the model's
// answers). Ctrl+C stops everything and keeps what there is (each mind saves); the comparison is then written over the shortest.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const WINDOWS = Number(arg('windows', 27000)), RATE = Number(arg('rate', 1.6)), CAP_H = Number(arg('hours-cap', 6)), SEED = Number(arg('seed', 7)), NOISE_SEED = Number(arg('noise-seed', 8));
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const OUT = path.resolve(String(arg('out', path.join(root, 'data', 'runs', stamp))));
const MODEL = arg('llm-model', null);
// every run lives the same days: her clock starts at this date and moves ten seconds a window, so the light she senses does not depend on when or how fast it was run
// (--clock real: the real time, as in the gallery, which makes runs started at different hours differ)
const CLOCK = String(arg('clock', '2026-03-20T17:30:00Z'));

if (!process.env.DEEPSEEK_API_KEY && !process.env.DEEPSEEK_BASE) { console.error('Set the key first, in this terminal:  export DEEPSEEK_API_KEY=...   (it is read from the environment, never printed)'); process.exit(1); }
if (!fs.existsSync(path.join(here, 'vendor', 'node_modules'))) { console.error('Run first:  npm ci --prefix scripts/vendor --ignore-scripts'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });

const runs = [
  { name: '1_report', llm: 'report', seed: SEED, port: 8766 },
  { name: '2_apply', llm: 'apply', seed: SEED, port: 8767 },
  { name: '3_raw_seed' + NOISE_SEED, llm: 'off', seed: NOISE_SEED, port: 8768 },
];
if (process.platform === 'darwin') spawn('caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore', detached: true }).unref();

const started = Date.now(), children = [];
const stamp_ = () => new Date().toLocaleTimeString();
console.log(`${stamp_()}  three minds, ${WINDOWS} windows each (${(WINDOWS / 8640).toFixed(1)} days of her time) at ${RATE} windows a second; files in ${path.relative(root, OUT)}/`);
for (const r of runs) {
  const dir = path.join(OUT, r.name), log = fs.openSync(path.join(OUT, r.name + '.log'), 'a');
  const args = [path.join(here, 'mind_daemon.mjs'), '--fresh', '--seed', r.seed, '--rate', RATE, '--llm', r.llm, '--max-windows', WINDOWS, '--dir', dir, '--port', r.port, ...(CLOCK === 'real' ? [] : ['--clock', CLOCK])];
  if (MODEL) args.push('--llm-model', MODEL);
  for (const k of ['sense', 'urgency', 'laws', 'parent']) if (arg(k, null) !== null) args.push('--' + k, arg(k, null));   // her sense of where food is, and hurrying (the daemon's defaults otherwise)
  const c = spawn(process.execPath, args, { stdio: ['ignore', log, log], env: process.env });
  r.exit = new Promise((res) => c.on('exit', (code) => { r.code = code; console.log(`${stamp_()}  ${r.name} finished (exit ${code})`); res(code); }));
  children.push(c);
}

let stopping = false;
function stopAll(why) { if (stopping) return; stopping = true; console.log(`\n${stamp_()}  ${why}: stopping the minds (they save first)`); for (const c of children) c.kill('SIGINT'); }
process.on('SIGINT', () => stopAll('Ctrl+C'));
process.on('SIGTERM', () => stopAll('terminated'));
const cap = setTimeout(() => stopAll(`time cap of ${CAP_H} h reached`), CAP_H * 3600 * 1000);

const progress = setInterval(() => {
  const line = runs.map((r) => { try { const n = fs.readFileSync(path.join(OUT, r.name, 'rows.csv'), 'utf8').split('\n').length - 2; return `${r.name} ${Math.max(0, n)}/${WINDOWS}`; } catch { return r.name + ' starting'; } }).join('  ·  ');
  console.log(`${stamp_()}  ${((Date.now() - started) / 3600000).toFixed(2)} h  ${line}`);
}, 600000);

await Promise.all(runs.map((r) => r.exit));
clearTimeout(cap); clearInterval(progress);

const names = runs.map((r) => r.name.replace(/^\d_/, '')).join(',');
const cmp = spawnSync(process.execPath, [path.join(here, 'compare_runs.mjs'), ...runs.map((r) => path.join(OUT, r.name)), '--names', names, '--out', path.join(OUT, 'report.html')], { encoding: 'utf8' });
fs.writeFileSync(path.join(OUT, 'comparison.txt'), cmp.stdout + (cmp.stderr || ''));
console.log('\n' + cmp.stdout + (cmp.stderr || ''));
console.log(`done in ${((Date.now() - started) / 3600000).toFixed(2)} h. Open ${path.join(OUT, 'report.html')}`);
