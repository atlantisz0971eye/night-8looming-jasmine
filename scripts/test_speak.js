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
  const r = await call({ text: 'Mm. Hold on.', previous: 'Before.', next: 'After.' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.headers['content-type'], 'audio/mpeg');
  assert(calls[0].url.startsWith('https://api.elevenlabs.io/v1/text-to-speech/voice123?'));
  assert.strictEqual(calls[0].opts.headers['xi-api-key'], 'xi-fake');
  assert.strictEqual(calls[0].body.model_id, 'eleven_v4_turbo', 'current model by default');
  assert.strictEqual(calls[0].body.previous_text, 'Before.', 'neighbouring sentences are passed on');
  assert.strictEqual(calls[0].body.next_text, 'After.');
  assert(calls[0].body.voice_settings.stability > 0, 'one steady delivery');

  // Jasmine, the one you talk to, has a voice of her own when one is set; otherwise she has the narrator's
  calls.length = 0; global.fetch = async (url, opts) => { calls.push({ url: String(url) }); return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1]) }; };
  await call({ text: 'hello', voice: 'jasmine' }); assert(calls[0].url.includes('/voice123?'), 'no voice of her own set: the narrator\'s');
  process.env.ELEVENLABS_JASMINE_VOICE_ID = 'jas999'; await call({ text: 'hello', voice: 'jasmine' }); await call({ text: 'hello' });
  assert(calls[1].url.includes('/jas999?') && calls[2].url.includes('/voice123?'), 'her own voice only when she is the one asking'); delete process.env.ELEVENLABS_JASMINE_VOICE_ID;

  // a model that refuses the neighbouring text, then the voice settings: it is retried with less each time
  calls.length = 0;
  global.fetch = async (url, opts) => { const b = JSON.parse(opts.body); calls.push(b); return b.previous_text || b.voice_settings ? { ok: false, status: 422 } : { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([9]).buffer }; };
  const retry = await call({ text: 'x', previous: 'p', next: 'n' });
  assert.strictEqual(retry.status, 200);
  assert.strictEqual(calls.length, 3);
  assert(calls[1].voice_settings && !calls[1].previous_text, 'second try drops the neighbours');
  assert(!calls[2].voice_settings, 'third try drops the settings too');

  // other failures stay failures: the reason from ElevenLabs comes through, the key never does
  global.fetch = async () => ({ ok: false, status: 404, text: async () => JSON.stringify({ detail: { status: 'voice_not_found', message: 'A voice with the voice_id voice123 was not found. key xi-fake' } }) });
  const bad = await call({ text: 'x' });
  assert.strictEqual(bad.status, 502);
  assert(/404/.test(bad.body) && /voice_not_found/.test(bad.body), 'reason is passed on');
  assert(!/xi-fake/.test(bad.body), 'the key is masked');
  global.fetch = async () => ({ ok: false, status: 500, text: async () => 'not json' });
  assert.strictEqual((await call({ text: 'x' })).status, 502);

  process.env.ELEVENLABS_MODEL = 'eleven_flash_v2_5';
  delete require.cache[require.resolve('../api/speak')];
  const speak2 = require('../api/speak');
  global.fetch = async (u, o) => { calls.push(JSON.parse(o.body)); return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1]).buffer }; };
  calls.length = 0;
  await new Promise((resolve) => speak2({ method: 'POST', headers: { 'x-ants-code': 'test' }, body: { text: 'x' } }, { setHeader() {}, end: resolve }));
  assert.strictEqual(calls[0].model_id, 'eleven_flash_v2_5', 'ELEVENLABS_MODEL overrides');
  console.log('speak: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
