// Offline test of the choices in web/blues.js (no audio). Run: node scripts/test_blues.mjs
import assert from 'assert';
import { PROGRESSION, rng, moodFrom, planBar } from '../web/blues.js';

assert.strictEqual(PROGRESSION.length, 12);
assert.deepStrictEqual(PROGRESSION.slice(0, 4), [0, 0, 0, 0], 'four bars of I');
assert.deepStrictEqual(PROGRESSION.slice(4, 6), [5, 5], 'then IV');
assert.strictEqual(PROGRESSION[8], 7, 'bar nine is V');

// mood follows the world
const dry = moodFrom({ weather: 'clear sky', light: 'full daylight', heat: 'warm' });
const wet = moodFrom({ weather: 'light rain', raining: true, light: 'full daylight', heat: 'warm' });
const night = moodFrom({ weather: 'clear sky', light: 'night', heat: 'warm' });
const hot = moodFrom({ weather: 'clear sky', light: 'full daylight', heat: 'hot' });
const cold = moodFrom({ weather: 'clear sky', light: 'full daylight', heat: 'cold' });
assert(wet.bpm < dry.bpm && night.bpm < dry.bpm, 'rain and night slow it');
assert.strictEqual(dry.mode, 'major');
assert.strictEqual(wet.mode, 'minor');
assert.strictEqual(night.mode, 'minor');
assert(hot.density > dry.density && dry.density > cold.density, 'hotter places are busier');
assert(night.density < dry.density, 'the night thins it');
assert(cold.full === false && hot.full === true && night.full === false);
for (const m of [dry, wet, night, hot, cold]) assert(m.bpm >= 52 && m.bpm <= 98 && m.density <= 0.7);
assert.notStrictEqual(moodFrom({ day: 1 }).key, moodFrom({ day: 2 }).key, 'the key changes with the day');
assert.doesNotThrow(() => moodFrom({}));

// bars
const mood = moodFrom({ weather: 'clear sky', light: 'full daylight', heat: 'hot', day: 0 });
for (let bar = 0; bar < 48; bar++) {
  const b = planBar(bar, mood, rng(bar));
  assert.strictEqual(b.bass.length, 4);
  assert.strictEqual(b.lead.length, 8);
  assert(b.bass.every((n) => n >= 28 && n <= 55), 'bass stays low');
  assert(b.chord.every((n) => n >= 52 && n <= 76), 'chord stays mid');
  assert.strictEqual(b.root % 12, (mood.key + PROGRESSION[bar % 12]) % 12, 'bass root follows the chord');
  const scaleOk = b.lead.filter((n) => n != null).every((n) => n >= 60 && n <= 100);
  assert(scaleOk, 'lead stays in a singing range');
}
assert.deepStrictEqual(planBar(3, mood, rng(5)), planBar(3, mood, rng(5)), 'the same bar twice is the same bar');

// lead density follows mood
const count = (m) => { let n = 0; for (let bar = 0; bar < 200; bar++) n += planBar(bar, m, rng(bar)).lead.filter((x) => x != null).length; return n; };
assert(count(hot) > count(cold) * 2, 'the lead plays more in a hot place');
// lead notes belong to the key's scale
const minor = moodFrom({ weather: 'rain', raining: true, heat: 'hot', day: 0 });
const allowed = new Set([0, 3, 5, 6, 7, 10].map((x) => (minor.key + x) % 12));
for (let bar = 0; bar < 100; bar++) for (const n of planBar(bar, minor, rng(bar)).lead) if (n != null) assert(allowed.has(n % 12), 'lead note ' + n + ' outside the blues scale');
console.log('blues: all checks passed');
