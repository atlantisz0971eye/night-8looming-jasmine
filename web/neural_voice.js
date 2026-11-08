// A voice that is the same on every device: Kokoro (82M, Apache-2.0, kokoro-js 1.2.1), run in this browser, no server, no key, no cost.
// The browser's own voices are whatever the device has installed (Chrome has Google UK English Female, Safari does not), and a page cannot
// install one; this downloads a model once (about 90 MB, quantised to 8 bits; the browser keeps it) and speaks with a British woman's voice
// (bf_emma, the best graded of them). Until it is ready, and if it fails, the phone's voice speaks as before. Chosen per browser (localStorage).
const LIB = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js';
const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
export const NEURAL_VOICE = 'bf_emma';

let tts = null, loading = null, state = 'off', error = '', progress = 0, el = null, playing = null;
const listeners = new Set();
const tell = () => { for (const f of listeners) { try { f({ state, progress, error }); } catch { /* a listener's problem */ } } };

export const neural = {
  get state() { return state; }, get progress() { return progress; }, get error() { return error; },
  onChange(f) { listeners.add(f); return () => listeners.delete(f); },
  wanted() { try { return localStorage.getItem('ants_voice') === 'neural'; } catch { return false; } },
  want(on) { try { localStorage.setItem('ants_voice', on ? 'neural' : 'phone'); } catch { /* not kept */ } if (on) this.load(); else { state = tts ? 'ready-off' : 'off'; tell(); } },
  // ready and chosen: the one to speak with
  active() { return state === 'ready' && this.wanted(); },
  load() {
    if (tts) { state = 'ready'; tell(); return Promise.resolve(true); }
    if (loading) return loading;
    state = 'loading'; progress = 0; error = ''; tell();
    const seen = new Map();
    loading = import(LIB).then(({ KokoroTTS }) => KokoroTTS.from_pretrained(MODEL, {
      dtype: 'q8', device: 'wasm',   // WebGPU wants the 300 MB fp32 model and is not everywhere: the small one on the CPU, everywhere
      progress_callback: (p) => {
        if (p && p.status === 'progress' && p.total) { seen.set(p.file, [p.loaded, p.total]); let a = 0, b = 0; for (const [l, t] of seen.values()) { a += l; b += t; } progress = b ? a / b : 0; tell(); }
      },
    })).then((m) => { tts = m; state = this.wanted() ? 'ready' : 'ready-off'; progress = 1; tell(); return true; })
      .catch((e) => { state = 'failed'; error = String((e && e.message) || e).slice(0, 200); loading = null; tell(); return false; });
    return loading;
  },
  // speaks a text; resolves when it has been said (or cut off by stop())
  // Speaks a text; resolves when it has been said (or cut off by stop()). Sentence by sentence: the next is made while this one plays,
  // so a long stretch starts after the first sentence is ready, not the whole.
  async say(text) {
    if (!tts) return;
    const parts = String(text).slice(0, 900).match(/[^.!?]+[.!?]*\s*/g) || [String(text)];
    let next = this.make(parts[0]);
    for (let i = 0; i < parts.length; i++) {
      const url = await next;
      next = i + 1 < parts.length ? this.make(parts[i + 1]) : null;
      if (url) await this.play(url, parts[i]);
    }
  },
  async make(part) {
    const t0 = performance.now();
    try { const audio = await tts.generate(part.trim(), { voice: NEURAL_VOICE }); this.lastMakeMs = Math.round(performance.now() - t0); return URL.createObjectURL(audio.toBlob()); }
    catch { return null; }
  },
  play(url, text) {
    el = el || new Audio();
    return new Promise((resolve) => {
      playing = resolve;
      const done = () => { el.onended = el.onerror = null; URL.revokeObjectURL(url); playing = null; resolve(); };
      el.onended = el.onerror = done; el.src = url;
      el.play().catch(done);
      setTimeout(done, 4000 + text.length * 120);   // a voice that never finishes must not hold everything up
    });
  },
  stop() { if (el) { el.pause(); } if (playing) { const p = playing; playing = null; p(); } },
  // for pages: unlock audio inside a tap, as phones demand
  unlock() { el = el || new Audio(); el.muted = true; el.play().catch(() => {}); el.muted = false; },
};
if (typeof window !== 'undefined' && neural.wanted()) neural.load();
