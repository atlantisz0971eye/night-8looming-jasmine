// The talking loop must never be held up for ever: a voice that does not finish a sentence, a model that does not answer, an answer with nothing in it, a clip that never ends,
// an error in one turn. Run: node scripts/test_engine.mjs
import assert from 'assert';
import { Engine, splitSentences } from '../web/engine.js';
import { Voice } from '../web/voice.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(10); } return false; };
const ctx = () => ({ candidates: [], places_around: [], place: { name: 'The Rocket' } });
const make = (voice, over = {}) => {
  const said = [], logs = [];
  const e = new Engine({ voice, getCode: () => 'x', hooks: { log: (m) => logs.push(m), getContext: ctx, applyGo: () => {}, onSentence: (t) => said.push(t) } });
  e.minRefillGapMs = 20; e.speechBudget = () => 60; Object.assign(e, over);
  return { e, said, logs };
};

// ---- a voice that never reports the end of a sentence: she is cut off and goes on
{
  let stopped = 0;
  const voice = { say: () => new Promise(() => {}), prepare: () => null, stop: () => { stopped++; } };
  const { e, said, logs } = make(voice);
  e.start();
  assert(await until(() => said.length >= 3), 'she goes on past sentences the voice never finishes: ' + said.length);
  e.stop();
  assert(e.stuck >= 2 && stopped >= 2 && logs.some((l) => /did not finish a sentence/.test(l)), 'and says so: ' + e.stuck);
  assert(e.status().stuck === e.stuck && e.status().epoch === 0, 'the status can be read');
}

// ---- a model that never answers: the request is given up, and offline lines go on
{
  const realFetch = globalThis.fetch; let calls = 0;
  globalThis.fetch = (url, o) => { calls++; return new Promise((_, rej) => { o.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'TimeoutError' }))); }); };
  const voice = { say: async () => {}, prepare: () => null, stop: () => {} };
  const { e, said, logs } = make(voice, { modelTimeoutMs: 60, speechBudget: () => 5000 }); e.useModel = true;
  e.start();
  assert(await until(() => said.length >= 2, 4000), 'a model that does not answer does not stop her');
  e.stop(); globalThis.fetch = realFetch;
  assert(logs.some((l) => /did not answer in time/.test(l)) && calls >= 1, 'the timeout is logged: ' + logs.slice(0, 3));
}

// ---- a model that answers with nothing: offline lines, and no storm of requests
{
  const realFetch = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; return { ok: true, json: async () => ({ say: '  ', go_to: 'keep', thread: '', provider: 'stub' }) }; };
  const voice = { say: async () => { await sleep(150); }, prepare: () => null, stop: () => {} };
  const { e, said, logs } = make(voice, { speechBudget: () => 5000 }); e.minRefillGapMs = 700; e.useModel = true;
  const t0 = Date.now(); e.start();
  assert(await until(() => said.length >= 2, 4000), 'an empty answer is not the end of her');
  const secs = (Date.now() - t0) / 1000; e.stop(); globalThis.fetch = realFetch;
  assert(logs.some((l) => /the model said nothing/.test(l)) && calls <= Math.ceil(secs / 0.7) + 1, `no request storm: ${calls} requests in ${secs.toFixed(1)} s`);
}

// ---- an error in one turn of the loop does not end it
{
  let n = 0;
  const voice = { say: async () => { if (++n === 1) throw new Error('the voice broke'); }, prepare: () => null, stop: () => {} };
  const { e, said, logs } = make(voice, { speechBudget: () => 5000 });
  e.start();
  assert(await until(() => said.length >= 3 && logs.some((l) => /the voice broke/.test(l)), 4000), 'a failed sentence is logged and she goes on');
  e.stop();
}

// ---- the phone's voice never reports the end of a phrase, and a clip never ends: both are let go
{
  const spoken = []; let cancelled = 0;
  globalThis.window = { speechSynthesis: {} };
  globalThis.speechSynthesis = { speak: (u) => spoken.push(u), cancel: () => { cancelled++; }, speaking: false };
  globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const v = new Voice({ getCode: () => '' }); v.phraseBudgetMs = () => 40;
  const t0 = Date.now(); await v.say('A long way, round the corner. And then another.', null);
  assert(spoken.length >= 3 && v.stalled === spoken.length && cancelled >= 3 && Date.now() - t0 < 3000, `each phrase is let go when its end is never reported: ${spoken.length} phrases, ${v.stalled} cut off`);

  const urls = []; globalThis.URL.revokeObjectURL = (u) => urls.push(u);
  globalThis.Audio = class { play() { return new Promise(() => {}); } pause() {} };
  const w = new Voice({ getCode: () => '' }); w.clipBudgetMs = 40;
  const t1 = Date.now(); await w.playUrl('blob:x', 0);
  assert(Date.now() - t1 < 1500 && w.stalled === 1 && urls.includes('blob:x'), 'a clip that never ends is let go, and its memory freed');
}

// ---- audio fetched for sentences that are dropped (she was interrupted) or came too late is let go, not kept for ever
{
  const freed = []; globalThis.URL.revokeObjectURL = (u) => freed.push(u);
  const v = new Voice({ getCode: () => '' });
  const e = new Engine({ voice: v, getCode: () => '', hooks: { log: () => {}, getContext: () => ({}), applyGo: () => {}, onSentence: () => {} } });
  e.queue.push({ text: 'One.', audio: Promise.resolve('blob:a') }, { text: 'Two.', audio: Promise.resolve(null) }, { text: 'Three.' });
  e.interrupt('test'); await sleep(10);
  assert(e.queue.length === 0 && freed.join() === 'blob:a', 'an interrupt lets go of the clips fetched for what it dropped: ' + freed.join());
  e.queue.push({ text: 'Four.', audio: Promise.resolve('blob:b') }); e.reset(); await sleep(10);
  assert(freed.includes('blob:b'), 'and so does a reset');
}

assert.deepStrictEqual(splitSentences('Mm. The street is wet and the lamp hums.'), ['Mm. The street is wet and the lamp hums.'], 'splitting is as before');
console.log('engine: all checks passed');
