// A twelve-bar blues that never ends, quiet under Yasmine's voice. Tone.js makes the sound; everything that decides
// what is played is plain functions below, so it can be tested without a browser or an audio device.
//
// The weather, the light and the heat steer it. The heat score decides how many players are in the room (a walking
// bass alone in a cold place, brushes and piano as it warms, a second voice answering the lead when it is hot), the
// weather decides the colour (rain slows it and turns it minor and lays rain under it, wind blows through it, a cold
// night gets dark and thin). Choruses come round in a form: head, solo, piano swell, a breath. Nothing is stored and
// nothing is fetched except the Tone.js library.

// the twelve bars, as the root of each chord in semitones above the key
export const PROGRESSION = [0, 0, 0, 0, 5, 5, 0, 0, 7, 5, 0, 7];
const MINOR_BLUES = [0, 3, 5, 6, 7, 10];
const MAJOR_PENTA = [0, 2, 4, 7, 9];
const KEYS = [4, 9, 2, 7, 0]; // E, A, D, G, C: the keys of a guitar

// What each chorus does, in turn.
export const FORM = ['head', 'solo', 'swell', 'breath'];
const SECTION = {
  head: { lead: 0.8, keys: 1, drums: 1, second: 0 },
  solo: { lead: 1.5, keys: 0.7, drums: 1.1, second: 1 },
  swell: { lead: 0.3, keys: 1.4, drums: 0.9, second: 0 },
  breath: { lead: 0.2, keys: 0.5, drums: 0.3, second: 0 },
};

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
const round2 = (x) => Math.round(x * 100) / 100;

// What the world is like -> how the band plays.
// input: { weather: 'light rain', raining, light: 'night', heat: 'cold'|'warm'|'hot', heat_score, temp_c, wind_kmh, day }
export function moodFrom({ weather = '', raining = false, light = '', heat = 'cold', heat_score = null, temp_c = null, wind_kmh = null, day = 0 } = {}) {
  const w = String(weather).toLowerCase();
  const phase = String(light).toLowerCase();
  const night = /night|late/.test(phase);
  const dusk = /dusk|golden|first light/.test(phase);
  const wet = raining || /rain|drizzle|shower|thunder|snow|fog/.test(w);
  const sunny = !wet && !night && /clear|sun|fair|mainly/.test(w + ' ' + (phase || 'day'));

  // how many people are in the room: the heat score if we have it, else the level
  const byLevel = { cold: 0.12, warm: 0.45, hot: 0.8 }[heat] ?? 0.12;
  let intensity = Number.isFinite(heat_score) && heat_score !== null ? clamp(heat_score / 8, 0, 1) : byLevel;
  if (night) intensity *= 0.75;

  let bpm = 74 + intensity * 12;
  if (wet) bpm -= 12;
  if (night) bpm -= 8;
  if (temp_c != null && temp_c > 24) bpm += 4;

  const rain = /heavy|thunder/.test(w) ? 1 : raining || /rain|shower/.test(w) ? 0.6 : /drizzle/.test(w) ? 0.3 : 0;
  const wind = wind_kmh == null ? 0 : clamp((wind_kmh - 10) / 30, 0, 1);
  const cold = temp_c != null && temp_c < 6;
  const brightness = clamp(0.55 + (sunny ? 0.25 : 0) - (night ? 0.3 : 0) - (wet ? 0.15 : 0) - (cold ? 0.1 : 0) + (dusk ? -0.05 : 0), 0.1, 1);

  return {
    bpm: clamp(Math.round(bpm), 52, 98),
    intensity: round2(intensity),
    density: round2(clamp(0.1 + intensity * 0.55, 0.1, 0.7) * (night ? 0.7 : 1)),
    mode: sunny ? 'major' : 'minor',
    swing: wet || night ? 0.62 : 0.55,
    key: KEYS[Math.abs(Math.floor(day)) % KEYS.length],
    rain: round2(rain),
    wind: round2(wind),
    brightness: round2(brightness),
    night,
  };
}

// Who is playing at this intensity.
export function layersFor(mood, section = 'head') {
  const s = SECTION[section];
  const i = mood.intensity * s.drums;
  return {
    hat: i >= 0.15,
    kick: i >= 0.3,
    snare: i >= 0.4,
    keys: mood.intensity * s.keys >= 0.28,
    second: mood.intensity >= 0.6 && s.second > 0,
  };
}

