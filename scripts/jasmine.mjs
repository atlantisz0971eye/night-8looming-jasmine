#!/usr/bin/env node
// Jasmine tells of Yasmine's joys and pains, offline, from a finished run: the telling in two manners, one after the other, of the
// same moments, each checked against the rows, and a page that sets them side by side.
//   export DEEPSEEK_API_KEY=...        (set by you, in this terminal)
//   node scripts/jasmine.mjs [--run data/runs/matrix-v2/s0_laws/seed7] [--moments 60] [--max-minutes 10] [--styles observer,lynch] [--llm-model deepseek-chat] [--out <run>/jasmine]
// The moments are chosen once (at least a third of them of pain: a long search, a deep one, a mood that falls, a disappointment, the start of a
// starvation; and of joy and turning points: a rescue, food she did not expect, the end of a starvation; an hour's summary, a place met for the first time) and saved in moments.json, so both manners tell the same ones.
// Each manner is given at most --max-minutes. A manner's lines are kept in <style>.jsonl as they come, so that running it again continues.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCSV } from './compare_runs.mjs';
import { STYLES, findEvents, pickMoments, packet, userPrompt, parseNarration, checkClaims, score } from '../web/jasmine.js';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function ask(system, user, temperature, model) {
  const r = await fetch((process.env.DEEPSEEK_BASE || 'https://api.deepseek.com') + '/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(45000),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
    body: JSON.stringify({ model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], temperature, max_tokens: 500, response_format: { type: 'json_object' } }),
  });
  if (!r.ok) throw new Error('DeepSeek answered ' + r.status);
  const data = await r.json();
  return (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
}

