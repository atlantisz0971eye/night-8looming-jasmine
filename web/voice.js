// Speech output, best available first:
//   remote  /api/speak (ElevenLabs voice the owner designed), when the server has it and the code is right
//   kokoro  free open-source model (Apache 2.0) that runs in this browser, then roughened with Web Audio
//   local   the browser's own voices, chopped into short phrases with a little drift in pace and pitch
// A segment is never held up for long: if the better voice is not ready in time, the next one speaks it.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YQAAAAA=';
const rand = (a, b) => a + Math.random() * (b - a);

const KOKORO_URL = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm';
const KOKORO_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const KOKORO_WAIT_MS = 6000; // longest a segment waits for Kokoro before the system voice takes it

// [id, label]. The a*/b* prefix is American/British, m = male.
export const KOKORO_VOICES = [
  ['bm_george', 'George (British, older)'],
  ['am_onyx', 'Onyx (American, deep)'],
  ['am_fenrir', 'Fenrir (American, rough)'],
  ['am_michael', 'Michael (American)'],
  ['bm_lewis', 'Lewis (British)'],
  ['bm_fable', 'Fable (British)'],
  ['am_adam', 'Adam (American)'],
  ['am_puck', 'Puck (American, lighter)'],
];

// Per-tag delivery. `speed` is how fast Kokoro speaks; `drop` is a playback-rate multiplier that
// lowers pitch and slows the voice a little more; `grit`, `room` and `dark` shape the roughening.
const KOKORO_STYLE = {
  fact: { speed: 1.0, drop: 0.94, grit: 2.5, room: 0.12, dark: 3800 },
  trace: { speed: 0.98, drop: 0.93, grit: 3, room: 0.16, dark: 3500 },
  slip: { speed: 0.95, drop: 0.91, grit: 3.5, room: 0.2, dark: 3200 },
  dream: { speed: 0.9, drop: 0.86, grit: 5, room: 0.38, dark: 2500 },
};

// Browser voice delivery per tag. rate/pitch are multipliers on the chosen voice.
const LOCAL = {
  fact: { rate: 0.9, pitch: 0.78, volume: 1.0 },
  trace: { rate: 0.88, pitch: 0.72, volume: 1.0 },
  slip: { rate: 0.82, pitch: 0.66, volume: 1.0 },
  dream: { rate: 0.74, pitch: 0.56, volume: 0.9 },
};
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

function softClipCurve(k) {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

function roomImpulse(ctx, seconds = 0.7) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  return buf;
}

export class Voice {
  constructor({ getCode }) {
    this.getCode = getCode;
    this.remote = false;
    this.voice = null; // browser voice
    this.el = null; // reusable <audio> element for remote audio
    this.audio = null;
    this.cancelled = 0;
    this.ctx = null; // shared AudioContext, set after the START tap
    this.kokoro = { state: 'off', tts: null, voice: 'bm_george', queue: Promise.resolve(), source: null, rt: [] };
    this.onKokoroStatus = () => {};
    this.onWarn = () => {};
  }

  setRemote(on) {
    this.remote = on;
  }

  setVoice(v) {
    this.voice = v;
  }

  setContext(ctx) {
    this.ctx = ctx;
    this.impulse = null;
  }

  setKokoroVoice(id) {
    this.kokoro.voice = id;
  }

  // ---- Kokoro: load once, cached by the browser afterwards ----

  // engine: "auto" uses the GPU when the browser has WebGPU (fast, 325 MB model), otherwise the CPU (slower, 92 MB model).
  async enableKokoro(engine = 'auto') {
    const k = this.kokoro;
    if (k.state === 'loading' || k.state === 'ready') return;
    if (k.tts) {
      k.state = 'ready';
      this.onKokoroStatus('ready', 100);
      return;
    }
    k.state = 'loading';
    this.onKokoroStatus('loading', 0);
    let hasGpu = false;
    if (engine !== 'cpu' && 'gpu' in navigator) {
      hasGpu = await navigator.gpu.requestAdapter().then((a) => Boolean(a)).catch(() => false);
    }
    const attempts = hasGpu
      ? [{ device: 'webgpu', dtype: 'fp32' }, { device: 'wasm', dtype: 'q8' }]
      : [{ device: 'wasm', dtype: 'q8' }];
    let lastError = null;
    for (const attempt of attempts) {
      try {
        const { KokoroTTS } = await import(KOKORO_URL);
        const files = new Map();
        k.tts = await KokoroTTS.from_pretrained(KOKORO_MODEL, {
          ...attempt,
          progress_callback: (p) => {
            if (p.status !== 'progress' || !p.total) return;
            files.set(p.file, { loaded: p.loaded, total: p.total });
            let loaded = 0;
            let total = 0;
            for (const f of files.values()) {
              loaded += f.loaded;
              total += f.total;
            }
            this.onKokoroStatus('loading', Math.round((loaded / total) * 100), attempt.device);
          },
        });
        k.device = attempt.device;
        k.state = 'ready';
        this.onKokoroStatus('ready', 100, attempt.device);
        return;
      } catch (e) {
        lastError = e;
        k.tts = null;
      }
    }
    k.state = 'failed';
    this.onKokoroStatus('failed', 0, lastError && lastError.message);
  }

