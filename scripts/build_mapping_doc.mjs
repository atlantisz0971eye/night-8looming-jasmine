#!/usr/bin/env node
// Writes docs/mapping.md from web/mapping.js, so that the table that is checked and the table that is read are one.
//   node scripts/build_mapping_doc.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAPPING, GAPS, TYPES } from '../web/mapping.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export function render() {
  const count = (t) => MAPPING.filter((m) => m.type === t).length;
  const out = [];
  out.push('# Yasmine and the training of a real model: what corresponds to what', '',
    'Generated from `web/mapping.js` by `node scripts/build_mapping_doc.mjs`; edit that file, not this one. `node scripts/test_mapping.mjs` checks the table against the rows she writes and checks some rows on a real SGD run.', '',
    '## How to read it', '',
    'Every thing in Yasmine\'s small mind that has a counterpart in real training is listed with **the kind of correspondence**, so that none is assumed:', '',
    ...Object.entries(TYPES).map(([k, v]) => `- **${k}, ${v}.** ${{ H: 'The same operation or arithmetic, only smaller or simpler. Can be checked by running both.', F: 'It does the same job in the learning, by another mechanism. What is the same and what is not is written down.', A: 'A correspondence we chose, for expression. No mechanism is claimed. It comes with the picture or sound it is drawn as.', X: 'No counterpart (see the gaps at the end).' }[k]}`),
    '',
    '**Evidence** is `literature` (a paper was found for it by search, at the level of the abstract; the paper itself is still to be read), `textbook` (standard machine learning, not looked up here) or `proposal` (ours, with nothing behind it yet). **Tested** is `toy` (a toy SGD run), `log` (the training log of a real small network, scripts/real_training), `code` (a unit test of her mind, named), or none; some are tested more than one way.', '',
    `Counts: ${count('H')} homologous, ${count('F')} functional analogues, ${count('A')} artistic. Of the ${MAPPING.length}, ${MAPPING.filter((m) => m.tested).length} are tested and ${MAPPING.filter((m) => m.evidence === 'literature').length} have a paper behind them.`, '');
  for (const t of ['H', 'F', 'A']) {
    out.push(`## ${t}: ${TYPES[t]}`, '');
    for (const m of MAPPING.filter((x) => x.type === t)) {
      out.push(`### ${m.id}`, '', `- **In Yasmine:** ${m.yasmine}`, `- **In real training:** ${m.real}`, `- **The same:** ${m.same}`, `- **Not the same:** ${m.differs}`,
        `- **Evidence:** ${m.evidence}${m.refs ? ' (' + m.refs.join('; ') + ')' : ''}`, `- **Tested:** ${m.tested ? m.tested.split('+').map((t) => (t === 'code' ? 'code, ' + m.testFile : t === 'log' ? 'a real training log' : 'a toy SGD run')).join('; ') : 'no'}`,
        ...(m.log ? [`- **On the real training log:** ${m.log}`] : []),
        ...(m.columns.length ? [`- **Read in rows.csv:** ${m.columns.map((c) => '`' + c + '`').join(', ')}`] : []), ...(m.visual ? [`- **Drawn or heard as (an artistic choice):** ${m.visual}`] : []), '');
    }
  }
  out.push('## X: what real training has that Yasmine has nothing like', '', 'Listed so that the artwork does not borrow them without saying.', '', ...GAPS.map((g) => `- ${g}`), '');
  return out.join('\n');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { fs.writeFileSync(path.join(root, 'docs', 'mapping.md'), render()); console.log('wrote docs/mapping.md (' + MAPPING.length + ' rows)'); }
