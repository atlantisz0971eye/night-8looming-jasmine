// The talking loop: one continuous stream of sentences. It asks the model for the next stretch while the last
// one is still being spoken, and each stretch carries on from what was said before. The same model answer also
// says where the narrator goes next. Nothing here changes the voice: only the subject and the place move.
import { localTurn } from './fallback.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const REFILL_AT = 2; // ask for more when this few sentences are left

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
  }

  // Ask the server's model for the next stretch. Resolves to { say, go_to, thread } or null.
  async callModel(context) {
    try {
      const r = await fetch('/api/narrate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-ants-code': this.getCode() },
        body: JSON.stringify({ context }),
      });
      if (r.ok) {
        const data = await r.json();
        this.hooks.log(`model ok: ${data.provider}, go_to ${data.go_to}`);
        return data;
      }
      this.hooks.log(`narrate ${r.status}, using offline lines`);
    } catch (e) {
      this.hooks.log(`narrate failed: ${e.message}, using offline lines`);
    }
    return null;
  }

  refill() {
    if (this.inflight) return;
    const epoch = this.epoch;
    const ctx = this.hooks.getContext();
    ctx.recent = [...this.recent.slice(-8), ...this.queue.map((q) => q.text)].slice(-10);
    ctx.thread = this.thread;
    this.inflight = (async () => {
      let turn = this.useModel ? await this.callModel(ctx) : null;
      const source = turn ? 'model' : 'offline';
      if (!turn) turn = localTurn(ctx);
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
    this.queue.length = 0;
    this.hooks.log(`interrupt: ${reason}`);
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
      this.recent.push(item.text);
      if (this.recent.length > 30) this.recent.shift();
      await this.voice.say(item.text, item.audio);
      if (token !== this.token) return;
      await sleep(/[.!?…]["')\]]*$/.test(item.text) ? 280 : 160);
    }
  }

  stop() {
    this.running = false;
    this.token++;
    this.voice.stop();
  }

  reset() {
    this.epoch++;
    this.queue.length = 0;
    this.recent = [];
    this.thread = '';
  }
}
