// A twelve-bar blues that never ends, quiet under Yasmine's voice. Tone.js makes the sound; everything that decides
// what is played is plain functions below, so it can be tested without a browser or an audio device.
//
// The weather, the light and the heat steer it: rain slows it and turns it minor, a hot place fills it out,
// the night thins it to a bass and a few notes. Nothing is stored and nothing is fetched except the Tone.js library.

// the twelve bars, as the root of each chord in semitones above the key
export const PROGRESSION = [0, 0, 0, 0, 5, 5, 0, 0, 7, 5, 0, 7];
const DOMINANT_7 = [0, 4, 7, 10];
const MINOR_BLUES = [0, 3, 5, 6, 7, 10];
const MAJOR_PENTA = [0, 2, 4, 7, 9];
const KEYS = [4, 9, 2, 7, 0]; // E, A, D, G, C: the keys of a guitar

// Small seeded random, so a given bar of a given session is always the same bar.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// What the world is like -> how the band plays.
// input: { weather: 'light rain', raining: bool, light: 'night', heat: 'cold'|'warm'|'hot', temp_c, day: day of year }
export function moodFrom({ weather = '', raining = false, light = '', heat = 'cold', temp_c = null, day = 0 } = {}) {
  const w = String(weather).toLowerCase();
  const night = /night|late/.test(light);
  const wet = raining || /rain|drizzle|shower|thunder|snow|fog/.test(w);
  const sunny = !wet && !night && /clear|sun|fair|mainly/.test(w + ' ' + (light || 'day'));
  let bpm = 74;
  if (wet) bpm -= 12;
  if (night) bpm -= 8;
  if (heat === 'hot') bpm += 8;
  else if (heat === 'warm') bpm += 3;
  if (temp_c != null && temp_c > 24) bpm += 4;
  const density = clamp({ cold: 0.18, warm: 0.38, hot: 0.58 }[heat] ?? 0.18, 0.1, 0.7) * (night ? 0.7 : 1);
  return {
    bpm: clamp(bpm, 52, 98),
    density: Math.round(density * 100) / 100,
    mode: sunny ? 'major' : 'minor',
    swing: wet || night ? 0.62 : 0.55,
    key: KEYS[Math.abs(Math.floor(day)) % KEYS.length],
    full: heat !== 'cold' && !night, // piano comping and brushes only when there is something going on
  };
}

const rootMidi = (key) => 36 + key; // bass register, C2 to B2

// One bar: what each part plays. `bar` counts forever, `mood` is read at the start of the bar.
// Returns { chord: [midi], bass: [4 midi], lead: [8 midi|null], root }
export function planBar(bar, mood, random) {
  const idx = ((bar % 12) + 12) % 12;
  const offset = PROGRESSION[idx];
  const root = rootMidi(mood.key) + offset;
  const next = rootMidi(mood.key) + PROGRESSION[(idx + 1) % 12];

  // walking bass: root, third, fifth, then a step that leans into the next chord
  const walk = [root, root + 4, root + 7, root + 9];
  if (random() < 0.4) walk[1] = root + 7;
  walk[3] = next === root ? root + 9 : next + (next > root ? -1 : 1);
  const bass = walk.map((n) => clamp(n, 28, 55));

  // the chord for comping: root-less seventh voicing, mid register
  const base = root + 12;
  const chord = [base + 4, base + 7, base + 10, base + 14].map((n) => clamp(n, 52, 76));

  // the lead plays sparsely: a note on an eighth with probability `density`, walking up and down the scale
  const scale = mood.mode === 'major' ? MAJOR_PENTA : MINOR_BLUES;
  const lead = [];
  let degree = Math.floor(random() * scale.length);
  for (let s = 0; s < 8; s++) {
    if (random() < mood.density) {
      degree = clamp(degree + (random() < 0.5 ? -1 : 1) * (random() < 0.25 ? 2 : 1), 0, scale.length * 2 - 1);
      const octave = Math.floor(degree / scale.length);
      lead.push(rootMidi(mood.key) + 24 + scale[degree % scale.length] + 12 * octave);
    } else lead.push(null);
  }
  return { chord, bass, lead, root };
}

