// Offline test of the narrator (web/jasmine.js) and of scripts/jasmine.mjs against a stand-in for DeepSeek. Run: node scripts/test_jasmine.mjs
import assert from 'assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { STYLES, PAIN, findEvents, pickMoments, packet, truthOf, userPrompt, parseNarration, checkClaims, score, ABOUT } from '../web/jasmine.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// ---- a made-up run: fed, then starving from window 100, fed again at 200 with a buff, moved at 400, disappointed at 500
const cols = ['id', 't', 'place', 'energy', 'hunger', 'P', 'mood_P', 'gain', 'told', 'recalls', 'rescues', 'expect', 'expect_told', 'buff', 'frus'];
const rows = Array.from({ length: 800 }, (_, i) => {
  const n = i + 1;
  const energy = n < 100 ? 0.7 : n < 200 ? 0 : Math.min(0.6, 0.04 * (n - 199));   // as in a real run: it climbs a fact at a time
  return { id: n, t: n * 10, place: n < 50 ? 'street' : n < 600 ? 'Alpha Gardens' : 'Beta Hall', energy, hunger: n >= 100 && n < 200 ? 1 : 0.1, P: n === 500 ? -0.7 : n >= 200 && n < 230 ? 0.8 : 0, mood_P: n >= 150 && n < 200 ? -0.5 : 0.1,
    gain: n >= 200 && n < 230 ? 1 : 0, told: n === 200 ? 'Alpha Gardens: a park.' : '', recalls: n, rescues: n >= 400 ? 1 : 0, expect: 0, expect_told: n === 500 ? 1 : 0, buff: n >= 205 && n < 300 ? 0.5 : 0,
    frus: n >= 100 && n < 200 ? Math.min(1, (n - 99) / 60) : n >= 200 ? Math.max(0, 1 - (n - 199) * 0.2) : 0 };   // `expect` (the world's view) is 0 throughout, as when she has no sense of where food is
});
const ev = findEvents(rows, [{ n: 400, moved: true, km: 4.2, by: 'rule' }]);
const of = (t) => ev.filter((e) => e.type === t);
assert(of('starving').length === 1 && of('starving')[0].n === 100, 'starvation begins when energy falls under 0.05');
assert(of('fed_again').length === 1 && of('fed_again')[0].n === 200 && of('fed_again')[0].after_windows === 100, 'and ends with food after at least 30 windows');
assert(of('ecstasy').length === 1 && of('ecstasy')[0].n === 205, 'a buff rising past 0.3 is ecstasy');
assert(of('rescue').length === 1 && of('rescue')[0].n === 400 && of('rescue')[0].km === 4.2 && of('rescue')[0].by === 'rule', 'a rescue, with what the parent logged');
assert(of('disappointment').length === 1 && of('disappointment')[0].n === 500, 'expecting food and hurting is disappointment (what her mind expected, not the world\'s column, which is 0 here)');
assert(of('searching').length === 1 && of('searching')[0].n === 129 && of('deep_search').length === 1 && of('deep_search')[0].n === 153, 'a long search crosses 0.5 and then 0.9 frustration: ' + of('searching').map((e) => e.n) + ' ' + of('deep_search').map((e) => e.n));
assert(of('low_mood').length === 1 && of('low_mood')[0].n === 150, 'a mood falling to -0.4 is told once until it recovers');
const old = findEvents(rows.map(({ frus, expect_told, ...r }) => ({ ...r, expect: r.id === 500 ? 1 : 0, hunger: r.hunger })));
assert(old.some((e) => e.type === 'searching') && old.some((e) => e.type === 'disappointment'), 'a run from before frustration and expect_told still has its searches (a long hungry stretch) and disappointments (the old column)');
assert.deepStrictEqual(of('new_place').map((e) => e.n), [50, 600], 'each place the first time (streets are not places)');
assert.deepStrictEqual(of('hour').map((e) => e.n), [360, 720], 'an hour of her time');