function sparkline(trace, w = 120, h = 28) {
  if (!trace.length) return '';
  const pts = trace.map((v, i) => `${((w * i) / Math.max(1, trace.length - 1)).toFixed(1)},${(h - 2 - (h - 4) * Math.min(1, Math.max(0, v))).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><polyline fill="none" stroke="#3dff8f" stroke-width="1.5" points="${pts}"/></svg>`;
}

export function renderReport({ runDir, moments, packets, styles, results, minutes }) {
  const done = moments.filter((m) => styles.every((s) => results[s].some((r) => r.id === m.id)));
  const summary = styles.map((s) => { const sc = score(results[s].filter((r) => done.some((m) => m.id === r.id))); return `<tr><td>${esc(STYLES[s].label)}</td><td>${sc.moments}</td><td>${sc.claims}</td><td>${sc.faithfulness == null ? '-' : (sc.faithfulness * 100).toFixed(0) + '%'}</td><td>${sc.silent}</td><td>${Math.round(sc.chars)}</td><td>${minutes[s] == null ? '-' : minutes[s].toFixed(1)}</td></tr>`; }).join('');
  const cards = done.map((m) => {
    const pk = packets[m.id], cols = styles.map((s) => {
      const r = results[s].find((x) => x.id === m.id);
      const claims = r.check.details.map((d) => `<li class="${d.ok ? 'ok' : 'no'}">${d.ok ? '✓' : '✗'} ${esc(d.about)} ${esc(d.sign)} <small>(${esc(d.event)}${d.ok ? '' : ': ' + esc(d.reason)})</small></li>`).join('');
      return `<div class="col"><h4>${esc(STYLES[s].label)}</h4><p class="tell">${esc(r.text)}</p><ul>${claims || '<li class="silent">no claims</li>'}</ul></div>`;
    }).join('');
    return `<section class="card"><div class="meta"><b>${esc(m.type.replace('_', ' '))}</b> · ${pk.moment.hours_of_her_time} h of her time · ${esc(pk.moment.at)}<br><small>energy ${pk.state.energy_start} → ${pk.state.energy_end} · hunger ${pk.state.hunger_mean} · mood ${pk.state.mood_p_mean} · fed ${pk.state.facts_learned}×</small> ${sparkline(pk.trace)}</div><div class="cols">${cols}</div></section>`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Jasmine tells</title><style>
:root{--bg:#030605;--fg:#efe6d2;--dim:#8d948c;--line:#1b9a6b;--red:#e0121f;--green:#3dff8f}body{background:var(--bg);color:var(--fg);font:14px "Courier New",monospace;max-width:1100px;margin:0 auto;padding:20px 16px}
h1{color:var(--red);letter-spacing:3px;font-weight:400;font-size:18px}h4{color:var(--red);letter-spacing:2px;font-weight:400;margin:0 0 6px}table{border-collapse:collapse;margin:12px 0}th,td{border:1px solid var(--line);padding:5px 10px;text-align:right}th:first-child,td:first-child{text-align:left}
.note{color:var(--dim)}.card{border:1px solid var(--line);margin:16px 0;padding:12px}.meta{margin-bottom:8px}small{color:var(--dim)}.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}.tell{line-height:1.5;margin:0 0 8px;font-size:15px}ul{list-style:none;padding:0;margin:0}li{font-size:12px}.ok{color:var(--green)}.no{color:var(--red)}.silent{color:var(--dim)}
</style></head><body><h1>JASMINE TELLS</h1><p class="note">Run ${esc(path.relative(root, runDir))}. The same ${done.length} moments, told in each manner and checked against the rows: every claim names an event and a sign, and the sign must be what the rows say (mood from the mean pleasure, energy from its change, hunger from the mean hunger, food from whether a fact was learned, over the five minutes either side). Faithfulness is the share of claims that hold; it does not measure beauty.</p>
<table><tr><th>manner</th><th>moments</th><th>claims</th><th>faithful</th><th>no claims</th><th>mean chars</th><th>minutes</th></tr>${summary}</table>${cards}</body></html>`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const RUN = path.resolve(String(arg('run', path.join(root, 'data', 'runs', 'matrix-v2', 's0_laws', 'seed7')))), OUT = path.resolve(String(arg('out', path.join(RUN, 'jasmine'))));
  const K = Number(arg('moments', 60)), MAXMIN = Number(arg('max-minutes', 10)), MODEL = String(arg('llm-model', process.env.DEEPSEEK_MODEL || 'deepseek-chat'));
  const styles = String(arg('styles', 'observer,lynch')).split(',').filter((s) => STYLES[s]);
  if (!styles.length) { console.error('--styles: observer, lynch'); process.exit(1); }
  if (!process.env.DEEPSEEK_API_KEY && !process.env.DEEPSEEK_BASE) { console.error('Set the key first, in this terminal:  export DEEPSEEK_API_KEY=...   (it is read from the environment, never printed)'); process.exit(1); }
  if (!fs.existsSync(path.join(RUN, 'rows.csv'))) { console.error('no rows.csv in ' + RUN); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  const rows = parseCSV(fs.readFileSync(path.join(RUN, 'rows.csv'), 'utf8'));
  const rescues = fs.existsSync(path.join(RUN, 'rescues.jsonl')) ? fs.readFileSync(path.join(RUN, 'rescues.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : [];
  const events = findEvents(rows, rescues), MF = path.join(OUT, 'moments.json');
  const moments = fs.existsSync(MF) ? JSON.parse(fs.readFileSync(MF, 'utf8')) : pickMoments(events, K);
  fs.writeFileSync(MF, JSON.stringify(moments, null, 1));
  const packets = Object.fromEntries(moments.map((m) => [m.id, packet(rows, m, events)]));
  const types = {}; for (const m of moments) types[m.type] = (types[m.type] || 0) + 1;
  console.log(`${moments.length} moments from ${path.relative(root, RUN)} (${rows.length} windows): ${Object.entries(types).map(([t, n]) => `${n} ${t}`).join(', ')}`);

  const results = {}, minutes = {};
  for (const s of styles) {
    const file = path.join(OUT, s + '.jsonl'), have = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    results[s] = have; const t0 = Date.now(); let failed = 0;
    console.log(`\n${STYLES[s].label}: ${have.length} already told, telling the rest (at most ${MAXMIN} minutes)`);
    for (const m of moments) {
      if (have.some((r) => r.id === m.id)) continue;
      if ((Date.now() - t0) / 60000 >= MAXMIN) { console.log('  time is up'); break; }
      const pk = packets[m.id], prev = results[s].slice(-2).map((r) => r.text);
      let raw = '', adv;
      try { raw = await ask(STYLES[s].system, userPrompt(pk, prev), STYLES[s].temperature, MODEL); adv = parseNarration(raw); } catch (e) { adv = { ok: false, error: String(e.message || e) }; }
      if (!adv.ok) { failed++; console.log(`  ${m.id}: no usable answer (${adv.error})`); continue; }
      const check = checkClaims(rows, pk, adv.claims), rec = { id: m.id, n: m.n, type: m.type, text: adv.text, claims: adv.claims, check };
      results[s].push(rec); fs.appendFileSync(file, JSON.stringify(rec) + '\n');
      console.log(`  ${m.id}: ${check.valid}/${check.total} claims hold  ${adv.text.slice(0, 90)}${adv.text.length > 90 ? '…' : ''}`);
    }
    minutes[s] = (Date.now() - t0) / 60000;
    const sc = score(results[s]); console.log(`  ${STYLES[s].label}: ${sc.moments} told, ${sc.claims} claims, ${sc.faithfulness == null ? '-' : (sc.faithfulness * 100).toFixed(0) + '% hold'}, ${failed} unusable answers, ${minutes[s].toFixed(1)} min`);
  }
  fs.writeFileSync(path.join(OUT, 'report.html'), renderReport({ runDir: RUN, moments, packets, styles, results, minutes }));
  console.log(`\nOpen ${path.join(OUT, 'report.html')}`);
}