const rootMidi = (key) => 36 + key; // bass register, C2 to B2

const hash = (a, b) => (Math.imul(a + 1, 2654435761) ^ Math.imul(b + 7, 40503)) >>> 0;

// A lick: sixteen eighth-notes (two bars) of scale degrees and rests, the same every time it is asked for.
function lick(seed, scaleLen, density) {
  const random = rng(seed);
  const out = [];
  let degree = Math.floor(random() * scaleLen);
  for (let s = 0; s < 16; s++) {
    // a lick breathes: the end of each bar is rest more often than not
    const rest = s % 8 >= 6 ? 0.7 : 0;
    if (random() < density && random() >= rest) {
      degree = clamp(degree + (random() < 0.5 ? -1 : 1) * (random() < 0.25 ? 2 : 1), 0, scaleLen * 2 - 1);
      out.push(degree);
    } else out.push(null);
  }
  return out;
}

// One bar: what each part plays. `bar` counts forever, `mood` is read at the start of the bar.
// Returns { chorus, section, root, bass:[4], chord:[], compSteps:[], lead:[8], second:[8], drums:{kick,snare,hat}, layers }
export function planBar(bar, mood, random, seed = 0) {
  const idx = ((bar % 12) + 12) % 12;
  const chorus = Math.floor(bar / 12);
  const section = FORM[((chorus % FORM.length) + FORM.length) % FORM.length];
  const sec = SECTION[section];
  const layers = layersFor(mood, section);
  const offset = PROGRESSION[idx];
  const root = rootMidi(mood.key) + offset;
  const next = rootMidi(mood.key) + PROGRESSION[(idx + 1) % 12];

  // walking bass: root, third, fifth, then a step that leans into the next chord; at the turnaround it climbs
  const walk = [root, root + 4, root + 7, root + 9];
  if (random() < 0.4) walk[1] = root + 7;
  if (random() < 0.25) walk[2] = root + 12;
  walk[3] = next === root ? root + (random() < 0.5 ? 9 : 10) : next + (next > root ? -1 : 1);
  const bass = walk.map((n) => clamp(n, 28, 55));

  // comping: seventh voicing, the ninth or thirteenth added when the room is full
  const base = root + 12;
  const top = mood.intensity > 0.55 && random() < 0.5 ? base + 9 : base + 14;
  const chord = [base + 4, base + 10, top, base + 7].map((n) => clamp(n, 52, 79));
  const compSteps = mood.intensity > 0.6 ? (random() < 0.5 ? [0, 3, 6] : [2, 3, 6]) : mood.intensity > 0.4 ? [2, 6] : [2];

  // the lead plays an AAB form: one lick over the first four bars, the same over the next four, a new one for the last
  // four. Each lick fills its first two bars and leaves the other two to the band, unless it is a solo.
  const scale = mood.mode === 'major' ? MAJOR_PENTA : MINOR_BLUES;
  const group = idx < 8 ? 0 : 1;
  const density = clamp(mood.density * sec.lead, 0, 0.85);
  const phrase = lick(hash(seed + chorus * 5 + group, 1), scale.length, density);
  const inCall = idx % 4 < 2;
  const second = section === 'solo' || (inCall === false && layers.second);
  const slice = (arr, from) => arr.slice(from, from + 8);
  const lickBar = (idx % 4) % 2 === 0 ? 0 : 8;
  const place = (deg, octaveShift) => {
    const oct = Math.floor(deg / scale.length);
    return clamp(rootMidi(mood.key) + 24 + scale[deg % scale.length] + 12 * (oct + octaveShift), 60, 100);
  };
  const call = slice(phrase, lickBar);
  const lead = call.map((d) => (d != null && (inCall || section === 'solo') ? place(d, 0) : null));
  // the second voice answers an octave up in the empty bars, with the lick reversed
  const answer = [...call].reverse();
  const secondary = layers.second && second ? answer.map((d) => (d != null && !inCall ? place(d, 1) : null)) : new Array(8).fill(null);

  // drums: kick on one and three (and a pickup when it is hot), brush on two and four, hat on every eighth, a fill at the turn
  const fill = idx === 11 && layers.snare;
  const drums = {
    kick: layers.kick ? (mood.intensity > 0.7 ? [0, 4, 7] : [0, 4]) : [],
    snare: layers.snare ? (fill ? [2, 5, 6, 7] : [2, 6]) : [],
    hat: layers.hat ? [0, 1, 2, 3, 4, 5, 6, 7] : [],
  };
  return { chorus, section, root, bass, chord, compSteps: layers.keys ? compSteps : [], lead, second: secondary, drums, layers };
}

