#!/usr/bin/env node
// Writes the replay file for the body page (web/body.html) from a finished run: its saved graph and its rows.
//   node scripts/export_body_replay.mjs [--run data/runs/matrix-v2/s0_laws/seed7] [--out web/replay/body.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCSV } from './compare_runs.mjs';
import { buildReplay } from '../web/body.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const run = path.resolve(arg('run', path.join(root, 'data', 'runs', 'matrix-v2', 's0_laws', 'seed7'))), out = path.resolve(arg('out', path.join(root, 'web', 'replay', 'body.json')));
  const state = JSON.parse(fs.readFileSync(path.join(run, 'state.json'), 'utf8')), rows = parseCSV(fs.readFileSync(path.join(run, 'rows.csv'), 'utf8'));
  const replay = buildReplay(state, rows, { source: path.relative(root, run) });
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(replay));
  console.log(`wrote ${path.relative(root, out)}: ${replay.nodes.length} rooms, ${replay.edges.length} corridors, ${replay.states.length} states, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
}
