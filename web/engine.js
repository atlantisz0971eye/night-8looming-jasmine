// The talking loop: one continuous stream of sentences. It asks the model for the next stretch while the last
// one is still being spoken, and each stretch carries on from what was said before. The same model answer also
// says where the narrator goes next. Nothing here changes the voice: only the subject and the place move.
import { localTurn } from './fallback.js';
import { paidHeaders } from './visitor.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const REFILL_AT = 2; // ask for more when this few sentences are left
// Nothing may hold her up for ever: a request that does not answer is given up, a sentence the voice does not finish is cut off, a request is never made more often than every 0.7 s, and an error in one turn of the loop does not end it.
const MODEL_TIMEOUT_MS = 25000, MIN_REFILL_GAP_MS = 700;
const speechBudget = (text) => 8000 + String(text).length * 170;   // longer than this to say one sentence and it is not being said
const timeoutSignal = (ms) => { if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) return AbortSignal.timeout(ms); const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };

// Split speech into sentences, folding very short ones ("Mm.") into the next so they do not become tiny requests.
export function splitSentences(text) {
  const parts = (String(text).replace(/\s+/g, ' ').trim().match(/[^.!?…]+[.!?…]+["')\]]*|[^.!?…]+$/g) || []).map((s) => s.trim()).filter(Boolean);
  const out = [];
  let carry = '';
  for (const p of parts) {
    const s = carry ? `${carry} ${p}` : p;
    if (s.length < 14) carry = s;
    else {
      out.push(s);
      carry = '';
    }
  }
  if (carry) out.length ? (out[out.length - 1] += ` ${carry}`) : out.push(carry);
  return out;
}

export class Engine {
  // hooks: { getContext() -> what the model needs, applyGo(goTo, candidates, source), onSentence(text, meta), log(msg) }
  constructor({ voice, hooks, getCode }) {
    this.voice = voice;
    this.hooks = hooks;
    this.getCode = getCode;
    this.queue = []; // { text, source, go?: { go_to, candidates }, audio? }
    this.recent = []; // what has been spoken, newest last
    this.thread = '';
    this.inflight = null;
    this.epoch = 0; // bumped when the situation changes enough that a request in flight is stale
    this.running = false;
    this.token = 0;
    this.useModel = false;
    this.modelTimeoutMs = MODEL_TIMEOUT_MS; // these three may be changed (the tests do)
    this.speechBudget = speechBudget;
    this.minRefillGapMs = MIN_REFILL_GAP_MS;
    this.lastRefill = 0;
    this.lastSentenceAt = 0;
    this.stuck = 0; // how many sentences the voice did not finish
  }

  // what is going on, for looking at from the console when she is silent (ants.diag() in the page)
  status() {
    return { running: this.running, queue: this.queue.length, inflight: Boolean(this.inflight), epoch: this.epoch, useModel: this.useModel, stuck: this.stuck, secondsSinceASentence: this.lastSentenceAt ? Math.round((Date.now() - this.lastSentenceAt) / 1000) : null };
  }

  // Ask the server's model for the next stretch. Resolves to { say, go_to, thread } or null.
  async callModel(context) {
    try {
      const r = await fetch('/api/narrate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...paidHeaders(this.getCode()) },
        body: JSON.stringify({ context }),
        signal: timeoutSignal(this.modelTimeoutMs),
      });
      if (r.ok) {
        const data = await r.json();
        this.hooks.log(`model ok: ${data.provider}, go_to ${data.go_to}`);
        return data;
      }
      if (r.status === 429 || r.status === 401) this.modelRestUntil = Date.now() + (r.status === 429 ? 10 * 60000 : 30 * 60000);   // the allowance is used up (or closed): offline lines, and the model is not asked again for a while
      this.hooks.log(`narrate ${r.status}, using offline lines`);
    } catch (e) {
      this.hooks.log(`narrate ${e && e.name === 'TimeoutError' || e && e.name === 'AbortError' ? 'did not answer in time' : 'failed: ' + e.message}, using offline lines`);
    }
    return null;
  }

  refill() {
    if (this.inflight || Date.now() - this.lastRefill < this.minRefillGapMs) return;
    this.lastRefill = Date.now();
    const epoch = this.epoch;
    const ctx = this.hooks.getContext();
    ctx.recent = [...this.recent.slice(-8), ...this.queue.map((q) => q.text)].slice(-10);
    ctx.thread = this.thread;
    this.inflight = (async () => {
      let turn = null;
      try { turn = this.useModel && Date.now() >= (this.modelRestUntil || 0) ? await this.callModel(ctx) : null; } catch (e) { this.hooks.log(`narrate failed: ${e.message}`); }
      if (turn && !splitSentences(turn.say).length) { this.hooks.log('the model said nothing: offline lines'); turn = null; }
      const source = turn ? 'model' : 'offline';
      if (!turn) { try { turn = localTurn(ctx); } catch (e) { this.hooks.log(`offline lines failed: ${e.message}`); turn = { say: 'Mm. I am still here.', go_to: 'keep', thread: this.thread }; } }
      if (epoch !== this.epoch) return; // things changed while we waited: this answer is about a situation that is gone
      this.thread = turn.thread || this.thread;
      splitSentences(turn.say).forEach((text, i) =>
        this.queue.push({ text, source, go: i === 0 ? { go_to: turn.go_to, candidates: ctx.candidates || [] } : null })
      );
    })().finally(() => {
      this.inflight = null;
    });
  }

  // The situation changed (she arrived, the listener was moved): drop what is queued and ask again. What is being
  // spoken right now is allowed to finish.
  interrupt(reason) {
    this.epoch++;
    this.drop();
    this.hooks.log(`interrupt: ${reason}`);
  }

  // what is queued is let go, and so is the audio fetched for it (a clip that is never played still holds its memory until it is released)
  drop() {
    for (const item of this.queue) if (item.audio && this.voice.release) this.voice.release(item.audio);
    this.queue.length = 0;
  }

  prepareAudio() {
    let previous = this.recent[this.recent.length - 1] || '';
    for (let i = 0; i < Math.min(this.queue.length, 3); i++) {
      const item = this.queue[i];
      if (!item.audio) item.audio = this.voice.prepare(item.text, { previous, next: (this.queue[i + 1] || {}).text || '' });
      previous = item.text;
    }
  }

  async start() {
    if (this.running) return;
    this.running = true;
    const token = ++this.token;
    while (this.running && token === this.token) {
      try {
        if (this.queue.length <= REFILL_AT) this.refill();
        if (!this.queue.length) {
          if (this.inflight) await this.inflight;
          else await sleep(200);
          continue;
        }
        this.prepareAudio();
        const item = this.queue.shift();
        if (item.go) this.hooks.applyGo(item.go.go_to, item.go.candidates, item.source);
        this.hooks.onSentence(item.text, { source: item.source });
        this.lastSentenceAt = Date.now();
        this.recent.push(item.text);
        if (this.recent.length > 30) this.recent.shift();
        // the watchdog: a sentence that the voice has not finished in good time is cut off, and she goes on
        const said = this.voice.say(item.text, item.audio);
        said.catch(() => {});
        const outcome = await Promise.race([said.then(() => 'done'), sleep(this.speechBudget(item.text)).then(() => 'stuck')]);
        if (token !== this.token) return;
        if (outcome === 'stuck') {
          this.stuck++;
          this.hooks.log('the voice did not finish a sentence in time: cut it off and went on');
          this.voice.stop();
        }
        await sleep(/[.!?…]["')\]]*$/.test(item.text) ? 280 : 160);
      } catch (e) {
        this.hooks.log(`talking loop: ${e && e.message}: went on`);
        await sleep(500);
      }
    }
  }

  stop() {
    this.running = false;
    this.token++;
    this.voice.stop();
  }

  reset() {
    this.epoch++;
    this.drop();
    this.recent = [];
    this.thread = '';
  }
}