  disableKokoro() {
    if (this.kokoro.state === 'ready' || this.kokoro.state === 'loading') this.kokoro.state = this.kokoro.tts ? 'paused' : 'off';
    this.onKokoroStatus('off', 0);
  }

  kokoroReady() {
    return this.kokoro.state === 'ready' && this.ctx;
  }

  // One generation at a time: the model runs in a single session.
  kokoroGenerate(seg) {
    const k = this.kokoro;
    const style = KOKORO_STYLE[seg.tag] || KOKORO_STYLE.fact;
    const run = async () => {
      const t0 = performance.now();
      const raw = await k.tts.generate(seg.text, { voice: k.voice, speed: style.speed });
      const audioSecs = raw.audio.length / raw.sampling_rate;
      k.rt.push(audioSecs / ((performance.now() - t0) / 1000));
      if (k.rt.length > 8) k.rt.shift();
      const buf = this.ctx.createBuffer(1, raw.audio.length, raw.sampling_rate);
      buf.copyToChannel(raw.audio, 0);
      return buf;
    };
    const p = k.queue.then(run);
    k.queue = p.catch(() => {});
    return p;
  }

  // Average speed of recent generations, in seconds of audio per second of waiting (1 = just keeps up).
  kokoroSpeed() {
    const rt = this.kokoro.rt;
    return rt.length ? rt.reduce((a, b) => a + b, 0) / rt.length : null;
  }

  // Start fetching audio ahead of time. Resolves to an object URL (remote), {buffer} (Kokoro) or null (use system voice).
  prepare(seg) {
    if (this.remote) {
      return fetch('/api/speak', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-ants-code': this.getCode() },
        body: JSON.stringify({ text: seg.text, tag: seg.tag }),
      })
        .then((r) => {
          if (r.ok) return r.blob();
          // say why the real voice is not being used, at most once in a while
          if (Date.now() - (this.lastSpeakWarn || 0) > 20000) {
            this.lastSpeakWarn = Date.now();
            r.json().then((j) => this.onWarn(`real voice refused (${r.status}): ${j.error || ''}`)).catch(() => this.onWarn(`real voice refused (${r.status})`));
          }
          return null;
        })
        .then((b) => (b ? URL.createObjectURL(b) : null))
        .catch(() => null);
    }
    if (this.kokoroReady()) {
      return this.kokoroGenerate(seg)
        .then((buffer) => ({ buffer }))
        .catch(() => null);
    }
    return Promise.resolve(null);
  }

  async say(seg, preparedPromise) {
    const gen = this.cancelled;
    let prepared = null;
    if (preparedPromise) {
      prepared = await Promise.race([preparedPromise, sleep(KOKORO_WAIT_MS).then(() => 'late')]);
    }
    if (gen !== this.cancelled) return;
    if (typeof prepared === 'string' && prepared !== 'late') return this.playUrl(prepared, seg, gen);
    if (prepared && prepared.buffer) return this.playBuffer(prepared.buffer, seg, gen);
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

  // Kokoro audio goes through a small chain: a touch of grit, more body in the low end, less top end, some room.
  playBuffer(buffer, seg, gen) {
    return new Promise((resolve) => {
      const ctx = this.ctx;
      const s = KOKORO_STYLE[seg.tag] || KOKORO_STYLE.fact;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = s.drop;
      const shaper = ctx.createWaveShaper();
      shaper.curve = softClipCurve(s.grit);
      shaper.oversample = '2x';
      const body = ctx.createBiquadFilter();
      body.type = 'lowshelf';
      body.frequency.value = 220;
      body.gain.value = 5;
      const dark = ctx.createBiquadFilter();
      dark.type = 'lowpass';
      dark.frequency.value = s.dark;
      const level = ctx.createGain();
      level.gain.value = 0.75;
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      wet.gain.value = s.room;
      const verb = ctx.createConvolver();
      this.impulse = this.impulse || roomImpulse(ctx);
      verb.buffer = this.impulse;
      src.connect(shaper).connect(body).connect(dark).connect(level);
      level.connect(dry).connect(ctx.destination);
      level.connect(verb).connect(wet).connect(ctx.destination);
      this.kokoro.source = src;
      src.onended = () => {
        this.kokoro.source = null;
        // let the room tail ring out a moment before the next line
        setTimeout(resolve, 120);
      };
      if (ctx.state === 'suspended') ctx.resume();
      if (gen !== this.cancelled) return resolve();
      src.start();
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
    if (this.audio) {
      this.audio.pause();
      this.audio = null;
    }
    if (this.kokoro.source) {
      try {
        this.kokoro.source.stop();
      } catch {
        /* already stopped */
      }
      this.kokoro.source = null;
    }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }
}