const ms = pickMoments(ev, 6);
assert(ms.length <= 6 && ms.every((m, i) => i === 0 || m.n > ms[i - 1].n), 'at most K, in time order');
assert(ms.some((m) => m.type === 'rescue') && ms.some((m) => m.type === 'ecstasy'), 'the rescue and the ecstasy are told');
for (let i = 1; i < ms.length; i++) assert(ms[i].n - ms[i - 1].n >= 40, 'moments are not crowded together');
assert(ms.filter((m) => PAIN.includes(m.type)).length >= 2, 'at least a third of the moments tell of pain when the run has it: ' + ms.map((m) => m.type));
const plenty = [...Array.from({ length: 100 }, (_, i) => ({ id: 'new_place@' + i * 50, type: 'new_place', n: i * 50 })), ...Array.from({ length: 30 }, (_, i) => ({ id: 'ecstasy@' + (i * 50 + 25), type: 'ecstasy', n: i * 50 + 25 })), ...Array.from({ length: 12 }, (_, i) => ({ id: 'searching@' + (i * 400 + 7), type: 'searching', n: i * 400 + 7 })), ...Array.from({ length: 12 }, (_, i) => ({ id: 'low_mood@' + (i * 400 + 207), type: 'low_mood', n: i * 400 + 207 }))];
assert((() => { const k = pickMoments(plenty, 30).filter((m) => PAIN.includes(m.type)).length; return k >= 10 && k <= 16; })(), 'even among many joys, a third of the moments are pains, and no more than about half: ' + pickMoments(plenty, 30).map((m) => m.type[0]).join(''));
const many = Array.from({ length: 200 }, (_, i) => ({ id: 'new_place@' + i * 50, type: 'new_place', n: i * 50 }));
assert(pickMoments(many, 10).length === 10, 'K moments when there are plenty');

// ---- what is shown, what is claimed, what is true
const resc = ms.find((m) => m.type === 'rescue'), pk = packet(rows, resc, ev);
assert(pk.moment.id === 'rescue@400' && pk.moment.km_moved === 4.2 && pk.events.includes('rescue@400') && pk.state.energy_start === 0.6, 'the packet: ' + JSON.stringify(pk.moment));
const shown = JSON.parse(userPrompt(pk, ['a', 'b', 'c']));
assert(!('trace' in shown) && !('_w' in shown) && shown.what_you_said_just_before.length === 2, 'the narrator is not shown the sparkline or the indices, only the last two lines');
assert(/rescue@400/.test(userPrompt(pk)) && !/lat|lon/.test(userPrompt(pk)), 'it is given the event ids, and no positions');
const ecst = packet(rows, ms.find((m) => m.type === 'fed_again') || of('fed_again')[0], ev);
assert(truthOf(rows, ecst, 'food') === '+' && truthOf(rows, ecst, 'energy') === '+' && truthOf(rows, ecst, 'mood') === '+' && truthOf(rows, ecst, 'hunger') === '+', 'the rows say she was fed, energy rose, mood positive, and she was hungry for half the window: ' + ['food', 'energy', 'mood', 'hunger'].map((a) => truthOf(rows, ecst, a)));
const starv = packet(rows, of('starving')[0], ev);
assert(truthOf(rows, starv, 'hunger') === '+' || truthOf(rows, starv, 'hunger') === '0', 'hunger around the start of the starvation is not "not hungry"');
const deep = packet(rows, of('deep_search')[0], ev);
assert(truthOf(rows, deep, 'frustration') === '+' && truthOf(rows, starv, 'frustration') !== '-' && truthOf(rows, ecst, 'frustration') === '+', 'frustration is read from the rows: ' + ['deep', 'starv', 'fed'].map((k, i) => truthOf(rows, [deep, starv, ecst][i], 'frustration')));
assert(deep.state.frustration_mean > 0.6 && deep.state.windows_since_she_last_ate > 0, 'the packet carries how long she has gone without food');
assert.strictEqual(truthOf(rows, ecst, 'weather'), null, 'only five things can be claimed');
const c = checkClaims(rows, ecst, [{ about: 'food', sign: '+', event: 'fed_again@200' }, { about: 'food', sign: '-', event: 'fed_again@200' }, { about: 'mood', sign: '+', event: 'rescue@400' }, { about: 'energy', sign: '+', event: 'fed_again@200' }]);
assert(c.total === 4 && c.valid === 2 && c.details[1].ok === false && /rows say/.test(c.details[1].reason) && /not one it was given/.test(c.details[2].reason), 'claims are checked against the rows and against the events it was given: ' + JSON.stringify(c.details.map((d) => d.ok)));

