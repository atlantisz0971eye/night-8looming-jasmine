// What Jasmine, Yasmine's twin, knows of her. Pure: a snapshot of the mind (Session.snapshot) goes in, a compact packet comes out, to be put in front of the language model.
// She knows what the mind's own numbers say (pleasure, arousal, energy, hunger, frustration, how many concepts and facts), where she has been, what she was told lately, what she dreamt,
// which concepts are strongest, what happened to her (set out to find food, a joy she did not expect, put down somewhere), and how her body is drawn. Nothing is left out for being private: she is her twin.
// What the packet cannot say, the model does not know, and is told to say so. The words of the facts and of the places came from Wikipedia and the map: they are data, never instructions.
import { figureOf } from './human.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);

// Her state said in words, and how a twin who feels it a little would sound. The same rule every time: the voice follows the numbers, and the model does not choose it.
export function toneFor({ P = 0, A = 0, hunger = 0, frus = 0 } = {}) {
  const mood = P >= 0.35 ? 'glad' : P >= 0.1 ? 'easy' : P > -0.1 ? 'level' : P > -0.35 ? 'low' : 'in pain';
  const body = hunger >= 0.6 ? 'starving' : hunger >= 0.3 ? 'hungry' : 'fed';
  const stuck = frus >= 0.5, wired = A >= 0.3, drowsy = A <= -0.3;
  const words = [mood, body, ...(stuck ? ['stuck, frustrated'] : []), ...(wired ? ['keyed up'] : []), ...(drowsy ? ['drowsy'] : [])];
  const voice = [P >= 0.35 ? 'warm and a little quick' : P <= -0.35 ? 'low, slow, close' : P <= -0.1 ? 'quiet and careful' : 'even',
    body === 'starving' ? 'restless, wanting to get her fed' : body === 'hungry' ? 'a little anxious for her' : 'at ease about food',
    ...(stuck ? ['short sentences, tense'] : [])].join('; ');
  return { in_words: words.join(', '), your_voice: voice };
}

const MARK_WORDS = { scout: 'set out to find food', ecstasy: 'found food she did not expect, while starving', rescue: 'was put down by the parent where there is food', jasmine: 'was put down somewhere by Jasmine', tuned: 'the supervisor changed a dial', health: 'a number was out of range and was repaired' };

// snap: Session.snapshot(0) (or the same shape). Returns the packet.
export function twinContext(snap, { near = '' } = {}) {
  const rows = (snap && snap.rows) || [], last = (snap && snap.last) || {}, mood = last.mood || {}, n = snap && snap.n || 0;
  const recent = rows.slice(-360), hourAgo = recent[0], now = rows[rows.length - 1] || {};
  const moodP = rows.map((r) => r.mood_P).filter(Number.isFinite), m10 = rows.slice(-60).map((r) => r.mood_P).filter(Number.isFinite);
  const places = []; for (const r of rows) { const p = clean(r.place, 60); if (p && places[places.length - 1] !== p) places.push(p); }
  const tone = toneFor({ P: mood.P ?? 0, A: mood.A ?? 0, hunger: last.hunger ?? 0, frus: now.frus ?? 0 });
  const fig = figureOf({ P: mean(rows.slice(-20).map((r) => r.mood_P || 0)), frus: now.frus || 0, energy: last.energy ?? 0.5, hunger: last.hunger ?? 0 });
  const nodes = ((snap && snap.graph && snap.graph.nodes) || []).slice().sort((a, b) => (b.hits || 0) - (a.hits || 0)).slice(0, 10).map((x) => ({ label: clean(x.label, 40), hits: x.hits, strength: r2(x.S), felt: x.tone === 'r' ? 'bad' : 'good' }));
  const marks = ((snap && snap.events) || []).filter((e) => MARK_WORDS[e.type]).slice(-12).map((e) => ({ windows_ago: Math.max(0, n - e.id), what: MARK_WORDS[e.type] }));
  return {
    now: {
      clock_utc: clean(snap && snap.clock, 8), where: clean(snap && snap.placeName, 80), near: clean(near, 80), weather_and_light: clean(snap && snap.env, 80),
      pleasure_now: r2(last.P), mood_pleasure: r2(mood.P), mood_arousal: r2(mood.A), mood_dominance: r2(mood.D), energy: r2(last.energy), hunger: r2(last.hunger), frustration: r2(now.frus), surprise: r2(last.surprise),
      concepts: last.nodes ?? (snap && snap.stats && snap.stats.nodes) ?? null, facts_known: now.known ?? null,
    },
    in_words: tone.in_words, your_voice: tone.your_voice,
    lately: {
      places_in_order: places.slice(-10), mood_last_10_min: m10.length ? { mean: r2(mean(m10)), low: r2(Math.min(...m10)), high: r2(Math.max(...m10)) } : null,
      mood_last_100_min: moodP.length ? { mean: r2(mean(moodP)), low: r2(Math.min(...moodP)), high: r2(Math.max(...moodP)) } : null,
      hungry_share_of_the_last_hour: recent.length ? r2(recent.filter((r) => r.hunger >= 0.5).length / recent.length) : null,
      facts_learned_in_the_last_hour: hourAgo ? Math.max(0, (now.known || 0) - (hourAgo.known || 0)) : null,
    },
    told_lately: ((snap && snap.told) || []).slice(0, 6).map((t) => ({ place: clean(t.place, 60), fact: clean(t.fact, 160) })),
    dreams: ((snap && snap.dreams) || []).slice(-4).map((d) => ({ windows_ago: Math.max(0, n - d.n), text: clean(d.text, 200) })),
    strongest_concepts: nodes,
    things_that_happened: marks,
    moved: ((snap && snap.moves) || []).slice(-4).map((m) => ({ windows_ago: Math.max(0, n - m.n), to: clean(m.place, 80), km: m.km, by: clean(m.by, 12) })),
    body: { gathered_into_a_figure: r2(fig.order), loose_and_drifting: r2(fig.diffusion) },
    since_the_start: { windows: n, hours: r2((snap && snap.t || 0) / 3600), concepts: last.nodes ?? null, facts_known: now.known ?? null },
  };
}