// ---- sound ----

const TONE_URL = 'https://cdn.jsdelivr.net/npm/tone@14.7.77/+esm';
const LEVEL_DB = -24; // well under her voice

export class Blues {
  constructor() {
    this.mood = moodFrom();
    this.playing = false; // the audio is running and wanted
    this.wanted = false; // asked for: the watchdog brings it back if it dies
    this.ready = null;
    this.step = 0;
    this.bar = 0;
    this.plan = null;
    this.lastTick = 0;
    this.seed = (Date.now() / 60000) | 0;
    this.onLog = () => {};
  }

  setMood(mood) {
    this.mood = mood;
    if (this.T && this.rainGain) {
      const sw = (node, on) => (on ? node.state !== 'started' && node.start() : node.state === 'started' && node.stop('+6'));
      sw(this.rainSrc, mood.rain > 0);
      sw(this.windSrc, mood.wind > 0);
      if (mood.wind > 0 && this.windLfo.state !== 'started') this.windLfo.start();
      this.rainGain.gain.rampTo(mood.rain * 0.5, 5);
      this.windGain.gain.rampTo(mood.wind * 0.5, 5);
      this.tone.frequency.rampTo(900 + 5200 * mood.brightness, 5);
    }
  }

  async load() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const Tone = await import(TONE_URL);
      this.T = Tone;
      // a phone should wake up for audio as rarely as it can: a longer look-ahead, since latency does not matter here
      Tone.getContext().lookAhead = 0.25;
      this.out = new Tone.Gain(0);
      this.tone = new Tone.Filter(3000, 'lowpass');
      this.out.chain(this.tone, Tone.Destination);
      const room = new Tone.Reverb({ decay: 1.6, wet: 0.2 }).connect(this.out);
      this.bass = new Tone.MonoSynth({ oscillator: { type: 'triangle' }, envelope: { attack: 0.01, decay: 0.3, sustain: 0.3, release: 0.4 }, filterEnvelope: { attack: 0.01, decay: 0.2, sustain: 0.2, baseFrequency: 120, octaves: 2 } }).connect(this.out);
      this.keys = new Tone.PolySynth(Tone.FMSynth, { harmonicity: 2, modulationIndex: 1.5, envelope: { attack: 0.01, decay: 0.4, sustain: 0.1, release: 0.6 } }).connect(room);
      this.lead = new Tone.Synth({ oscillator: { type: 'sawtooth' }, envelope: { attack: 0.02, decay: 0.25, sustain: 0.25, release: 0.5 } });
      this.lead.chain(new Tone.Filter(1400, 'lowpass'), room);
      this.second = new Tone.Synth({ oscillator: { type: 'triangle' }, envelope: { attack: 0.04, decay: 0.3, sustain: 0.3, release: 0.8 } }).connect(room);
      this.hat = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.05, sustain: 0 } }).connect(new Tone.Filter(7000, 'highpass').connect(this.out));
      this.snare = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.005, decay: 0.18, sustain: 0 } }).connect(new Tone.Filter(1800, 'bandpass').connect(this.out));
      this.kick = new Tone.MembraneSynth({ pitchDecay: 0.04, octaves: 4, envelope: { attack: 0.001, decay: 0.25, sustain: 0 } }).connect(this.out);
      // the weather, laid under it: rain on a roof, wind in the wires
      // (the noise sources only run while there is rain or wind to hear: a source that makes silence still costs the phone)
      this.rainGain = new Tone.Gain(0).connect(this.out);
      this.rainSrc = new Tone.Noise('pink');
      this.rainSrc.chain(new Tone.Filter(2500, 'bandpass'), this.rainGain);
      this.windGain = new Tone.Gain(0).connect(this.out);
      const windFilter = new Tone.Filter(500, 'bandpass').connect(this.windGain);
      this.windSrc = new Tone.Noise('brown');
      this.windSrc.connect(windFilter);
      this.windLfo = new Tone.LFO(0.07, 250, 900).connect(windFilter.frequency);
      this.keys.volume.value = -8;
      this.lead.volume.value = -6;
      this.second.volume.value = -14;
      this.hat.volume.value = -22;
      this.snare.volume.value = -20;
      this.kick.volume.value = -12;
      Tone.Transport.swingSubdivision = '8n';
      Tone.Transport.scheduleRepeat((time) => {
        try {
          this.lastTick = performance.now();
          this.tick(time);
        } catch (e) {
          this.error = e; // one bad note must not stop the music
        }
      }, '8n');
      this.setMood(this.mood);
    })();
    return this.ready;
  }

  tick(time) {
    const T = this.T;
    const m = this.mood;
    const s = this.step % 8;
    if (s === 0) {
      this.plan = planBar(this.bar, m, rng(hash(this.seed, this.bar)), this.seed);
      T.Transport.bpm.rampTo(m.bpm, 4);
      T.Transport.swing = m.swing;
      this.bar++;
    }
    const p = this.plan;
    const f = (n) => T.Frequency(n, 'midi');
    if (s % 2 === 0) this.bass.triggerAttackRelease(f(p.bass[s / 2]), '4n', time, 0.7);
    if (p.compSteps.includes(s)) this.keys.triggerAttackRelease(p.chord.map(f), '8n', time, 0.4);
    if (p.drums.hat.includes(s)) this.hat.triggerAttackRelease('32n', time, s % 2 ? 0.25 : 0.5);
    if (p.drums.snare.includes(s)) this.snare.triggerAttackRelease('16n', time, 0.4);
    if (p.drums.kick.includes(s)) this.kick.triggerAttackRelease('C1', '8n', time, 0.6);
    if (p.lead[s] != null) this.lead.triggerAttackRelease(f(p.lead[s]), '8n', time, 0.5);
    if (p.second[s] != null) this.second.triggerAttackRelease(f(p.second[s]), '4n', time, 0.35);
    this.step++;
  }

  // must be called from a tap: browsers keep the audio shut until then
  async start() {
    this.wanted = true;
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback'; // Safari: let it sound with the silent switch on
      await this.load();
      await this.T.start();
      this.out.gain.rampTo(Math.pow(10, LEVEL_DB / 20), 3);
      this.T.Transport.start();
      this.playing = true;
      this.error = null;
    } catch (e) {
      this.playing = false;
      this.error = e;
    }
  }

  // Phones shut the audio when the screen locks or another sound takes over. Called every few seconds and when the
  // page comes back: wakes the audio, restarts the transport, and starts the clock again if it has stopped ticking.
  async ensure() {
    if (!this.wanted || !this.T) return false;
    const T = this.T;
    let fixed = false;
    const ctx = T.getContext().rawContext;
    if (ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch (e) {
        /* needs a tap */
      }
      fixed = true;
    }
    if (T.Transport.state !== 'started') {
      T.Transport.start();
      fixed = true;
    } else if (this.lastTick && performance.now() - this.lastTick > 12000 && performance.now() - (this.lastKick || 0) > 30000 && ctx.state === 'running') {
      // the clock has stopped ticking (not merely a busy moment): start it again, but never more than once in half a minute
      this.lastKick = performance.now();
      T.Transport.stop();
      T.Transport.start();
      fixed = true;
    }
    if (this.out && this.out.gain.value < 0.001) this.out.gain.rampTo(Math.pow(10, LEVEL_DB / 20), 2);
    return fixed;
  }

  // leaving the page: the clock stops, the sound is shut and the audio context is closed (stop() only fades it, and its timer does not run once a page is frozen)
  dispose() {
    this.wanted = false;
    this.playing = false;
    if (!this.T) return;
    try { this.T.Transport.stop(); this.T.Transport.cancel(); } catch { /* not running */ }
    try { this.out.gain.value = 0; } catch { /* gone */ }
    try { this.T.getContext().rawContext.close(); } catch { /* already closed */ }
  }

  stop() {
    this.wanted = false;
    this.playing = false;
    if (!this.T) return;
    this.out.gain.rampTo(0, 1);
    setTimeout(() => {
      if (!this.wanted) this.T.Transport.pause();
    }, 1200);
  }
}
