// Offline test of web/session.js with a fake io (no network). Run: node scripts/test_session.mjs
import assert from 'assert';
import { Session, validateSense, START, EVENTS_MAX, GIVE_UP_RETRY_MS } from '../web/session.js';
import { FEATURES } from '../web/affect.js';

const pois = [
  { name: 'The Rocket', class: 'pub', lat: 51.5110, lon: -0.2446 }, { name: 'Hopper Coffee', class: 'cafe', lat: 51.5112, lon: -0.2440 },
  { name: 'Acton Park Garden', class: 'garden', lat: 51.5125, lon: -0.2420 }, { name: 'Acton Town Hall', class: 'town_hall', lat: 51.5130, lon: -0.2415 },
  { name: 'Local Museum', class: 'museum', lat: 51.5140, lon: -0.2400 }, { name: 'Pie Shop', class: 'restaurant', lat: 51.5142, lon: -0.2399 },
  { name: 'Old Bank', class: 'monument', lat: 51.5090, lon: -0.2470 }, { name: 'Corner Cinema', class: 'cinema', lat: 51.5085, lon: -0.2490 },
];
let kcalls = 0;
const io = {
  pois: async () => pois,
  knowledge: async (pos) => { kcalls++; return { places: pois.map((p, i) => ({ name: p.name, lat: p.lat, lon: p.lon, facts: Array.from({ length: 6 }, (_, k) => `${p.name} fact ${k}: a sentence long enough to be counted as a fact about number ${i}.`) })) }; },
};
const feat = (v) => ({ features: Object.fromEntries(FEATURES.map((k) => [k, v])), device: 'esp-01', lat: 51.51, lon: -0.24, battery: 80, rssi: -60 });

