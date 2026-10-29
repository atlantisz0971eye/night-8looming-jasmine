#!/usr/bin/env node
// Pretends to be the ESP eye: posts a plausible sensor window to the background mind every few seconds, so the whole
// path (receive, validate, learn, show) can be tried before the hardware exists. See docs/esp_protocol.md.
//   node scripts/fake_esp.mjs [--url http://127.0.0.1:8766] [--every 10] [--code ...] [--count 0]
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const URL_ = arg('url', 'http://127.0.0.1:8766') + '/sense', EVERY = Number(arg('every', 10)), CODE = arg('code', process.env.ANTS_ACCESS_CODE || ''), COUNT = Number(arg('count', 0));
const KEYS = ['luminance_mean', 'luminance_contrast', 'saturation_mean', 'hue_variety', 'edge_density', 'frame_change', 'loudness_rel', 'centroid_norm', 'flatness', 'onset_norm'];
let t = 0, sent = 0;
const wave = (p, a, c) => Math.min(1, Math.max(0, c + a * Math.sin(t / p) + (Math.random() - 0.5) * 0.05));
async function once() {
  t += 1;
  const features = Object.fromEntries(KEYS.map((k, i) => [k, wave(7 + i * 3, 0.25, 0.4)]));
  features.hue_dominant = Math.round(180 + 120 * Math.sin(t / 11));
  const res = await fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/json', ...(CODE ? { 'x-ants-code': CODE } : {}) }, body: JSON.stringify({ device: 'fake-esp', features, battery: Math.max(5, 100 - Math.floor(t / 4)), rssi: -55 - Math.round(Math.random() * 10) }) });
  console.log(new Date().toLocaleTimeString(), res.status, (await res.text()).slice(0, 80));
  if (++sent === COUNT) process.exit(0);
}
console.log('posting to', URL_, 'every', EVERY, 's');
await once(); setInterval(() => once().catch((e) => console.error('failed:', e.message)), EVERY * 1000);
