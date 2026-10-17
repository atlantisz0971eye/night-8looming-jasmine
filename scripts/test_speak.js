#!/usr/bin/env node
// Offline test of api/speak.js with a stubbed fetch. Run: node scripts/test_speak.js
process.env.ANTS_ACCESS_CODE = 'test';
process.env.ELEVENLABS_API_KEY = 'xi-fake';
process.env.ELEVENLABS_VOICE_ID = 'voice123';
const assert = require('assert');
const speak = require('../api/speak');

function call(body, headers = { 'x-ants-code': 'test' }) {
  return new Promise((resolve) => {
    const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { resolve({ status: this.statusCode, headers: this.headers, body: b }); } };
    speak({ method: 'POST', headers, body }, res);
  });
}

(async () => {
  assert.strictEqual((await call({ text: 'hi' }, {})).status, 401, 'needs the access code');
  const calls = [];
  global.fetch = async (url, opts) => { calls.push({ url: String(url), opts, body: JSON.parse(opts.body) }); return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }; };
  const r = await call({ text: 'Mm. Hold on.', tag: 'dream' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.headers['content-type'], 'audio/mpeg');
  assert(calls[0].url.startsWith('https://api.elevenlabs.io/v1/text-to-speech/voice123?'));
  assert.strictEqual(calls[0].opts.headers['xi-api-key'], 'xi-fake');
  assert.strictEqual(calls[0].body.model_id, 'eleven_v4_turbo', 'current model by default');
  assert(calls[0].body.voice_settings.style > 0.5, 'dream is delivered looser');

  // a model that refuses the voice settings: retry once without them
  calls.length = 0;
  global.fetch = async (url, opts) => { const b = JSON.parse(opts.body); calls.push(b); return b.voice_settings ? { ok: false, status: 422 } : { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([9]).buffer }; };
  const retry = await call({ text: 'x', tag: 'fact' });
  assert.strictEqual(retry.status, 200);
  assert.strictEqual(calls.length, 2);
  assert(!calls[1].voice_settings);

  // other failures stay failures, with no detail leaked
  global.fetch = async () => ({ ok: false, status: 401 });
  const bad = await call({ text: 'x' });
  assert.strictEqual(bad.status, 502);
  assert(!/xi-fake/.test(bad.body));

  process.env.ELEVENLABS_MODEL = 'eleven_flash_v2_5';
  delete require.cache[require.resolve('../api/speak')];
  const speak2 = require('../api/speak');
  global.fetch = async (u, o) => { calls.push(JSON.parse(o.body)); return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1]).buffer }; };
  calls.length = 0;
  await new Promise((resolve) => speak2({ method: 'POST', headers: { 'x-ants-code': 'test' }, body: { text: 'x' } }, { setHeader() {}, end: resolve }));
  assert.strictEqual(calls[0].model_id, 'eleven_flash_v2_5', 'ELEVENLABS_MODEL overrides');
  console.log('speak: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
