// Offline test of the choices in web/blues.js (no audio). Run: node scripts/test_blues.mjs
import assert from 'assert';
import { PROGRESSION, FORM, rng, moodFrom, layersFor, planBar } from '../web/blues.js';

assert.strictEqual(PROGRESSION.length, 12);
assert.deepStrictEqual(PROGRESSION.slice(0, 4), [0, 0, 0, 0], 'four bars of I');
assert.deepStrictEqual(PROGRESSION.slice(4, 6), [5, 5], 'then IV');
assert.strictEqual(PROGRESSION[8], 7, 'bar nine is V');

// mood follows the world
const base = { weather: 'clear sky', light: 'full daylight' };
const dry = moodFrom({ ...base, heat: 'warm' });
const wet = moodFrom({ weather: 'light rain', raining: true, light: 'full daylight', heat: 'warm' });
const night = moodFrom({ ...base, light: 'night', heat: 'warm' });
const hot = moodFrom({ ...base, heat: 'hot' });
const cold = moodFrom({ ...base, heat: 'cold' });
assert(wet.bpm < dry.bpm && night.bpm < dry.bpm, 'rain and night slow it');
assert.strictEqual(dry.mode, 'major');
assert.strictEqual(wet.mode, 'minor');
assert.strictEqual(night.mode, 'minor');
assert(hot.density > dry.density && dry.density > cold.density, 'hotter places are busier');
assert(hot.intensity > dry.intensity && dry.intensity > cold.intensity);
assert(night.density < dry.density, 'the night thins it');
for (const m of [dry, wet, night, hot, cold]) assert(m.bpm >= 52 && m.bpm <= 98 && m.density <= 0.7 && m.intensity >= 0 && m.intensity <= 1);
assert.notStrictEqual(moodFrom({ day: 1 }).key, moodFrom({ day: 2 }).key, 'the key changes with the day');
assert.doesNotThrow(() => moodFrom({}));
assert.doesNotThrow(() => moodFrom({ heat_score: NaN, temp_c: undefined, wind_kmh: 'x' }));

// the heat score is continuous
assert(moodFrom({ heat_score: 6 }).intensity > moodFrom({ heat_score: 2 }).intensity && moodFrom({ heat_score: 99 }).intensity === 1);
// weather colour
assert(moodFrom({ weather: 'heavy rain', raining: true }).rain === 1 && moodFrom({ weather: 'drizzle' }).rain === 0.3 && moodFrom(base).rain === 0);
assert(moodFrom({ wind_kmh: 45 }).wind > moodFrom({ wind_kmh: 15 }).wind && moodFrom({ wind_kmh: 5 }).wind === 0);
assert(moodFrom({ ...base, temp_c: 20 }).brightness > moodFrom({ ...base, light: 'night', temp_c: 3 }).brightness, 'a sunny day is brighter than a cold night');

// who is in the room
const lc = layersFor(cold, 'head');
const lh = layersFor(hot, 'head');
assert(!lc.kick && !lc.snare && !lc.keys && !lc.second, 'a cold place is a bass and a few notes');
assert(lh.kick && lh.snare && lh.keys && lh.hat && !lh.second, 'a hot place is the whole band, the second voice waits for the solo');
assert(layersFor(hot, 'solo').second && !layersFor(dry, 'solo').second, 'the second voice joins the solo, in a hot place only');
assert(layersFor(hot, 'breath').kick === (hot.intensity * 0.3 >= 0.3), 'the breath chorus strips the drums back');
assert(layersFor(dry, 'swell').keys && !layersFor(dry, 'breath').keys, 'the piano swells, then breathes');

// bars
for (const mood of [hot, cold, wet]) {
  for (let bar = 0; bar < 96; bar++) {
    const b = planBar(bar, mood, rng(bar), 7);
    assert.strictEqual(b.bass.length, 4);
    assert.strictEqual(b.lead.length, 8);
    assert.strictEqual(b.second.length, 8);
    assert(b.bass.every((n) => n >= 28 && n <= 55), 'bass stays low');
    assert(b.chord.every((n) => n >= 52 && n <= 79), 'chord stays mid');
    assert.strictEqual(b.root % 12, (mood.key + PROGRESSION[bar % 12]) % 12, 'bass root follows the chord');
    assert(b.lead.concat(b.second).filter((n) => n != null).every((n) => n >= 60 && n <= 100), 'lead stays in a singing range');
    assert(b.drums.kick.concat(b.drums.snare, b.drums.hat, b.compSteps).every((s) => s >= 0 && s < 8));
    assert.strictEqual(b.section, FORM[Math.floor(bar / 12) % FORM.length]);
  }
}
assert.deepStrictEqual(planBar(3, hot, rng(5), 7), planBar(3, hot, rng(5), 7), 'the same bar twice is the same bar');

// the form
const notes = (m, section) => { let n = 0; for (let c = 0; c < 40; c++) if (FORM[c % 4] === section) for (let i = 0; i < 12; i++) n += planBar(c * 12 + i, m, rng(i), 3).lead.filter((x) => x != null).length; return n; };
assert(notes(hot, 'solo') > notes(hot, 'head') && notes(hot, 'head') > notes(hot, 'breath'), 'solo busier than head, head busier than the breath');
assert(notes(hot, 'head') > notes(cold, 'head') * 2, 'the lead plays more in a hot place');

// AAB: the same lick over the first eight bars, a new one after
const lickAt = (idx) => planBar(idx, moodFrom({ ...base, heat: 'hot' }), rng(idx), 11).lead.join();
assert.strictEqual(lickAt(0), lickAt(0));
const headBars = [0, 1, 4, 5, 8, 9].map((i) => planBar(i, hot, rng(i), 11).lead.join());
assert.strictEqual(headBars[0], headBars[2], 'bars 1 and 5 play the same lick');
assert.strictEqual(headBars[1], headBars[3], 'bars 2 and 6 play the same lick');
// the response: in bars three and four the lead rests in a head chorus
for (const i of [2, 3, 6, 7, 10, 11]) assert(planBar(i, hot, rng(i), 11).lead.every((n) => n == null), 'the lead leaves bar ' + (i + 1) + ' to the band');

// lead notes belong to the key's scale
const minor = moodFrom({ weather: 'rain', raining: true, heat: 'hot', day: 0 });
const allowed = new Set([0, 3, 5, 6, 7, 10].map((x) => (minor.key + x) % 12));
for (let bar = 0; bar < 150; bar++) for (const n of planBar(bar, minor, rng(bar), 2).lead) if (n != null) assert(allowed.has(n % 12), 'lead note ' + n + ' outside the blues scale');
console.log('blues: all checks passed');
