#!/usr/bin/env node
// Many seeds of many conditions, each run to exactly the same window, a few at a time, then compared (scripts/compare_matrix.mjs).
// The runs go as fast as the machine allows (--rate 400 windows a second: three days of her time in about a minute and a half), so
// only the ones that ask DeepSeek are slow. A run that is already finished is skipped, so this can be run again to add conditions
// (the ones with a model need DEEPSEEK_API_KEY in this terminal) into the same folder.
//
//   node scripts/run_matrix.mjs [--seeds 7,8,9,10,11] [--windows 27000] [--rate 400] [--jobs 4] [--out data/runs/matrix] [--conditions s0_first,s0_laws,...] [--all]
//
// A condition is <setting>_<kind>.
//   settings  s0: no sense of where food is, heat map alone (she gets lost, as in the first overnight run)     s3: she can tell food within 3 km and hurries when starving
//   kinds     first: the first mind (the five laws all off: feeling, scattered recall, buff, frustration, arousal memory)      laws: the new mind, nobody helping
//             rule: the new mind, and a parent with a plain rule (the richest place) rescues her when she starves
//             tourlaws / tourdream / tourdreamjw: sent among Paris, Cairo and a small town every 3 hours    sparselaws / sparsedream / sparsedreamjw: only the small town
//             dreamwake / dreamjw / dreamjwllm / homedreamjw: Jasmine against the dream (web/jasmine_wake.js)
//             home: tethered to 1.5 km, the rule parent moves her house when she starves    dream: dreams in bouts when full    homedream: both    hed / hedcur / nohed: adaptation, curiosity
//             llm: the new mind, and DeepSeek as the parent (needs the key)           tune: the new mind, and DeepSeek turning dials (--llm apply; needs the key)
// Without --conditions, the ones that need no key are run; --all adds the ones that do.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const flag = (k) => process.argv.includes('--' + k);

export const SETTINGS = { s0: ['--sense', '0', '--urgency', '0'], s3: ['--sense', '3000', '--urgency', '1'] };
export const KINDS = {
  first: { args: ['--laws', 'foodAffect=0,entropyRecall=0,buff=0,frustration=0,arousalMemory=0,hedonic=0,curiosity=0'], key: false },
  hed: { args: ['--laws', 'hedonic=1'], key: false },   // the new mind with adaptation
  hedcur: { args: ['--laws', 'hedonic=1,curiosity=1'], key: false },   // with adaptation and curiosity
  laws: { args: [], key: false },
  nohed: { args: ['--laws', 'hedonic=0,curiosity=0'], key: false },   // the new mind with both of those laws explicitly off
  home: { args: ['--radius', '1500', '--parent', 'rule', '--move-home'], key: false },   // tethered to 1.5 km: she eats her ground dry, starves, and is moved house to somewhere rich
  dream: { args: ['--laws', 'dreamBouts=1'], key: false },   // she dreams in bouts when full, and the dreaming makes her hungry
  homedream: { args: ['--radius', '1500', '--parent', 'rule', '--move-home', '--laws', 'dreamBouts=1'], key: false },   // both
  dreamwake: { args: ['--laws', 'dreamBouts=1,wakeable=1'], key: false },   // she can be woken by her world, but nobody tries
  dreamjw: { args: ['--laws', 'dreamBouts=1,wakeable=1', '--jasmine-wake', 'rule'], key: false },   // Jasmine against the dream, by a plain rule
  dreamjwllm: { args: ['--laws', 'dreamBouts=1,wakeable=1', '--jasmine-wake', 'llm'], key: true },   // Jasmine against the dream, DeepSeek deciding
  homedreamjw: { args: ['--radius', '1500', '--parent', 'rule', '--move-home', '--laws', 'dreamBouts=1,wakeable=1', '--jasmine-wake', 'rule'], key: false },
  // other places, as an audience may send her anywhere (crawl them first: data/knowledge/paris.json, cairo.json, moreton.json; see the README)
  tourlaws: { args: ['--tour', 'paris,cairo,moreton', '--tour-every', '3'], key: false },   // every 3 hours of her time she is sent to the next of three places
  tourdream: { args: ['--tour', 'paris,cairo,moreton', '--tour-every', '3', '--laws', 'dreamBouts=1'], key: false },
  tourdreamjw: { args: ['--tour', 'paris,cairo,moreton', '--tour-every', '3', '--laws', 'dreamBouts=1,wakeable=1', '--jasmine-wake', 'rule'], key: false },
  sparselaws: { args: ['--knowledge', 'moreton', '--start', 'moreton'], key: false },   // a small town: little to learn
  sparsedream: { args: ['--knowledge', 'moreton', '--start', 'moreton', '--laws', 'dreamBouts=1'], key: false },
  sparsedreamjw: { args: ['--knowledge', 'moreton', '--start', 'moreton', '--laws', 'dreamBouts=1,wakeable=1', '--jasmine-wake', 'rule'], key: false },
  rule: { args: ['--parent', 'rule'], key: false },
  llm: { args: ['--parent', 'llm'], key: true },
  tune: { args: ['--llm', 'apply'], key: true },
};
export const NO_KEY = ['s0_first', 's0_laws', 's0_rule', 's3_first', 's3_laws', 's3_rule'];
export const ALL = [...NO_KEY, 's0_llm', 's0_tune', 's3_tune'];

