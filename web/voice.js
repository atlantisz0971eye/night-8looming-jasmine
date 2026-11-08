import { neural } from './neural_voice.js';
// Speech output, one voice for everything.
//   remote  /api/speak (ElevenLabs), when the server has it and the code is right
//   local   the phone's own voices, chopped into short phrases with a little drift in pace and pitch
// A sentence is never held up for long: if the remote audio is not ready in time, the phone's voice says it.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YQAAAAA=';
const rand = (a, b) => a + Math.random() * (b - a);
const REMOTE_WAIT_MS = 6000;
// What is said must end: a network voice that does not answer is given up (20 s), a clip that never reports its end is let go (45 s), and a phrase the phone's voice never reports the end of is cut off.
const timeoutSignal = (ms) => { if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) return AbortSignal.timeout(ms); const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
const LOCAL = { rate: 0.9, pitch: 0.82, volume: 1 };

// the phone's own voice, best first: Chrome's Google UK English Female (the owner's choice, 2026-11-08), then a British woman's voice on Apple devices, then the rest
const PREFERRED = [/^google uk english female/i, /^serena/i, /^kate/i, /^martha/i, /^stephanie/i, /premium/i, /enhanced/i, /^daniel/i, /^alex/i, /^oliver/i, /^arthur/i, /^reed/i, /^rocko/i, /^grandpa/i];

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
    this.voice = null; // the phone's own voice
    this.el = null; // one <audio> element, reused for everything that comes from the network
    this.cancelled = 0;
    this.onWarn = () => {};
    this.lastWarn = 0;
    this.pausedUntil = 0; // the real voice is out of credits or refused: leave it alone until then
    this.phraseBudgetMs = (part) => 4000 + part.length * 160; // the tests change this
    this.clipBudgetMs = 45000;
    this.stalled = 0; // how many phrases and clips were cut off
  }

  setRemote(on) {
    this.remote = on;
  }

  setVoice(v) {
    this.voice = v;
  }

  // Phones only let a page play audio it started from a tap. Call this inside the START tap so the same
  // element can be reused later for audio that arrives from the network.
  unlock() {
    this.el = this.el || new Audio();
    this.el.src = SILENT;
    this.el.play().catch(() => {});
  }

  // Start fetching audio for a sentence ahead of time. Resolves to an object URL, or null for "use the phone's voice".
  // `previous` and `next` are the sentences either side, so the voice carries on instead of starting fresh.
  prepare(text, { previous = '', next = '' } = {}) {
    if (!this.remote || Date.now() < this.pausedUntil) return Promise.resolve(null);
    return fetch('/api/speak', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ants-code': this.getCode() },
      body: JSON.stringify({ text, previous, next, voice: 'jasmine' }),
      signal: timeoutSignal(20000),   // the map page's voice is Jasmine's (her own voice when ELEVENLABS_JASMINE_VOICE_ID is set, else the narrator's)
    })
      .then((r) => {
        if (r.ok) return r.blob();
        // say why the real voice is not being used, at most once in a while
        r.json()
          .catch(() => ({}))
          .then((j) => {
            const why = String(j.error || '');
            // out of credits or not allowed: asking again for every sentence only fails again, so rest for ten minutes
            if (/quota|credit|tts error 40[12]/i.test(why)) {
              this.pausedUntil = Date.now() + 10 * 60000;
              this.onWarn(`real voice is out of credits (${why.slice(0, 120)}): the phone's voice for ten minutes`);
            } else if (Date.now() - this.lastWarn > 20000) {
              this.lastWarn = Date.now();
              this.onWarn(`real voice refused (${r.status}): ${why}`);
            }
          });
        return null;
      })
      .then((b) => (b ? URL.createObjectURL(b) : null))
      .catch(() => null);
  }

  // audio fetched for a sentence that will not be played (dropped, or too late): its object URL is let go when it arrives
  release(preparedPromise) {
    if (!preparedPromise || typeof preparedPromise.then !== 'function') return;
    preparedPromise.then((url) => { if (url) URL.revokeObjectURL(url); }, () => {});
  }

  async say(text, preparedPromise) {
    const gen = this.cancelled;
    let url = null;
    if (preparedPromise) {
      const got = await Promise.race([preparedPromise, sleep(REMOTE_WAIT_MS).then(() => 'late')]);
      url = got === 'late' ? null : got;
      if (got === 'late') this.release(preparedPromise);
    }
    if (gen !== this.cancelled) { if (url) URL.revokeObjectURL(url); return; }
    if (url) return this.playUrl(url, gen);
    return this.sayLocal(text, gen);
  }

  playUrl(url, gen) {
    return new Promise((resolve) => {
      const a = this.el || new Audio();
      this.el = a;
      a.src = url;
      const guard = setTimeout(() => { this.stalled++; done(); }, this.clipBudgetMs);
      const done = () => {
        clearTimeout(guard);
        URL.revokeObjectURL(url);
        resolve();
      };
      a.onended = done;
      a.onerror = done;
      if (gen !== this.cancelled) return done();
      a.play().catch(done);
    });
  }

  async sayLocal(text, gen) {
    if (neural.active()) { try { await neural.say(text); return; } catch { /* the phone's voice, then */ } }   // the voice downloaded into this browser (web/neural_voice.js)
    if (!('speechSynthesis' in window)) {
      await sleep((text.split(/\s+/).length / 2.4) * 1000);
      return;
    }
    // Cut at sentence ends and commas so each phrase gets its own breath and a slightly different pace.
    const phrases = text.match(/[^.,;:!?—]+[.,;:!?—]*/g) || [text];
    for (const phrase of phrases) {
      if (gen !== this.cancelled) return;
      const part = phrase.trim();
      if (!part) continue;
      const trailing = part.slice(-1);
      await new Promise((rawResolve) => {
        const guard = setTimeout(() => { this.stalled++; try { speechSynthesis.cancel(); } catch { /* none */ } rawResolve(); }, this.phraseBudgetMs(part));
        const resolve = () => { clearTimeout(guard); rawResolve(); };
        const u = new SpeechSynthesisUtterance(part);
        if (this.voice) {
          u.voice = this.voice;
          u.lang = this.voice.lang;
        }
        u.rate = LOCAL.rate * rand(0.93, 1.07);
        u.pitch = LOCAL.pitch * rand(0.94, 1.06);
        u.volume = LOCAL.volume;
        u.onend = resolve;
        u.onerror = (ev) => {
          this.onWarn(`speech error: ${ev.error || 'unknown'}`);
          resolve();
        };
        speechSynthesis.speak(u);
      });
      // a breath after punctuation; longer after a full stop
      await sleep(trailing === '.' || trailing === '?' ? rand(260, 520) : trailing === '—' ? rand(300, 600) : rand(90, 220));
    }
  }

  stop() {
    this.cancelled++;
    if (this.el) this.el.pause();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }
}
