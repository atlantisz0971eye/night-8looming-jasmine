// Speech output. Two paths:
//   remote: /api/speak (ElevenLabs voice the owner designed), when the server has it and the code is right
//   local:  the browser's own voices, chopped into short phrases with a little drift in pace and pitch
// so that it reads less like a machine reading a paragraph.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YQAAAAA=';
const rand = (a, b) => a + Math.random() * (b - a);

// Local delivery per tag. rate/pitch are multipliers on the browser voice.
const LOCAL = {
  fact: { rate: 0.9, pitch: 0.78, volume: 1.0 },
  trace: { rate: 0.88, pitch: 0.72, volume: 1.0 },
  slip: { rate: 0.82, pitch: 0.66, volume: 1.0 },
  dream: { rate: 0.74, pitch: 0.56, volume: 0.9 },
};
// Remote audio is slowed and dropped a little for slips and dreams.
const REMOTE_RATE = { fact: 1.0, trace: 0.98, slip: 0.95, dream: 0.9 };

const PREFERRED = [/premium/i, /enhanced/i, /^daniel/i, /^alex/i, /^oliver/i, /^arthur/i, /^reed/i, /^rocko/i, /^grandpa/i];

export function pickVoice(voices) {
  const en = voices.filter((v) => v.lang && v.lang.startsWith('en'));
  for (const re of PREFERRED) {
    const hit = en.find((v) => re.test(v.name));
    if (hit) return hit;
  }
  return en.find((v) => v.lang === 'en-GB') || en[0] || null;
}

export class Voice {
  constructor({ getCode }) {
    this.getCode = getCode;
    this.remote = false;
    this.voice = null;
    this.audio = null;
    this.cancelled = 0;
  }

  setRemote(on) {
    this.remote = on;
  }

  setVoice(v) {
    this.voice = v;
  }

  // Start fetching audio for a segment ahead of time. Resolves to an object URL, or null for "use local".
  prepare(seg) {
    if (!this.remote) return Promise.resolve(null);
    return fetch('/api/speak', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ants-code': this.getCode() },
      body: JSON.stringify({ text: seg.text, tag: seg.tag }),
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => (b ? URL.createObjectURL(b) : null))
      .catch(() => null);
  }

  async say(seg, preparedPromise) {
    const gen = this.cancelled;
    const url = preparedPromise ? await preparedPromise : null;
    if (gen !== this.cancelled) return;
    if (url) return this.playUrl(url, seg, gen);
    return this.sayLocal(seg, gen);
  }

  // Phones only let a page play audio it started from a tap. Call this inside the START tap so the
  // same element can be reused later for audio that arrives from the network.
  unlock() {
    this.el = this.el || new Audio();
    this.el.src = SILENT;
    this.el.play().catch(() => {});
  }

  playUrl(url, seg, gen) {
    return new Promise((resolve) => {
      const a = this.el || new Audio();
      this.el = a;
      a.src = url;
      this.audio = a;
      a.preservesPitch = false;
      a.playbackRate = REMOTE_RATE[seg.tag] || 1;
      const done = () => {
        URL.revokeObjectURL(url);
        resolve();
      };
      a.onended = done;
      a.onerror = done;
      a.play().catch(done);
      if (gen !== this.cancelled) a.pause();
    });
  }

  async sayLocal(seg, gen) {
    if (!('speechSynthesis' in window)) {
      await sleep((seg.text.split(/\s+/).length / 2.4) * 1000);
      return;
    }
    const base = LOCAL[seg.tag] || LOCAL.fact;
    // Cut at sentence ends and commas so each phrase gets its own breath and a slightly different pace.
    const phrases = seg.text.match(/[^.,;:!?—]+[.,;:!?—]*/g) || [seg.text];
    for (const phrase of phrases) {
      if (gen !== this.cancelled) return;
      const text = phrase.trim();
      if (!text) continue;
      const trailing = text.slice(-1);
      await new Promise((resolve) => {
        const u = new SpeechSynthesisUtterance(text);
        if (this.voice) {
          u.voice = this.voice;
          u.lang = this.voice.lang;
        }
        u.rate = base.rate * rand(0.93, 1.07);
        u.pitch = base.pitch * rand(0.94, 1.06);
        u.volume = base.volume;
        u.onend = resolve;
        u.onerror = resolve;
        speechSynthesis.speak(u);
      });
      // a breath after punctuation; longer after a full stop
      await sleep(trailing === '.' || trailing === '?' ? rand(260, 520) : trailing === '—' ? rand(300, 600) : rand(90, 220));
    }
  }

  stop() {
    this.cancelled++;
    if (this.audio) {
      this.audio.pause();
      this.audio = null;
    }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }
}