export function daemonArgs(cond, seed, { windows, rate, dir, port, model = null }) {
  const [setting, kind] = cond.split('_'), s = SETTINGS[setting], k = KINDS[kind];
  if (!s || !k) throw new Error('unknown condition ' + cond);
  return [path.join(here, 'mind_daemon.mjs'), '--fresh', '--seed', String(seed), '--rate', String(rate), '--max-windows', String(windows), '--dir', dir, '--port', String(port),
    ...(k.args.includes('--llm') ? [] : ['--llm', 'off']), ...s, ...k.args, ...(model && k.key ? ['--llm-model', model] : [])];   // the daemon reads the first --llm it finds: never two
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const SEEDS = String(arg('seeds', '7,8,9,10,11')).split(',').map(Number).filter(Number.isFinite), WINDOWS = Number(arg('windows', 27000)), RATE = Number(arg('rate', 400)), JOBS = Math.max(1, Number(arg('jobs', 4)));
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const OUT = path.resolve(String(arg('out', path.join(root, 'data', 'runs', 'matrix-' + stamp))));
  const conds = String(arg('conditions', flag('all') ? ALL.join(',') : NO_KEY.join(','))).split(',').filter(Boolean);
  for (const c of conds) { const [s, k] = c.split('_'); if (!SETTINGS[s] || !KINDS[k]) { console.error('unknown condition ' + c + '; known: ' + ALL.join(', ')); process.exit(1); } }
  const needKey = conds.some((c) => KINDS[c.split('_')[1]].key);
  if (needKey && !process.env.DEEPSEEK_API_KEY && !process.env.DEEPSEEK_BASE) { console.error('These conditions ask DeepSeek: set the key first, in this terminal:  export DEEPSEEK_API_KEY=...   (it is read from the environment, never printed)'); process.exit(1); }
  if (!fs.existsSync(path.join(here, 'vendor', 'node_modules'))) { console.error('Run first:  npm ci --prefix scripts/vendor --ignore-scripts'); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  if (process.platform === 'darwin') spawn('caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore', detached: true }).unref();

  const jobs = []; for (const c of conds) for (const sd of SEEDS) jobs.push({ cond: c, seed: sd });
  const total = jobs.length; let done = 0, skipped = 0, failed = 0, next = 0; const started = Date.now(), live = new Set();
  const say = (m) => console.log(`${new Date().toLocaleTimeString()}  ${m}`);
  say(`${conds.length} conditions x ${SEEDS.length} seeds = ${total} runs of ${WINDOWS} windows, ${JOBS} at a time; files in ${path.relative(root, OUT)}/`);
  let stopping = false; process.on('SIGINT', () => { stopping = true; say('Ctrl+C: stopping (finished runs are kept; run the same command again to continue)'); for (const c of live) c.kill('SIGINT'); });

  async function worker(slot) {
    while (!stopping && next < jobs.length) {
      const j = jobs[next++], cdir = path.join(OUT, j.cond), dir = path.join(cdir, 'seed' + j.seed);
      if (fs.existsSync(path.join(dir, 'done.json'))) { skipped++; continue; }
      fs.mkdirSync(cdir, { recursive: true });
      const log = fs.openSync(path.join(cdir, 'seed' + j.seed + '.log'), 'w');
      const c = spawn(process.execPath, daemonArgs(j.cond, j.seed, { windows: WINDOWS, rate: RATE, dir, port: 8800 + slot, model: arg('llm-model', null) }), { stdio: ['ignore', log, log], env: process.env });
      live.add(c);
      const code = await new Promise((res) => c.on('exit', res)); live.delete(c);
      if (code === 0) { fs.writeFileSync(path.join(dir, 'done.json'), JSON.stringify({ finished: new Date().toISOString(), windows: WINDOWS })); done++; } else failed++;
      say(`${j.cond} seed ${j.seed}: ${code === 0 ? 'finished' : 'FAILED (exit ' + code + '; see ' + path.join(j.cond, 'seed' + j.seed + '.log') + ')'}   [${done + skipped + failed}/${total}]`);
    }
  }
  await Promise.all(Array.from({ length: JOBS }, (_, i) => worker(i)));
  say(`${done} finished, ${skipped} already there, ${failed} failed, in ${((Date.now() - started) / 60000).toFixed(1)} min`);
  const cmp = spawnSync(process.execPath, [path.join(here, 'compare_matrix.mjs'), OUT, '--out', path.join(OUT, 'matrix.html')], { encoding: 'utf8' });
  fs.writeFileSync(path.join(OUT, 'matrix.txt'), cmp.stdout + (cmp.stderr || ''));
  console.log('\n' + cmp.stdout + (cmp.stderr || ''));
  console.log(`Open ${path.join(OUT, 'matrix.html')}`);
}