// ---- sound ----

const TONE_URL = 'https://cdn.jsdelivr.net/npm/tone@14.7.77/+esm';
const LEVEL_DB = -24; // well under her voice

export class Blues {
  constructor() {
    this.mood = moodFrom();
    this.playing = false;
    this.ready = null;
    this.step = 0;
    this.bar = 0;
    this.plan = null;
    this.seed = (Date.now() / 60000) | 0;
  }

  setMood(mood) {
    this.mood = mood;
  }

  async load() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const Tone = await import(TONE_URL);
      this.T = Tone;
      this.out = new Tone.Gain(0).toDestination();
      const room = new Tone.Reverb({ decay: 2.4, wet: 0.25 }).connect(this.out);
      this.bass = new Tone.MonoSynth({ oscillator: { type: 'triangle' }, envelope: { attack: 0.01, decay: 0.3, sustain: 0.3, release: 0.4 }, filterEnvelope: { attack: 0.01, decay: 0.2, sustain: 0.2, baseFrequency: 120, octaves: 2 } }).connect(this.out);
      this.keys = new Tone.PolySynth(Tone.FMSynth, { harmonicity: 2, modulationIndex: 1.5, envelope: { attack: 0.01, decay: 0.4, sustain: 0.1, release: 0.6 } }).connect(room);
      this.lead = new Tone.Synth({ oscillator: { type: 'sawtooth' }, envelope: { attack: 0.02, decay: 0.25, sustain: 0.25, release: 0.5 } });
      this.lead.chain(new Tone.Filter(1400, 'lowpass'), room);
      this.hat = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.05, sustain: 0 } }).connect(new Tone.Filter(7000, 'highpass').connect(this.out));
      this.kick = new Tone.MembraneSynth({ pitchDecay: 0.04, octaves: 4, envelope: { attack: 0.001, decay: 0.25, sustain: 0 } }).connect(this.out);
      this.keys.volume.value = -8;
      this.lead.volume.value = -6;
      this.hat.volume.value = -22;
      this.kick.volume.value = -12;
      Tone.Transport.swingSubdivision = '8n';
      Tone.Transport.scheduleRepeat((time) => this.tick(time), '8n');
    })();
    return this.ready;
  }

  tick(time) {
    const T = this.T;
    const m = this.mood;
    const s = this.step % 8;
    if (s === 0) {
      this.plan = planBar(this.bar, m, rng(this.seed + this.bar));
      T.Transport.bpm.rampTo(m.bpm, 4);
      T.Transport.swing = m.swing;
      this.bar++;
    }
    const p = this.plan;
    const f = (n) => T.Frequency(n, 'midi');
    if (s % 2 === 0) this.bass.triggerAttackRelease(f(p.bass[s / 2]), '4n', time, 0.7);
    if (m.full) {
      if (s === 2 || s === 6) this.keys.triggerAttackRelease(p.chord.map(f), '8n', time, 0.4);
      this.hat.triggerAttackRelease('32n', time, s % 2 ? 0.25 : 0.5);
      if (s === 0 || s === 4) this.kick.triggerAttackRelease('C1', '8n', time, 0.6);
    }
    if (p.lead[s] != null) this.lead.triggerAttackRelease(f(p.lead[s]), '8n', time, 0.5);
    this.step++;
  }

  // must be called from a tap: browsers keep the audio shut until then
  async start() {
    try {
      await this.load();
      await this.T.start();
      this.playing = true;
      this.out.gain.rampTo(Math.pow(10, LEVEL_DB / 20), 3);
      this.T.Transport.start();
    } catch (e) {
      this.playing = false;
      this.error = e;
    }
  }

  stop() {
    this.playing = false;
    if (!this.T) return;
    this.out.gain.rampTo(0, 1);
    setTimeout(() => {
      if (!this.playing) this.T.Transport.pause();
    }, 1200);
  }
}
