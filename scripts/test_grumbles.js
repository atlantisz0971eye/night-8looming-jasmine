#!/usr/bin/env node
// Offline test of api/grumbles.js with a stubbed fetch. Run: node scripts/test_grumbles.js
const assert = require('assert');
const grumbles = require('../api/grumbles');

const stops = { stopPoints: [{ commonName: 'North Acton Underground Station', distance: 900, lines: [{ id: 'central', name: 'Central' }] }, { commonName: 'Acton Main Line', distance: 140, lines: [{ id: 'elizabeth', name: 'Elizabeth line' }] }] };
const status = [
  { id: 'central', name: 'Central', lineStatuses: [{ statusSeverityDescription: 'Minor Delays', reason: 'Central Line: Minor delays between North Acton and West Ruislip due to train cancellations.' }] },
  { id: 'elizabeth', name: 'Elizabeth line', lineStatuses: [{ statusSeverityDescription: 'Good Service' }] },
  { id: 'x', name: 'X', lineStatuses: [{ statusSeverityDescription: 'Special Service', reason: 'https://www.nationalrail.co.uk/foo' }] },
];
const roads = [
  { point: '[-0.2670,51.5170]', location: '[A40] WESTERN AVENUE (W3 ) (Ealing)', comments: 'Temporary traffic lights <b>for</b> cable works.', currentUpdate: 'Expect delays', severity: 'Moderate', endDateTime: '2026-12-01T00:00:00Z' },
  { point: '[-0.5,51.9]', location: 'FAR AWAY', comments: 'x' },
  { point: '', location: 'no point' },
];
global.fetch = async (url) => ({
  ok: true,
  json: async () => (url.includes('/StopPoint') ? stops : url.includes('/Status') ? status : roads),
});

(async () => {
  const out = await grumbles.gather(51.5167, -0.2667);
  const lines = out.grumbles.filter((g) => g.kind === 'line');
  assert.strictEqual(lines.length, 1, 'good service and bare links are not grumbles');
  assert(lines[0].text.includes('Minor delays between North Acton'));
  const works = out.grumbles.filter((g) => g.kind === 'roadworks');
  assert.strictEqual(works.length, 1, 'only roadworks within reach');
  assert.strictEqual(works[0].where, 'Western Avenue', 'tidied place name');
  assert(!/<|>/.test(works[0].what) && works[0].until === '2026-12-01');
  assert(out.credit.includes('TfL'));

  assert.strictEqual(grumbles.prettyPlace('[A3] WANDSWORTH HIGH STREET (SW18 ) (Wandsworth)'), 'Wandsworth High Street');
  console.log('grumbles ok');
})().catch((e) => { console.error(e); process.exit(1); });
