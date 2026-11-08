// Offline test of web/jasmine_wake.js and of Yasmine's wakeable law (web/session.js). Run: node scripts/test_jasmine_wake.mjs
import assert from 'assert';
import { pickRule, parseChoice, wakeInfo, apply, ACTIONS } from '../web/jasmine_wake.js';
import { Session } from '../web/session.js';

const pois = [{ name: 'The Rocket', class: 'pub', lat: 51.5110, lon: -0.2446 }, { name: 'Hopper Coffee', class: 'cafe', lat: 51.5112, lon: -0.2440 }];
const io = { pois: async () => pois, knowledge: async () => ({ places: pois.map((p) => ({ ...p, facts: Array.from({ length: 6 }, (_, k) => `${p.name} fact ${k}: a sentence long enough to be counted as one.`) })) }) };
const base = { minutes_asleep_now: 1, share_of_the_last_hour_asleep: 0.1, share_of_her_concepts_born_in_dreams: 0.05, light_now: 'night' };

(async () => {
  // the rule
  assert(pickRule(base).choice === 'let', 'a short sleep is let be');
  assert(pickRule({ ...base, minutes_asleep_now: 5 }).choice === 'light', 'a long sleep at night: the light');
  assert(pickRule({ ...base, minutes_asleep_now: 5, light_now: 'day' }).choice === 'rain', 'by day the light does little: rain');
  assert(pickRule({ ...base, share_of_the_last_hour_asleep: 0.4 }).choice !== 'let' && pickRule({ ...base, share_of_her_concepts_born_in_dreams: 0.3 }).choice !== 'let', 'too much sleep or too many dreamt concepts');
  // reading DeepSeek
  assert.deepStrictEqual(parseChoice('```json\n{"choice":"rain","reason":"x"}\n```'), { ok: true, choice: 'rain', reason: 'x' });
  assert(parseChoice('{"choice":"wake her"}').ok === false && parseChoice('nonsense').ok === false, 'only let, light or rain');
  assert(ACTIONS.length === 3);

  // Yasmine's side: asleep, her world wakes her or not
  const s = new Session({ seed: 9, io });
  for (let i = 0; i < 80; i++) await s.step();
  Object.assign(s.mind.p, { dreamBouts: 1, wakeable: 1 });
  s.mind.energy = 0.99; await s.step(); assert(s.asleep, 'full, she sleeps');
  const info = wakeInfo(s); for (const k of ['minutes_asleep_now', 'share_of_the_last_hour_asleep', 'share_of_her_concepts_born_in_dreams', 'concepts_forgotten_in_the_last_hour', 'times_woken_in_the_last_hour', 'how_full_she_is', 'light_now', 'raining']) assert(info[k] !== undefined, 'Jasmine sees ' + k);
  for (let i = 0; i < 6; i++) await s.step();
  assert(s.asleep && s.woken === 0, 'a quiet world lets her sleep');
  // moved while asleep: a jolt wakes her, and frightens her
  const P0 = s.last.P;
  s.moveTo({ lat: 51.5112, lon: -0.2440, name: 'Hopper Coffee' }, { by: 'test' });
  const r = await s.step();
  assert(!s.asleep && s.woken === 1 && r.woken === 1 && r.asleep === 0 && s.marks.some((m) => m.type === 'woken'), 'moved asleep, she wakes');
  assert(r.P < P0 - 0.2, 'woken, she is startled: ' + P0 + ' -> ' + r.P);
  // and she cannot fall asleep again at once
  s.mind.energy = 0.99; for (let i = 0; i < 10; i++) await s.step();
  assert(!s.asleep, 'woken, she stays awake a while (wakeRest)');
  // the light at night: the fresh sleeper is deep, the late one is not
  const t = new Session({ seed: 9, io }); t.settings.light = 'night';
  for (let i = 0; i < 120; i++) await t.step();
  Object.assign(t.mind.p, { dreamBouts: 1, wakeable: 1 });
  t.mind.energy = 0.5; t.asleep = true;   // late in a sleep: shallow
  const before = apply(t, 'light'); assert(t.settings.light === 'day' && before.light === 'night', 'light: her world brightens, and what it was is kept');
  await t.step();
  assert(!t.asleep && t.woken === 1, 'shallow, the light wakes her (disturbance ' + t.disturb + ')');
  // rain beginning wakes a shallow sleeper, not a deep one
  const w = new Session({ seed: 9, io }); for (let i = 0; i < 80; i++) await w.step();
  Object.assign(w.mind.p, { dreamBouts: 1, wakeable: 1 });
  w.mind.energy = 0.5; w.asleep = true; w.settings.raining = true; await w.step();
  assert(!w.asleep && w.disturb >= w.mind.p.rainJolt, 'rain on the roof wakes her when she sleeps lightly: ' + w.disturb);
  const deep = new Session({ seed: 9, io }); for (let i = 0; i < 80; i++) await deep.step();
  Object.assign(deep.mind.p, { dreamBouts: 1, wakeable: 1 }); deep.mind.energy = 0.94; deep.asleep = true; deep.settings.raining = true; await deep.step();
  assert(deep.asleep, 'but not when she is full and deep asleep');
  // nobody can wake her without the law
  const u = new Session({ seed: 9, io }); for (let i = 0; i < 40; i++) await u.step();
  Object.assign(u.mind.p, { dreamBouts: 1 }); u.mind.energy = 0.99; await u.step(); assert(u.asleep);
  u.moveTo({ lat: 51.5112, lon: -0.2440 }, { by: 'test' }); await u.step(); assert(u.asleep && u.woken === 0, 'without wakeable she sleeps on');
  // a dreamt concept is marked
  const d = new Session({ seed: 4, io }); for (let i = 0; i < 200; i++) await d.step();
  assert(d.dreamtShare() >= 0 && d.dreamtShare() <= 1, 'the dreamt share is a share');
  console.log('jasmine_wake: all checks passed');
})().catch((err) => { console.error(err); process.exit(1); });