(async () => {
  // validation: nothing is trusted
  assert(validateSense(null).ok === false && validateSense({}).ok === false && validateSense({ features: { luminance_mean: 'x' } }).ok === false);
  const v = validateSense({ ...feat(2), device: 'bad name!<script>' });
  assert(v.ok && v.sense.features.loudness_rel === 1 && v.sense.device === 'badnamescript', 'values clipped, device cleaned');
  assert(validateSense({ ...feat(0.5), lat: 999 }).sense.lat === null, 'a position out of range is dropped');

  // a sensor with only some of the senses (a camera and no microphone)
  const partial = { ...feat(0.5), partial: true, features: { ...feat(0.5).features, loudness_rel: null, centroid_norm: null, flatness: null, onset_norm: null } };
  const pv = validateSense(partial); assert(pv.ok && pv.sense.features.loudness_rel === null && pv.sense.features.luminance_mean === 0.5, 'partial: the senses it has are kept, the others are null');
  assert(validateSense({ ...partial, partial: false }).ok === false && validateSense({ ...partial, partial: undefined }).ok === false, 'without partial: true a missing sense is still an error');
  assert(validateSense({ ...feat(0.5), partial: true, features: Object.fromEntries(FEATURES.map((k) => [k, null])) }).ok === false, 'and a window with no sense at all is refused');

  // a simulated walk
  const s = new Session({ seed: 3, io });
  let rows = []; for (let i = 0; i < 120; i++) { const r = await s.step(); if (r) rows.push(r); }
  assert(rows.length === 120 && s.n === 120 && kcalls >= 1, 'the walk runs and asks for facts: ' + kcalls);
  const r = rows[119];
  for (const k of ['id', 't', 'place', 'surprise', 'nodes', 'known', 'energy', 'strength', 'recalls', 'forgot', 'rumination', 'P', 'A', 'D', 'hunger', 'mood_P', 'z_loudness_rel', 'provenance']) assert(r[k] !== undefined, 'row has ' + k);
  assert(r.provenance.startsWith('simulated') && s.mind.gng.nodes.length > 3 && s.mind.knowledge.total() > 10, 'it learned');
  assert(s.events.some((e) => e.type === 'told') && s.events.some((e) => e.type === 'concept') && s.events.some((e) => e.type === 'dream'), 'events are recorded');
  const snap = s.snapshot(100);
  assert(snap.rows.length === 20 && snap.graph.nodes.length === s.mind.gng.nodes.length && snap.graph.nodes[0].w.length === 42 && snap.stats.energy >= 0, 'a snapshot carries the new rows and the graph');
  assert(JSON.stringify(snap).length < 600000, 'and is not enormous: ' + JSON.stringify(snap).length);

  // save and load: she carries on from where she was
  const saved = JSON.parse(JSON.stringify(s.toJSON()));
  const s2 = Session.fromJSON(saved, io);
  assert(s2.n === s.n && s2.mind.gng.nodes.length === s.mind.gng.nodes.length && s2.walker.visited.size === s.walker.visited.size && s2.articles.size === s.articles.size, 'the same after a round trip');
  const nodesBefore = s2.mind.gng.nodes.length; for (let i = 0; i < 30; i++) await s2.step();
  assert(s2.n === 150 && s2.rows.length === 30 && s2.mind.gng.nodes.length >= 3, 'and carries on');

  // the sensor path: only real windows in "esp" mode, a fresh one in "mixed"
  const e = new Session({ seed: 4, io }); e.settings.source = 'esp';
  assert(await e.step() === null && e.n === 0, 'it waits for a real window');
  assert(e.pushSense({ features: {} }).ok === false);
  assert(e.pushSense(feat(0.4)).ok && e.espStatus().count === 1 && e.espStatus().device === 'esp-01');
  const er = await e.step();
  assert(er && er.provenance.startsWith('sensed (esp-01)') && Math.abs(er.loudness_rel - 0.4) < 1e-9 && Math.abs(er.lat - 51.51) < 1e-9, 'a real window becomes a row with its own provenance and position');
  assert(await e.step() === null, 'and then it waits again');
  const m = new Session({ seed: 5, io }); m.settings.source = 'mixed';
  const mr0 = await m.step(); assert(mr0.provenance.startsWith('simulated'), 'mixed: simulated when there is nothing fresh');
  m.pushSense(feat(0.9)); const mr1 = await m.step(); assert(mr1.provenance.startsWith('sensed'), 'mixed: real when there is');
  // the light: smooth, and the walk does not depend on the browser
  assert(Number.isFinite(s.hours()) && ['night', 'dawn', 'day', 'golden', 'dusk'].includes(s.lightNow()));
  // two clocks: what she senses and every record is the real moment (UTC), the sped-up clock is only a display
  { let real = Date.UTC(2026, 10, 1, 3, 0, 0);   // 03:00 UTC: night in London, while the sped-up clock starts at 17:30 (golden light)
    const c = new Session({ seed: 11, io, utc: () => real });
    const r0 = await c.step();
    assert(r0.utc === real && r0.light === 'night' && c.clock === '03:00:00' && c.simClock === '17:30', `the row carries the real moment and the light of that moment, not of the sped-up clock: ${r0.light} ${c.clock} ${c.simClock}`);
    for (let i = 0; i < 400; i++) await c.step();   // over an hour of her sped-up time, no real time passes
    assert(c.simClock !== '17:30' && c.lightNow() === 'night' && c.clock === '03:00:00', 'an hour of the sped-up clock does not move the light she senses: ' + c.simClock + ' ' + c.lightNow());
    real = Date.UTC(2026, 10, 1, 12, 0, 0); const r1 = await c.step();
    assert(r1.utc === real && r1.light === 'day' && c.snapshot(0).clock === '12:00:00' && c.snapshot(0).simClock === c.simClock, 'when the real clock moves, the light moves with it');
    assert(c.told.every((f) => Number.isFinite(f.utc)), 'what she was told is stamped with the real moment too'); }
  // Wikipedia says "too many requests": the cell is not forgotten, she waits and asks again
  let clock = 1_000_000, calls = 0;
  const flaky = { pois: async () => pois, knowledge: async () => { calls++; if (calls <= 2) throw new Error('wikipedia 429'); return { places: [{ name: 'The Rocket', lat: 51.5110, lon: -0.2446, facts: ['The Rocket fact: a sentence long enough to be counted as a fact here.'] }] }; } };
  const f = new Session({ seed: 6, io: flaky, now: () => clock, knowledgeMinMs: 1000 });
  await f.ensureKnowledge(START); assert(calls === 1 && f.kcells.size === 0 && /429/.test(f.note), 'a failed cell is not marked done: ' + f.note);
  await f.ensureKnowledge(START); assert(calls === 1, 'it does not ask again during the backoff');
  clock += 40000; await f.ensureKnowledge(START); assert(calls === 2 && f.kcells.size === 0, 'it asks again after the backoff and is refused again');
  clock += 200000; await f.ensureKnowledge(START); assert(calls === 3 && f.kcells.size === 1 && f.articles.size === 1 && f.note === '', 'and gets its facts in the end');
  clock += 10; await f.ensureKnowledge({ lat: 51.52, lon: -0.2 }); assert(calls === 3, 'never faster than one request per knowledgeMinMs');
  // waitForFacts: she does not walk on into a cell nobody has told her about yet
  let clock2 = 5_000_000, calls2 = 0;
  const slow = { pois: async () => pois, knowledge: async () => { calls2++; if (calls2 === 1) throw new Error('wikipedia 429'); return { places: [{ name: 'The Rocket', lat: 51.5110, lon: -0.2446, facts: ['The Rocket fact: a sentence long enough to be counted as a fact here.'] }] }; } };
  const w = new Session({ seed: 8, io: slow, now: () => clock2, knowledgeMinMs: 1000, waitForFacts: true });
  assert(await w.step() === null && w.n === 0, 'she waits while Wikipedia refuses');
  clock2 += 40000; assert(await w.step() !== null && w.n === 1, 'and goes on once it has answered');
  // the tether is saved with the session
  assert(Session.fromJSON(JSON.parse(JSON.stringify(s.toJSON())), io).walker.radius === 6000);
  // what happened is kept as long as the rows: a run of days must not hold every event it ever had
  {
    const b = new Session({ seed: 9, io, radius: 0 });
    for (let i = 0; i < 5; i++) await b.step();
    b.events = Array.from({ length: 45000 }, (_, i) => ({ id: i, type: 'told' })); b.n = 21499;
    await b.step();
    assert(b.n === 21500 && b.events.length <= EVENTS_MAX + 5 && b.events.every((e) => e.id > b.n - 20000), 'events are trimmed to what the rows keep: ' + b.events.length);
  }

  // the network is down for a while: a cell given up after three failures is asked again an hour later, not left without facts for good
  {
    let ck = 9_000_000, up = false, n = 0;
    const net = { pois: async () => pois, knowledge: async () => { n++; if (!up) throw new Error('offline'); return { places: [{ name: 'The Rocket', lat: 51.5110, lon: -0.2446, facts: ['The Rocket is a sentence long enough to be counted as a fact here.'] }] }; } };
    const g = new Session({ seed: 12, io: net, now: () => ck, knowledgeMinMs: 1000 });
    for (let i = 0; i < 3; i++) { await g.ensureKnowledge(START); ck += 400000; }
    assert(n === 3 && g.kcells.size === 1 && g.articles.size === 0, 'three failures: the cell is given up for now');
    up = true; await g.ensureKnowledge(START); assert(n === 3, 'not asked again at once');
    ck += GIVE_UP_RETRY_MS; await g.ensureKnowledge(START);
    assert(n === 4 && g.articles.size === 1 && g.kcells.size === 1, 'an hour later it is asked again, and the facts come');
  }

  // the background mind waits for the places round her as it waits for facts: a slow tile must not decide which window first sees a place (runs must be the same from their seed)
  {
    let gen = 0; const slowTiles = { pois: (pos) => new Promise((r) => setTimeout(() => r([{ name: 'Tile ' + (++gen), lat: pos.lat, lon: pos.lon, cls: 'pub', score: 2, keys: [] }]), 30)), knowledge: async () => ({ places: [] }) };
    const w2 = new Session({ seed: 13, io: slowTiles, radius: 0, waitForFacts: true, knowledgeMinMs: 0 });
    await w2.step(); w2.walker.pos = { lat: START.lat + 0.01, lon: START.lon }; w2.walker.target = null;
    await w2.step();
    assert(w2.pois[0].name === 'Tile 2', 'the places of where she now is are there in the same window: ' + w2.pois[0].name);
  }

  // dreamBouts: full, she falls asleep where she stands, is told nothing, dreams, and the dreaming makes her a little hungry; then she wakes
  {
    const d = new Session({ seed: 5, io });
    for (let i = 0; i < 60; i++) await d.step();
    Object.assign(d.mind.p, { dreamBouts: 1 }); d.mind.energy = 0.95;
    const before = { ...d.walker.pos }, known = d.mind.knowledge.total(), dreamsBefore = d.events.filter((e) => e.type === 'dream').length;
    const r1 = await d.step();
    assert(d.asleep && r1.asleep === 1 && d.sleeps === 1 && d.marks.some((m) => m.type === 'sleep'), 'full, she falls asleep');
    for (let i = 0; i < 9; i++) await d.step();
    assert(d.walker.pos.lat === before.lat && d.walker.pos.lon === before.lon, 'asleep, she does not walk');
    assert(d.mind.knowledge.total() === known, 'asleep, she is told nothing');
    assert(d.events.filter((e) => e.type === 'dream').length - dreamsBefore >= 3, 'asleep, she dreams');
    let n = 0; while (d.asleep && n++ < 2000) await d.step();
    assert(!d.asleep && d.marks.some((m) => m.type === 'wake') && d.mind.energy <= d.mind.p.dreamLow + 0.05, 'dreamt down to dreamLow, she wakes: ' + d.mind.energy + ' after ' + n);
    assert(n > 15, 'a dream is a while, not a window: ' + n);
    const j = Session.fromJSON(JSON.parse(JSON.stringify(d.toJSON())), io); assert(j.sleeps === d.sleeps && j.asleep === d.asleep, 'the sleep is saved');
    // off (the default), she dreams on the old schedule and never sleeps
    const o = new Session({ seed: 5, io }); o.mind.energy = 0.95; for (let i = 0; i < 40; i++) await o.step();
    assert(!o.asleep && o.sleeps === 0 && o.events.some((e) => e.type === 'dream'), 'without dreamBouts nothing changes');
  }

  // moveHome: a rescue moves her house beyond her old ground, and the tether goes with her
  {
    const h = new Session({ seed: 6, io, radius: 300, rescue: true, moveHome: true });
    await h.step();
    h.map = { items: [{ name: 'Near', lat: 51.5105, lon: -0.2446, rem: 9 }, { name: 'Far', lat: 51.5300, lon: -0.2000, rem: 9 }], left: () => 9 };
    const c = h.rescueCandidates(4);
    assert(c.length === 1 && c[0].name === 'Far', 'only places beyond her old ground are offered: ' + c.map((x) => x.name));
    const rec = h.rescue(c[0], { by: 'rule' });
    assert(rec.home && h.walker.home.lat === c[0].lat && h.walker.home.lon === c[0].lon, 'where she is put down is her home now');
    const k = Session.fromJSON(JSON.parse(JSON.stringify(h.toJSON())), io); assert(k.walker.home.lat === c[0].lat, 'her home is saved');
    const nr = new Session({ seed: 6, io, rescue: true }); await nr.step();
    nr.map = { items: [{ name: 'Near', lat: 51.5150, lon: -0.2446, rem: 9 }, { name: 'Rich, far', lat: 48.8566, lon: 2.3522, rem: 90 }], left: (a) => a.rem };
    assert(nr.rescueCandidates(4)[0].name === 'Rich, far' && nr.rescueCandidates(4, { near: 20 })[0].name === 'Near', 'with near, rich ground close by beats richer ground far away');
    const plain = new Session({ seed: 6, io, radius: 300, rescue: true }); await plain.step(); plain.map = h.map;
    assert(plain.rescueCandidates(4).length === 2, 'without moveHome every rich place may be offered');
    plain.rescue(plain.rescueCandidates(4)[0]); assert(plain.walker.home.lat === START.lat, 'and her home stays where it was');
  }

  // start: she may begin anywhere, and it is saved
  {
    const at = { lat: 48.8566, lon: 2.3522 }, p = new Session({ seed: 2, io, start: at });
    assert(p.walker.pos.lat === at.lat && p.walker.home.lon === at.lon && p.trail[0].lat === at.lat, 'she begins where she is set down');
    const r = await p.step(); assert(r.dist_home_m < 2000, 'and her distance from home is counted from there: ' + r.dist_home_m);
    assert(Session.fromJSON(JSON.parse(JSON.stringify(p.toJSON())), io).start.lat === at.lat, 'the start is saved');
    assert(new Session({ seed: 2, io }).start.lat === START.lat, 'without it, START');
  }

  console.log('session: all checks passed');
})().catch((err) => { console.error(err); process.exit(1); });
