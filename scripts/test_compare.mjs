// Offline test of the run comparison. Run: node scripts/test_compare.mjs
import assert from 'assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Session } from '../web/session.js';
import { toCSV } from '../web/affect.js';
import { parseCSV, loadRun, compare, renderHTML, MEASURES } from './compare_runs.mjs';

// csv with quotes, commas and a quote inside a value
const t = parseCSV('a,b,c\n1,"x, y",3\n4,"say ""hi""",6\n');
assert(t.length === 2 && t[0].b === 'x, y' && t[1].b === 'say "hi"' && t[1].c === '6', 'csv is read properly');

const pois = [{ name: 'The Rocket', class: 'pub', lat: 51.511, lon: -0.2446 }, { name: 'Local Museum', class: 'museum', lat: 51.514, lon: -0.24 }, { name: 'Old Bank', class: 'monument', lat: 51.509, lon: -0.247 }];
const io = { pois: async () => pois, knowledge: async () => ({ places: pois.map((p) => ({ name: p.name, lat: p.lat, lon: p.lon, facts: Array.from({ length: 5 }, (_, k) => `${p.name} fact ${k}: a sentence long enough to count as a fact about the place.`) })) }) };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cmp-'));
async function run(name, seed, n, llm) {
  const s = new Session({ seed, io }); const rows = [];
  for (let i = 0; i < n; i++) { const r = await s.step(); if (r) rows.push(r); }
  const d = path.join(tmp, name); fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, 'rows.csv'), toCSV(rows) + '\n'); fs.writeFileSync(path.join(d, 'run.json'), JSON.stringify({ seed, llm }));
  if (llm !== 'off') fs.writeFileSync(path.join(d, 'supervisor.jsonl'), JSON.stringify({ n: 40, mode: llm, ok: true, diagnosis: 'fine <b>', proposals: [{ dial: 'tau0', from: 500, to: 600, reason: 'r' }], applied: llm === 'apply' ? [{}] : [] }) + '\n');
  return d;
}
const a = await run('rawA', 1, 160, 'off'), b = await run('rawB', 2, 150, 'off'), c = await run('sup', 1, 200, 'apply');
const runs = [a, b, c].map(loadRun), names = ['raw', 'raw 2', 'supervised'];
assert(runs[0].rows.length === 160 && runs[2].reports.length === 1, 'runs are loaded');
const cmp = compare(runs, names);
assert(cmp.N === 150, 'compared over the shortest run: ' + cmp.N);
for (const [k] of MEASURES) assert(Number.isFinite(cmp.table[0][k]) && Number.isFinite(cmp.table[2][k]), 'measure ' + k + ' is a number');
assert(cmp.noise && Number.isFinite(cmp.noise.energy_mean), 'two raw runs give a noise baseline');
{ // forgotten per 100 windows is the number forgotten over the run (the column is per window), not last minus first
  const m = MEASURES.find(([k]) => k === 'forgot_per100')[3], rs = [0, 1, 0, 1, 0, 0, 0, 0, 0, 0].map((forgot) => ({ forgot: String(forgot) }));
  assert(Math.abs(m(rs) - 20) < 1e-9, 'forgot_per100 counts every window: ' + m(rs));
}
assert(compare([runs[0], runs[2]], ['a', 'b']).noise === null, 'one raw run gives none');
// the same seed and no supervisor give the same run: there is no noise from anywhere else
const a2 = loadRun(await run('rawA2', 1, 160, 'off'));
assert(compare([runs[0], a2], ['x', 'y']).table.every((r) => r.energy_mean === compare([runs[0], a2], ['x', 'y']).table[0].energy_mean), 'same seed, same run');
const html = renderHTML(runs, names, cmp);
assert(html.includes('<svg') && html.includes('supervised') && html.includes('noise') && html.includes('fine &lt;b&gt;') && !html.includes('fine <b>'), 'the report is a page, and the model\'s words are escaped');
console.log('compare: all checks passed');
