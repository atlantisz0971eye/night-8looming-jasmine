// Offline test of listening in web/jasmine_ui.js: a fake recogniser, a fake voice and a fake server. Run: node scripts/test_listening.mjs
import assert from 'assert';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const el = (extra = {}) => ({ value: '', textContent: '', hidden: false, disabled: false, checked: false, className: '', classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, focus() {}, scrollTop: 0, scrollHeight: 0, ...extra });
const els = { 'jas-headphones': el(), 'jas-talk': el(), 'jas-text': el(), 'jas-send': el(), 'jas-note': el(), 'jas-say': el(), 'jas-lang': el({ value: 'en-GB' }), 'jas-code-row': el(), 'jas-code': el(), 'jas-open': el(), 'jas-live': el() };
let recs = [], cancels = 0, asked = [], replyDelay = 0;
class FakeRec { constructor() { recs.push(this); this.on = false; } start() { this.on = true; } stop() { this.on = false; setTimeout(() => this.onend && this.onend(), 0); }
  // results: [[text, isFinal], ...] since the last call (resultIndex = 0 over this batch)
  say(list) { const results = list.map(([t, f]) => Object.assign([{ transcript: t }], { isFinal: f })); this.onresult({ resultIndex: 0, results }); } }
let speakingNow = null;
globalThis.window = globalThis; globalThis.SpeechRecognition = FakeRec;
globalThis.document = { getElementById: (id) => els[id] || null, createElement: () => el(), body: { classList: { toggle() {} } } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
Object.defineProperty(globalThis, 'navigator', { value: { language: 'en-GB' }, configurable: true });
globalThis.speechSynthesis = { cancel() { cancels++; if (speakingNow) { const u = speakingNow; speakingNow = null; u.onend && u.onend(); } }, getVoices: () => [], speak(u) { speakingNow = u; } };
globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
globalThis.Audio = class { play() { return Promise.resolve(); } pause() {} };
globalThis.URL.createObjectURL = () => 'blob:x';
globalThis.fetch = async (url, opts) => {
  if (String(url).includes('/api/jasmine')) { const b = JSON.parse(opts.body); asked.push(b.utterance); if (replyDelay) await sleep(replyDelay); return { ok: true, status: 200, json: async () => ({ say: 'She is asleep now, dreaming of a theatre.', actions: [], dropped: [] }) }; }
  return { ok: false, status: 401, json: async () => ({ error: 'access code required' }) };   // no real voice: the phone's voice speaks
};
const { initJasmine } = await import('../web/jasmine_ui.js');
const ui = initJasmine({ code: () => '', cands: async () => [], state: () => ({}), setCode() {} });
const last = () => recs[recs.length - 1];

(async () => {
  // TALK: a breath in the middle is not the end of the question
  ui.toggleListen(); assert(last().on, 'TALK listens');
  last().say([['take her', true]]); await sleep(500); last().say([['to Soho', true]]);
  await sleep(700); assert.strictEqual(asked.length, 0, 'not sent at the first breath');
  await sleep(800); assert.deepStrictEqual(asked, ['take her to Soho'], 'sent once, whole, after the pause: ' + JSON.stringify(asked));
  await sleep(50); assert(speakingNow, 'she answers aloud');
  speechSynthesis.cancel(); await sleep(20);
  // OPEN MIC through a speaker (the default): while she speaks the microphone is shut, so she never hears herself
  ui.setOpen(true); await sleep(10); asked.length = 0;
  last().say([['what is she doing', true]]); await sleep(1400);
  assert.deepStrictEqual(asked, ['what is she doing']); await sleep(50);
  assert(speakingNow, 'she is speaking');
  assert(!recs.some((r) => r.on), 'and nothing is listening while she does');
  last().say([['she is a sleep now dreaming', false]]); await sleep(1300);   // a recogniser still closing as she starts
  assert.strictEqual(asked.length, 1, 'what it heard of her is not asked');
  speechSynthesis.cancel(); await sleep(800);
  assert(last().on, 'when she has finished, the microphone opens again');
  last().say([['she is asleep now dreaming of a theatre', true]]); await sleep(1300);
  assert.strictEqual(asked.length, 1, 'her last words still in the room are dropped');
  ui.toggleListen(); await sleep(10);   // (open mic: a tap on TALK closes it)
  // with headphones on: she listens while she speaks, and can be interrupted
  els['jas-headphones'].checked = true; els['jas-headphones'].onchange();
  ui.setOpen(true); await sleep(10); asked.length = 0;
  last().say([['tell me about her', true]]); await sleep(1400);
  assert.deepStrictEqual(asked, ['tell me about her']); await sleep(50);
  assert(speakingNow && last().on, 'headphones: she speaks and listens');
  const c0 = cancels;
  last().say([['she is asleep now', false]]); await sleep(30);
  assert(speakingNow && cancels === c0, 'her own words heard back do not stop her');
  await sleep(1300); assert.strictEqual(asked.length, 1, 'and are not asked as a question');
  last().say([['wait wake her up', false]]); await sleep(30);
  assert(!speakingNow && cancels > c0, 'someone talking over her stops her');
  await sleep(1300); assert.deepStrictEqual(asked.slice(-1), ['wait wake her up'], 'and what they said is asked');
  // while she is thinking, what is said waits and is asked after
  await sleep(1600); speechSynthesis.cancel(); replyDelay = 1500; asked.length = 0;
  last().say([['is she hungry', true]]); await sleep(1300);
  assert.deepStrictEqual(asked, ['is she hungry']);
  last().say([['and where is she', true]]); await sleep(1300);
  assert.strictEqual(asked.length, 1, 'not sent while she is thinking');
  await sleep(1200); speechSynthesis.cancel(); await sleep(1600);
  assert.deepStrictEqual(asked, ['is she hungry', 'and where is she'], 'but asked when she has answered: ' + JSON.stringify(asked));
  ui.setOpen(false);
  console.log('listening: all checks passed');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
