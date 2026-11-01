#!/usr/bin/env node
// Writes web/data/food_index.json: where there are facts to be told, for the page's own mind (the background mind reads data/knowledge/london15.json itself).
// One row per article: [name, lat, lon, number of facts]. Run again when the knowledge file is made again:  node scripts/build_food_index.mjs [data/knowledge/london15.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
export function foodRows(articles) {
  return (articles || []).filter((a) => a && a.name && Number.isFinite(a.lat) && Number.isFinite(a.lon) && (a.facts || []).length > 0)
    .map((a) => [a.name, Math.round(a.lat * 1e4) / 1e4, Math.round(a.lon * 1e4) / 1e4, a.facts.length]);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const src = path.resolve(process.argv[2] || path.join(root, 'data', 'knowledge', 'london15.json')), out = path.join(root, 'web', 'data', 'food_index.json');
  const rows = foodRows(JSON.parse(fs.readFileSync(src, 'utf8')).articles);
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(rows));
  console.log(`${rows.length} articles -> ${path.relative(root, out)} (${Math.round(fs.statSync(out).size / 1024)} kB)`);
}