// ---- reading the answer
const good = parseNarration('```json\n{"text":"  She eats. ","claims":[{"about":"food","sign":"+","event":"x@1"},{"about":"love","sign":"+","event":"x@1"},{"about":"mood","sign":"?","event":"x@1"},{"about":"mood","sign":"-","event":"x@1"},"junk"]}\n```');
assert(good.ok && good.text === 'She eats.' && good.claims.length === 2 && good.claimed === 5, 'fences, trimming, and claims about other things or with other signs dropped: ' + JSON.stringify(good));
assert(parseNarration('Sure: {"text":"in talk","claims":[]}').ok && parseNarration('{"text":"a"}').claims.length === 0, 'JSON inside talk; no claims is allowed');
for (const bad of ['', 'nothing', '{"claims":[]}', '{"text":""}', '{"text":5}', 'null']) assert.strictEqual(parseNarration(bad).ok, false, 'refused: ' + JSON.stringify(bad));
const sc = score([{ text: 'abcd', check: { total: 4, valid: 3 } }, { text: 'ab', check: { total: 0, valid: 0 } }]);
assert(sc.faithfulness === 0.75 && sc.silent === 1 && sc.chars === 3 && sc.moments === 2, 'the score');
assert(STYLES.observer.system !== STYLES.lynch.system && /no metaphor/i.test(STYLES.observer.system) && /Lynch/.test(STYLES.lynch.system) && ABOUT.length === 5, 'two manners, the same rules');
for (const s of Object.values(STYLES)) assert(/never say more than the evidence shows/i.test(s.system) && /have no power/i.test(s.system), 'both are held to the evidence and have no power');

// ---- the whole thing, against a stand-in for DeepSeek
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jasmine-')), run = path.join(dir, 'run');
fs.mkdirSync(run); fs.writeFileSync(path.join(run, 'rows.csv'), cols.join(',') + '\n' + rows.map((r) => cols.map((k) => (k === 'told' ? JSON.stringify(r[k]) : r[k])).join(',')).join('\n') + '\n');
let calls = 0, systems = new Set();
const srv = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
  calls++; const j = JSON.parse(b), user = JSON.parse(j.messages[1].content); systems.add(j.messages[0].content.includes('documentary observer') ? 'observer' : 'lynch');
  const content = calls % 7 === 0 ? 'I will not answer in JSON' : JSON.stringify({ text: j.messages[0].content.includes('documentary observer') ? 'She is fed.' : 'A hum in the wall, then quiet.', claims: [{ about: 'food', sign: '+', event: user.events[0] }] });
  res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ choices: [{ message: { content } }] })); }); });
await new Promise((r) => srv.listen(0, r));
const go = () => new Promise((resolve) => { const c = spawn(process.execPath, [path.join(here, 'jasmine.mjs'), '--run', run, '--moments', '8', '--max-minutes', '1'], { env: { ...process.env, DEEPSEEK_BASE: 'http://127.0.0.1:' + srv.address().port, DEEPSEEK_API_KEY: 'stub' } }); let out = ''; c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); c.on('exit', (code) => resolve({ code, out })); });
const r1 = await go(), first = calls;
assert(r1.code === 0 && systems.has('observer') && systems.has('lynch'), 'it runs both manners: ' + r1.out.slice(-300));
const out = path.join(run, 'jasmine');
assert(fs.existsSync(path.join(out, 'moments.json')) && fs.existsSync(path.join(out, 'observer.jsonl')) && fs.existsSync(path.join(out, 'lynch.jsonl')), 'the lines are kept as they come');
const told = fs.readFileSync(path.join(out, 'observer.jsonl'), 'utf8').split('\n').filter(Boolean).map(JSON.parse);
assert(told.length >= 5 && told.every((t) => t.text && t.check && t.id), 'each moment told, with its check');
assert(/no usable answer/.test(r1.out), 'an answer that is not JSON is reported and skipped');
const html = fs.readFileSync(path.join(out, 'report.html'), 'utf8');
assert(/OBSERVER/.test(html) && /LYNCH/.test(html) && /JASMINE TELLS/.test(html) && /class="(ok|no)"/.test(html) && !/NaN|undefined/.test(html), 'a page with both, side by side, with the checks');
const r2 = await go();
assert(r2.code === 0 && calls - first <= 4, 'running again only tells what is missing: ' + (calls - first) + ' calls the second time');
srv.close(); fs.rmSync(dir, { recursive: true });
console.log('jasmine: all checks passed');
