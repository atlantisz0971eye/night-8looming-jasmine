#!/usr/bin/env node
// One polite crawl of Wikipedia for the neighbourhood the background mind walks in, saved to a file, so that it never
// needs to ask Wikipedia again (no 429, and every run is told the same things). Takes a few minutes.
//   node scripts/build_knowledge_cache.mjs [--lat 51.5102] [--lon -0.2446] [--radius 7000] [--step 2500] [--langs en] [--out data/knowledge/london.json] [--delay 1000]
// --langs: the Wikipedias to read, the place's own first (default: English only; 'auto' asks which languages the place speaks, as the live mind does)
// Text is Wikipedia's (CC BY-SA 4.0): the file says so. Schools, nurseries and clinics are left out, as everywhere in the project.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const knowledge = require('../api/knowledge.js');
const wiki = require('../api/_wiki.js');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const lat = Number(arg('lat', 51.5102)), lon = Number(arg('lon', -0.2446)), radius = Number(arg('radius', 7000)), delay = Number(arg('delay', 1000)), step = Number(arg('step', 2500));
const out = path.resolve(arg('out', path.join(root, 'data', 'knowledge', 'london.json')));
const langsArg = String(arg('langs', 'en'));
const langs = langsArg === 'auto' ? await wiki.languagesFor(lat, lon) : langsArg.split(',').map((x) => x.trim()).filter(Boolean);
console.log(`languages: ${langs.join(', ')}`);
console.log(`crawling Wikipedia within ${radius} m of ${lat}, ${lon}, one request every ${delay} ms...`);
let lastLine = '';
const articles = await knowledge.crawlArea({
  lat, lon, radius, step, delayMs: delay, langs,
  onProgress: (p) => { const line = p.waiting ? `refused (${p.why}), waiting ${p.waiting} s` : `${p.stage} ${p.done}/${p.of}${p.articles ? ', ' + p.articles + ' articles' : ''}${p.kept ? ', kept ' + p.kept : ''}`; if (line !== lastLine) { process.stdout.write('\r' + line.padEnd(70)); lastLine = line; } },
});
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ center: { lat, lon }, radius, langs, built: new Date().toISOString(), credit: 'Wikipedia contributors (CC BY-SA 4.0)', articles }));
console.log(`\nsaved ${articles.length} articles, ${articles.reduce((s, a) => s + a.facts.length, 0)} facts, to ${path.relative(root, out)}`);
