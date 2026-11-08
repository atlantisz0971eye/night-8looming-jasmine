// One run of Yasmine's mind, the same in the page and in the background daemon: the simulated walk (or real sensor windows
// when they arrive), the baselines, the learning mind, what she is told, her memory rows. Pure apart from `io`, which the
// caller supplies (places and facts), so it runs in a browser and in node.
//
// A sensor window is { features: {name: 0..1 for each of FEATURES}, device, t, lat, lon, battery }. The page and the ESP
// send the same thing; see docs/esp_protocol.md. `source` decides where the features come from: 'sim' (worked out from
// the map), 'esp' (only real windows; a step waits for one) or 'mixed' (a real window when there is a fresh one).
import { distanceM } from './heat.js';
import { Baselines, FEATURES } from './affect.js';
import { rng, lightPhaseAt, lightLevel, placeContext, synthFeatures, Walker, solarHour, utcClock } from './simsense.js';
import { pickCandidates, destination } from './guide.js';
import { Mind } from './learn.js';
import { checkMind } from './health.js';
import { FoodMap } from './food.js';
import { DIALS, summarize, dialsNow } from './supervisor.js';

export const START = { lat: 51.5102, lon: -0.2446 }; // between Acton and White City
const round = (x, n = 3) => Math.round(x * 10 ** n) / 10 ** n;
const FRESH_MS = 30000;
export const EVENTS_MAX = 30000;
export const GIVE_UP_RETRY_MS = 3600000;
export const DREAM_ASK_GAP = 60;   // windows (ten minutes of her time) between two dreams the audience asked for through Jasmine: a room that keeps calling for one cannot make her dream on and on   // events (concepts born, facts told, dreams, marks) kept with the rows

// A sensor window checked and cleaned: unknown keys dropped, values clipped to 0..1, nothing trusted.
export function validateSense(body) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'body must be a JSON object' };
  const f = body.features;
  if (!f || typeof f !== 'object') return { ok: false, error: 'features missing' };
  const features = {};
  for (const k of FEATURES) {
    // a sensor that has only some of the senses (a camera and no microphone) says so with partial: true and null for the rest: those are taken
    // as what has been usual lately, so they neither disturb her nor teach her anything
    if (body.partial === true && (f[k] === null || f[k] === undefined)) { features[k] = null; continue; }
    const v = Number(f[k]);
    if (f[k] === null || f[k] === undefined || !Number.isFinite(v)) return { ok: false, error: `feature ${k} missing or not a number` };
    features[k] = Math.min(1, Math.max(0, v));
  }
  if (FEATURES.every((k) => features[k] === null)) return { ok: false, error: 'no feature at all' };
  const num = (v, lo, hi) => (Number.isFinite(Number(v)) && v !== null && v !== '' && Number(v) >= lo && Number(v) <= hi ? Number(v) : null);
  return {
    ok: true,
    sense: {
      features, hue_dominant: num(f.hue_dominant, 0, 360) ?? 0, device: String(body.device || 'esp').replace(/[^\w.-]/g, '').slice(0, 32) || 'esp',
      lat: num(body.lat, -90, 90), lon: num(body.lon, -180, 180), battery: num(body.battery, 0, 100), rssi: num(body.rssi, -150, 0),
    },
  };
}

export class Session {
  // io: { pois(pos) -> [poi], knowledge(pos) -> { places: [...] } }
  // radius: how far from the start she may wander (m), 0 = no limit. knowledgeMinMs: the least time between two requests to Wikipedia.
  // sense: how far she can tell where there is still something to learn (m; 0 = she cannot, and looks by the heat map alone; needs io.foodIndex).
  // urgency: how much hunger makes her walk faster (0 = not at all; 1 = twice as fast when starving).
  constructor({ seed = 7, pace = 1.4, io, hour0 = 17.5, now = () => Date.now(), utc = () => Date.now(), radius = 6000, knowledgeMinMs = 2500, waitForFacts = false, sense = 0, urgency = 0, rescue = false, rescueAfter = 90, rescueCooldown = 360, rescueMax = 30, moveHome = false, start = START } = {}) {
    this.io = io; this.pace = pace; this.senseM = sense; this.urgency = urgency; this.food = undefined; this.map = null;
    // rescue: a parent may put her down where there is food once she has starved for rescueAfter windows with nothing to eat (at most once in rescueCooldown windows, rescueMax times)
    // moveHome: a rescue is a move house: where she is put down becomes her home ground (the tether goes with her), and it is somewhere she has not eaten, beyond her old ground
    this.moveHome = moveHome; this.asleep = false; this.sleeps = 0; this.woken = 0; this.wokenAt = -1e9; this.jolt = false; this.disturb = 0; this.wasRaining = false;
    this.rescueOn = rescue; this.rescueAfter = rescueAfter; this.rescueCooldown = rescueCooldown; this.rescueMax = rescueMax; this.starving = 0; this.lastRescueAt = -1e9; this.rescues = []; this.now = now; this.utc = utc; this.seed = seed; this.hour0 = hour0;
    this.start = { lat: start.lat, lon: start.lon };   // where she begins (START unless she is set down elsewhere to begin with)
    this.rnd = rng(seed); this.walker = new Walker(this.start, rng(seed + 1), pace, { radius }); this.baselines = new Baselines(); this.mind = new Mind({ seed });
    this.rows = []; this.events = []; this.t = 0; this.n = 0; this.pois = []; this.poisAt = null;
    this.radius = radius; this.waitForFacts = waitForFacts; this.knowledgeMinMs = knowledgeMinMs; this.kLastAt = 0; this.kBackoffUntil = 0; this.kfails = new Map(); this.kgaveUp = new Map();
    this.kfetching = new Set(); this.kcells = new Set(); this.articles = new Map(); this.told = []; this.labels = new Map();
    this.trail = [{ lon: this.start.lon, lat: this.start.lat }]; this.winner = null; this.placeName = ''; this.clock = ''; this.simClock = ''; this.env = '';
    this.last = { P: 0, A: 0, D: 0, hunger: 0, surprise: 0, nodes: 0, known: 0, energy: 0.6, mood: { P: 0, A: 0, D: 0 } };
    this.settings = { light: 'auto', raining: false, source: 'sim' };
    this.esp = { queue: [], count: 0, lastAt: 0, device: '', last: null, battery: null, rssi: null };
    this.pending = null; this.lastDream = null; this.busy = false;
    this.cells = new Set(); this.lastFactN = 0; this.scoutedAt = -1000; this.healthFixes = 0; this.healthLog = []; this.lastScout = null;
    this.lastEcstasy = -1000; this.reports = []; this.paramLog = []; this.series = []; this.stride = 5; this.marks = [];
    this.moves = []; this.pendingMove = null; this.dreamLog = []; this.askedDreams = []; this.lastAskedDream = -1e9; this.pendingDream = null;
  }

  // ---- sensor windows from outside
  pushSense(body) {
    const v = validateSense(body); if (!v.ok) return v;
    const s = v.sense; this.esp.queue.push(s); if (this.esp.queue.length > 30) this.esp.queue.shift();
    this.esp.count++; this.esp.lastAt = this.now(); this.esp.device = s.device; this.esp.last = s.features; this.esp.battery = s.battery; this.esp.rssi = s.rssi;
    return { ok: true, queued: this.esp.queue.length };
  }
  espStatus() { return { count: this.esp.count, ageMs: this.esp.lastAt ? this.now() - this.esp.lastAt : null, device: this.esp.device, battery: this.esp.battery, rssi: this.esp.rssi, features: this.esp.last, source: this.settings.source }; }
  hasFresh() { return this.esp.queue.length > 0 && this.now() - this.esp.lastAt < FRESH_MS; }

  // Two clocks. The sped-up one (her own time, ten seconds a window) is only a display of how fast the page runs: it is simHours()/simClock.
  // Everything she senses and every record she keeps uses the real moment: hours() is the hour of the day by the sun where she stands, from the real UTC time.
  simHours() { return (this.hour0 + this.t / 3600) % 24; }
  hours(ms = this.utc()) { return solarHour(ms, this.walker.pos.lon); }
  lightNow() { const sel = this.settings.light; return sel === 'auto' ? lightPhaseAt(this.hours()) : sel; }

  async loadPois(pos) {
    if (this.poisAt && distanceM(pos.lat, pos.lon, this.poisAt.lat, this.poisAt.lon) < 200) return;
    this.poisAt = { ...pos };
    try { this.pois = await this.io.pois(pos); } catch (e) { this.note = 'places unavailable: ' + e.message; }
  }

  // Real Wikipedia facts, a cell (about 280 m) at a time, never more than two at once and never faster than one request
  // every knowledgeMinMs. A failed cell is not forgotten: after "too many requests" (429) or a timeout it waits, with a
  // backoff, and is asked again; only after three failures is it given up.
  cellKey(pos) { return Math.round(pos.lat * 400) + ',' + Math.round(pos.lon * 400); }

  // A cell given up after three failures is asked again after GIVE_UP_RETRY_MS: an hour without a network must not leave the ground she walked then without facts for good.
  async ensureKnowledge(pos) {
    const key = this.cellKey(pos), now = this.now();
    const gave = this.kgaveUp.get(key);
    if (gave !== undefined && now - gave > GIVE_UP_RETRY_MS) { this.kgaveUp.delete(key); this.kfails.delete(key); this.kcells.delete(key); }
    if (this.kcells.has(key) || this.kfetching.has(key) || this.kfetching.size >= 2) return;
    if (now < this.kBackoffUntil || now - this.kLastAt < this.knowledgeMinMs) return;
    this.kfetching.add(key); this.kLastAt = now;
    try {
      const j = await this.io.knowledge(pos);
      for (const p of (j && j.places) || []) if (p.facts.length && !this.articles.has(p.name)) { this.articles.set(p.name, { name: p.name, lat: p.lat, lon: p.lon, facts: p.facts, idx: 0 }); if (this.map) this.map.confirm(p.name, p, p.facts.length); }   // read: now it is known how many facts it has
      this.kcells.add(key); this.note = '';
    } catch (e) {
      const fails = (this.kfails.get(key) || 0) + 1; this.kfails.set(key, fails);
      if (fails >= 3) { this.kcells.add(key); this.kgaveUp.set(key, this.now()); if (this.kgaveUp.size > 2000) this.kgaveUp.delete(this.kgaveUp.keys().next().value); }
      this.kBackoffUntil = this.now() + (e.retryAfter ? Math.min(600000, e.retryAfter * 1000) : Math.min(300000, 15000 * 2 ** fails));
      this.note = `facts: ${e.message}; asking again in ${Math.round((this.kBackoffUntil - this.now()) / 1000)} s`;
    } finally { this.kfetching.delete(key); }
  }

  // ---- hunger sends her looking. Near home the heat map (places worth talking about) picks the next spot; when she is hungry and
  // nothing new has been told to her for a while, she looks further out, ring by ring, and heads for the best hot spot she
  // has not been to. Nobody tells her to: it is her own low energy.
  cellOf(pos) { return Math.round(pos.lat * 250) + ',' + Math.round(pos.lon * 160); }

  needsScout() {
    const w = this.walker;
    if (w.target && w.target.far) return false;
    const patience = this.food ? 15 : 40, cooldown = this.food ? 15 : 60;   // with a sense of where food is, there is little point waiting
    if (this.n - this.scoutedAt < cooldown || this.n - this.lastFactN < patience) return false;
    return this.mind.state.hunger > 0.4;
  }

  // The food map is built once, from the list of articles the io knows about (when it has one), less what she has been told already. Where that list does not reach (a place she has been put down in, or has
  // walked to), the io may be asked what lies round her (io.foodAround: articles with coordinates, in the languages of the place): they join the map, each expected to have EST_FACTS facts, until she reads it.
  async initFood() {
    if (this.food !== undefined) { await this.senseAround(); return; }
    this.food = null;
    if (!this.senseM && !this.rescueOn) return;
    let rows = [];
    if (typeof this.io.foodIndex === 'function') { try { rows = await this.io.foodIndex(); } catch (e) { this.note = 'food map unavailable: ' + e.message; } }
    if (rows.length || typeof this.io.foodAround === 'function') {
      const f = new FoodMap(rows, new Map([...this.articles].map(([k, a]) => [k, a.idx || 0])));
      this.map = f; this.food = this.senseM ? f : null;   // the map is the world's; what she can tell of it is `food`
    }
    await this.senseAround();
  }
  async senseAround() {
    if (!this.map || typeof this.io.foodAround !== 'function' || this.busyAround) return;
    const pos = this.walker.pos, r = Math.max(1500, this.senseM || 3000);
    if (this.aroundAt && distanceM(pos.lat, pos.lon, this.aroundAt.lat, this.aroundAt.lon) < r * 0.4) return;   // looked here lately
    this.aroundAt = { ...pos };
    if (this.map.knows(pos, r * 0.3)) return;                                                                  // the map knows this ground: an article within 900 m
    this.busyAround = true;
    try {
      const rows = await this.io.foodAround(pos, r);
      this.map.addItems(rows, new Map([...this.articles].map(([k, a]) => [k, a.idx || 0])));
      for (const a of this.articles.values()) this.map.confirm(a.name, a, a.facts.length, a.idx);   // what she has already read is not a guess
    } catch (e) { this.note = 'could not ask what lies round her: ' + e.message; this.aroundAt = null; }
    finally { this.busyAround = false; }
  }
  // the facts she has been told within r metres of a point (from articles she has read): what a count of the articles there must be reduced by
  eatenNear(pos, r = 500) { let n = 0; for (const a of this.articles.values()) if (a.idx > 0 && distanceM(pos.lat, pos.lon, a.lat, a.lon) <= r) n += a.idx; return n; }

  // ---- the parent. Starving with nothing to eat for a while, she may be put down where there is food.
  needsRescue() { return this.rescueOn && Boolean(this.map) && this.starving >= this.rescueAfter && this.n - this.lastRescueAt >= this.rescueCooldown && this.moved() < this.rescueMax; }
  moved() { return this.rescues.filter((r) => r.moved).length; }

  // numbers for the parent: how she has been
  rescueInfo() {
    const rs = this.rows.slice(-360), hour = rs.length ? rs[rs.length - 1].known - rs[0].known : 0;
    const last = this.rescues.filter((r) => r.moved).at(-1);
    return { at_window: this.n, simulated_hours: Math.round(this.t / 360) / 10, windows_starving: this.starving, energy_now: Math.round(this.mind.energy * 1000) / 1000, facts_learned_in_the_last_hour: hour, times_moved_before: this.moved(), windows_since_last_move: last ? this.n - last.n : null };
  }

  // a few places with food left, the richest first, none within 1.5 km of another: { id, name, lat, lon, left, km, walked }. The names are for the log; the parent is never shown them.
  // near (km): when given, a place is scored by its food over (1 + its distance / near), so rich ground close by beats richer ground across the world
  rescueCandidates(k = 4, { near = 0 } = {}) {
    if (!this.map) return [];
    const here = this.walker.pos, scored = [];
    const home = this.walker.home, beyond = this.moveHome && this.radius ? this.radius : 0;
    for (const a of this.map.items) if (a.rem > 0 && (!beyond || distanceM(a.lat, a.lon, home.lat, home.lon) > beyond)) { const left = this.map.left(a, 500); if (left >= 3) scored.push({ a, left }); }
    if (near > 0) for (const c of scored) c.score = c.left / (1 + distanceM(here.lat, here.lon, c.a.lat, c.a.lon) / 1000 / near);
    scored.sort((x, y) => (near > 0 ? y.score - x.score : y.left - x.left));
    const out = [];
    for (const { a, left } of scored) {
      if (out.length >= k) break;
      if (out.some((c) => distanceM(c.lat, c.lon, a.lat, a.lon) < 1500)) continue;
      const ci = Math.round(a.lat * 250), cj = Math.round(a.lon * 160); let walked = 0;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) if (this.cells.has(`${ci + di},${cj + dj}`)) walked++;
      out.push({ id: out.length + 1, name: a.name, lat: a.lat, lon: a.lon, left, km: Math.round(distanceM(here.lat, here.lon, a.lat, a.lon) / 100) / 10, walked: Math.round((walked / 9) * 100) / 100 });
    }
    return out;
  }

  // the parent puts her down (cand) or leaves her (cand null); either way it is recorded, and she is not asked about again for a while
  rescue(cand, { by = 'rule', reason = '' } = {}) {
    const rec = { n: this.n, t: this.t, by, reason, moved: Boolean(cand), starving: this.starving };
    if (cand) {
      const from = { ...this.walker.pos };
      this.walker.pos = { lat: cand.lat, lon: cand.lon }; this.walker.target = null;
      if (this.moveHome) { this.walker.home = { lat: cand.lat, lon: cand.lon }; rec.home = true; }
      if (this.asleep) this.jolt = true;   // picked up asleep
      this.trail.push({ lon: cand.lon, lat: cand.lat });
      Object.assign(rec, { km: Math.round(distanceM(from.lat, from.lon, cand.lat, cand.lon) / 100) / 10, left: cand.left, place: cand.name });
      this.starving = 0; this.scoutedAt = this.n; this.lastRescueAt = this.n;
      this.mark(this.n + 1, 'rescue');
    } else {
      this.lastRescueAt = this.n - this.rescueCooldown + 60;   // asked again in 60 windows
    }
    this.rescues.push(rec); if (this.rescues.length > 400) this.rescues.shift();
    return rec;
  }

  // ---- Jasmine puts her down somewhere (or anyone who is allowed to: a person, an agent). The world is moved, not her: nothing of her body or mind is touched, and what she
  // finds there she finds by walking. Between two windows it is done at once; in the middle of one it waits for the window to end. Every move is recorded and marked on the curve.
  // dest: { lat, lon, name }; opts: { by, reason }. Returns the record, or { ok: false, error }.
  moveTo(dest, opts = {}) {
    const num = (v) => (v === null || v === undefined || v === '' || typeof v === 'boolean' || Array.isArray(v) ? NaN : Number(v));   // null is not 0
    const lat = num(dest && dest.lat), lon = num(dest && dest.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return { ok: false, error: 'not a place on the map' };
    const d = { lat, lon, name: String((dest && dest.name) || '').slice(0, 100) };
    if (this.busy) { this.pendingMove = { dest: d, opts }; return { ok: true, queued: true, place: d.name }; }
    return this.place(d, opts);
  }
  place(d, { by = 'jasmine', reason = '' } = {}) {
    const from = { ...this.walker.pos };
    this.walker.pos = { lat: d.lat, lon: d.lon }; this.walker.target = null; this.walker.home = { lat: d.lat, lon: d.lon };   // her home ground is where she is put down
    this.trail.push({ lon: d.lon, lat: d.lat }); this.scoutedAt = this.n;
    if (this.asleep) this.jolt = true;   // moved while she sleeps: it wakes her if she can be woken
    const rec = { ok: true, n: this.n, t: this.t, by, reason: String(reason).slice(0, 200), place: d.name, lat: d.lat, lon: d.lon, km: Math.round(distanceM(from.lat, from.lon, d.lat, d.lon) / 100) / 10 };
    this.moves.push(rec); if (this.moves.length > 200) this.moves.shift();
    this.mark(this.n + 1, 'jasmine');
    return rec;
  }

  // ---- a dream the audience asked for, through Jasmine. A dream is her own recall and replay (it changes her memory a little and costs energy), so it is never Jasmine's idea:
  // the person asked in words (because: those words, checked by api/_agent.js and web/agent.js), and at most one in DREAM_ASK_GAP windows. Recorded, and marked on the curve (☾).
  dreamReadyIn() { return Math.max(0, DREAM_ASK_GAP - (this.n - this.lastAskedDream)); }
  askDream({ by = 'audience, via Jasmine', because = '' } = {}) {
    const wait = this.dreamReadyIn();
    if (wait > 0) return { ok: false, error: `too soon: she can be asked to dream again in ${wait} windows` };
    if (this.busy) { this.pendingDream = { by, because }; this.lastAskedDream = this.n; return { ok: true, queued: true }; }
    return this.dreamAsked({ by, because });
  }
  dreamAsked({ by, because }) {
    const d = this.dream();
    if (!d.items.length) return { ok: false, error: d.tired ? 'she is too tired to dream' : 'she has nothing to dream of yet' };   // nothing was done: the gap is not spent
    this.lastAskedDream = this.n; this.mark(this.n, 'dream_asked');
    const rec = { n: this.n, t: this.t, by: String(by).slice(0, 60), because: String(because).slice(0, 200), caption: d.caption };
    this.askedDreams.push(rec); if (this.askedDreams.length > 200) this.askedDreams.shift();
    return { ok: true, ...rec };
  }

  async scout() {
    this.scoutedAt = this.n;
    const from = { ...this.walker.pos }, home = this.walker.home, w = this.walker;
    if (this.food) {
      // she can tell where there is food left within her sense, and goes to the richest place she can reach
      const t = this.food.best(from, { within: this.senseM, ok: this.radius ? (a) => distanceM(a.lat, a.lon, home.lat, home.lon) <= this.radius : null });
      if (t) {
        w.target = { lat: t.lat, lon: t.lon, name: t.name, keys: [], far: true, food: true };
        this.lastScout = { n: this.n, found: true, food: true, km: Math.round(t.d / 100) / 10, left: t.left };
        this.mark(this.n + 1, 'scout');
        return true;
      }
    }
    let best = null;
    for (const ring of [1500, 3000, 6000, 12000]) {
      const dirs = ring >= 6000 ? 16 : 8;
      for (let i = 0; i < dirs; i++) {
        const pt = destination(from, (i * 360) / dirs + (this.rnd() - 0.5) * 20, ring);
        if (this.radius && distanceM(pt.lat, pt.lon, home.lat, home.lon) > this.radius) continue;
        let pois; try { pois = await this.io.pois(pt, 1100); } catch { continue; }
        const cands = pickCandidates(pt, pois, { visited: w.visited, radius: 1100, k: 3, minScore: 2 });
        if (!cands.length) continue;
        const heat = cands.reduce((s, c) => s + c.score, 0), seen = this.cells.has(this.cellOf(cands[0])) ? 0.25 : 1;
        const value = (heat * seen) / (1 + ring / 3000);
        if (!best || value > best.value) best = { value, ring, c: cands[0] };
      }
      if (best && best.value >= 4) break;   // hot enough close by: no need to look further
    }
    if (!best) { this.lastScout = { n: this.n, found: false }; return false; }
    w.target = { lat: best.c.lat, lon: best.c.lon, name: best.c.name, keys: best.c.keys, far: true };
    this.lastScout = { n: this.n, found: true, km: Math.round(distanceM(from.lat, from.lon, best.c.lat, best.c.lon) / 100) / 10 };
    this.mark(this.n + 1, 'scout');
    return true;
  }

  // the nearest article within reach; fresh: only one that still has a fact she has not been told
  nearestArticle(pos, within = 150, fresh = false) {
    let best = null, bd = within;
    for (const a of this.articles.values()) { if (fresh && a.idx >= a.facts.length) continue; const d = distanceM(pos.lat, pos.lon, a.lat, a.lon); if (d < bd) { bd = d; best = a; } }
    return best;
  }

  tally(nodeId, label) {
    if (!nodeId || !label) return;
    const m = this.labels.get(nodeId) || this.labels.set(nodeId, new Map()).get(nodeId);
    m.set(label, (m.get(label) || 0) + 1);
  }
  labelOf(nodeId) {
    const m = this.labels.get(nodeId); if (!m) return 'something I have not named';
    let best = '', bc = 0; for (const [k, c] of m) if (c > bc) { bc = c; best = k; } return best;
  }

  // One window. Returns the memory row, or null when it is waiting for a real sensor window.
  async step() {
    if (this.busy) return null;
    const src = this.settings.source;
    if (src === 'esp' && !this.esp.queue.length) return null;
    this.busy = true;
    try {
      const dt = 10;
      let sense = null;
      if ((src === 'esp' || src === 'mixed') && this.hasFresh()) sense = this.esp.queue.shift();
      if (sense && sense.lat != null && sense.lon != null) this.walker.pos = { lat: sense.lat, lon: sense.lon };
      // the places round her: the background mind waits for them as it waits for facts, so which window first sees a place does not depend on how fast the tiles came (a run is the same from its seed); the page goes on and they arrive when they arrive
      if (!this.pois.length || this.waitForFacts) await this.loadPois(this.walker.pos); else this.loadPois(this.walker.pos);
      // waitForFacts: she walks only as fast as the world can tell her about it (the background mind sets this)
      if (this.waitForFacts) { await this.ensureKnowledge(this.walker.pos); if (!this.kcells.has(this.cellKey(this.walker.pos))) return null; } else this.ensureKnowledge(this.walker.pos);
      await this.initFood();
      // full, she falls asleep and dreams; dreamt down to dreamLow, she wakes (dreamBouts)
      const mp = this.mind.p;
      if (!mp.dreamBouts) this.asleep = false;
      else if (!this.asleep && this.mind.energy >= mp.dreamHigh && (!mp.wakeable || this.n - this.wokenAt >= mp.wakeRest)) { this.asleep = true; this.sleeps++; this.mind.dreamReset(); this.mark(this.n + 1, 'sleep'); }
      else if (this.asleep && this.mind.energy <= mp.dreamLow) { this.asleep = false; this.mark(this.n + 1, 'wake'); }
      let asleep = this.asleep, woken = false;
      if (!sense && !asleep && this.needsScout()) await this.scout();
      // what she expects before she moves: food within reach of where she stands (a fact a window, from an article within 150 m)
      const foodHere = this.food ? this.food.left(this.walker.pos, 150, { exact: true }) : 0;   // what she expects is what she can know there: not the articles that are only guessed to have a few facts
      // hunger makes her hurry
      this.walker.speed = this.pace * Math.min(2.5, 1 + this.urgency * ((this.mind.state.hunger || 0) + 0.5 * (this.mind.aff.frus || 0)));   // frustration energizes (Amsel) on top of hunger
      const pos = (sense && sense.lat != null) || asleep ? { ...this.walker.pos } : this.walker.step(dt, this.pois).pos;   // asleep, she does not walk
      this.t += dt; this.n++;
      this.cells.add(this.cellOf(pos));
      const utcMs = this.utc(), hour = this.hours(utcMs), light = this.lightNow(), raining = this.settings.raining;
      const ctx = placeContext(pos, this.pois, this.walker.visited);
      const feat = sense ? { ...Object.fromEntries(FEATURES.map((k) => [k, sense.features[k] === null ? ((this.baselines.s[k] || {}).meanShort ?? 0.5) : sense.features[k]])), hue_dominant: sense.hue_dominant } : synthFeatures(ctx, { light, lum: this.settings.light === 'auto' ? lightLevel(hour) : undefined, raining, speed: this.walker.speed }, this.rnd);
      const z = this.baselines.z(feat); this.baselines.update(feat);
      // asleep, her world may wake her: the light or the sound jumping, or being moved; the fuller she is, the deeper she sleeps (wakeable)
      if (asleep && mp.wakeable) {
        const depth = Math.min(1, Math.max(0, (this.mind.energy - mp.dreamLow) / Math.max(1e-6, mp.dreamHigh - mp.dreamLow)));
        const rainOnset = raining && !this.wasRaining ? mp.rainJolt : 0;   // rain beginning on the roof: a sound that wakes a light sleeper
        this.disturb = Math.max(0, z.luminance_mean || 0, z.loudness_rel || 0, rainOnset, this.jolt ? 3 : 0);
        if (this.disturb > mp.wakeAt + mp.wakeDepth * depth) { woken = true; asleep = false; this.asleep = false; this.woken++; this.wokenAt = this.n; this.mark(this.n, 'woken'); }
      } else this.disturb = 0;
      this.jolt = false; this.wasRaining = raining;
      // what she is told: the next fact of the article she is standing at, one a window
      const art = asleep ? null : this.nearestArticle(pos, 150, true) || this.nearestArticle(pos);   // asleep, she is told nothing   // a place she has eaten dry does not hide a fresh one beside it
      let place = { clear: true }, label = ctx.name || 'street';
      if (asleep) place = {};   // nor does she lose where she is
      else if (art) { label = art.name; const fact = art.idx < art.facts.length ? art.facts[art.idx++] : null; place = { name: art.name, facts: fact ? [fact] : [] }; if (fact && this.map) this.map.eat(art.name, art); }
      const out = this.mind.perceive(FEATURES.map((k) => feat[k]), place, this.t, { ...(this.food || asleep ? { expect: !asleep && foodHere > 0 ? 1 : 0 } : {}), ambient: z.luminance_mean, dreaming: asleep, startled: woken });   // with no map of food she expects what she was just given
      if (out.inserted) { const nd = this.mind.gng.node(out.inserted); if (nd) nd.tone = out.P >= 0 ? 'g' : 'r'; this.events.push({ id: this.n, type: 'concept' }); }
      for (const nd of this.mind.gng.nodes) if (!nd.tone) nd.tone = 'g';
      if (out.fresh.length) this.lastFactN = this.n;
      this.starving = out.fresh.length || this.mind.energy >= 0.05 ? 0 : this.starving + 1;
      if (out.ecstasy >= 0.3 && this.n - this.lastEcstasy >= 60) { this.lastEcstasy = this.n; this.mark(this.n, 'ecstasy'); }   // food she did not expect, while starving: marked ✦ on the curve (at most once in 60 windows)
      const hc = checkMind(this.mind, { deep: this.n % 50 === 0 });
      if (hc.fixed) { this.healthFixes += hc.fixed; this.mark(this.n, 'health'); this.healthLog.push({ n: this.n, issues: hc.issues }); if (this.healthLog.length > 50) this.healthLog.shift(); }
      this.tally(out.winner, label); if (out.inserted) this.tally(out.inserted, label);
      for (const id of [...this.labels.keys()]) if (!this.mind.gng.node(id)) this.labels.delete(id);
      this.winner = out.winner;
      for (const f of out.fresh) { this.told.unshift({ t: this.t, utc: utcMs, place: place.name, fact: f.text }); this.events.push({ id: this.n, type: 'told' }); }
      if (this.told.length > 24) this.told.length = 24;
      if (out.forgot) this.events.push({ id: this.n, type: 'forgot' });
      this.last = out; this.placeName = label;
      const st = this.mind.stats();
      const row = {
        id: this.n, t: this.t, utc: utcMs, lat: round(pos.lat), lon: round(pos.lon), place: label, light, weather: raining ? 'rain' : 'clear',
        provenance: sense ? 'sensed (' + sense.device + '), real wikipedia facts' : 'simulated senses, real wikipedia facts',
        ...Object.fromEntries(FEATURES.map((k) => [k, round(feat[k])])),
        ...Object.fromEntries(FEATURES.map((k) => ['z_' + k, round(z[k], 2)])),
        pred_err: round(out.predErr ?? 0), quant: round(out.quant), surprise: round(out.surprise), progress: round(out.progress), nodes: out.nodes, gain: round(out.gain), known: out.known,
        depth: round(this.mind.knowledge.depth(place.name || '')), energy: out.energy, strength: st.meanS, recalls: st.recalls, forgot: out.forgot, rumination: st.rumination,
        P: out.P, A: out.A, D: out.D, hunger: out.hunger, mood_P: out.mood.P, mood_A: out.mood.A, mood_D: out.mood.D, told: out.fresh[0] ? out.fresh[0].text : '',
        dist_home_m: Math.round(distanceM(pos.lat, pos.lon, this.start.lat, this.start.lon)), cells: this.cells.size, rescues: this.moved(), frus: out.frus, P_raw: out.P_raw, reward: out.reward, P_old: out.P_old, A_old: out.A_old, D_old: out.D_old, mood_P_old: out.mood_old.P, expect_told: out.expect, rpe: out.rpe, buff: out.buff, food_here: foodHere, food_near: this.food ? this.food.left(pos, 1500) : 0, expect: foodHere > 0 ? 1 : 0, asleep: asleep ? 1 : 0, woken: woken ? 1 : 0, disturb: round(this.disturb, 2), dreamt_share: round(this.dreamtShare()), mode: this.walker.target && this.walker.target.far ? 'travelling' : 'local', health_fixes: this.healthFixes,
        ...Object.fromEntries(Object.keys(DIALS).map((k) => ['p_' + k, this.mind.p[k]])),
      };
      this.rows.push(row); if (this.rows.length > 20000) this.rows.splice(0, 2000);
      // what happened is kept as long as the rows it belongs to: left to grow, a run of a few days (in the page or in the daemon) held hundreds of thousands and filtered them all on every window
      if (this.n % 500 === 0 && this.events.length > EVENTS_MAX) this.events = this.events.filter((e) => e.id > this.n - 20000).slice(-EVENTS_MAX);
      this.sample(row);
      this.trail.push({ lon: pos.lon, lat: pos.lat }); if (this.trail.length > 400) this.trail.splice(0, this.trail.length - 400);   // a move or a rescue adds a point too: one shift a window let every move add one for good
      const h = this.simHours();
      this.clock = utcClock(utcMs, true);   // the real moment of this window, in UTC
      this.simClock = String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor((h % 1) * 60)).padStart(2, '0');   // the sped-up display clock
      this.env = `${light}${raining ? ', rain' : ''}${sense ? ' · real sensor' : ''} · ${ctx.food} food ${ctx.shops} shops ${ctx.landmarks} landmarks`;
      // she recalls a little as she goes, and every twenty windows she dreams
      // (hungry, it goes faster: a window in five becomes one in two at the worst)
      const rush = 1 + 1.5 * (this.mind.p.entropyRecall ? this.mind.hungerNow() : 0);
      if (this.n % Math.max(2, Math.round(5 / rush)) === 0) this.mind.recall(this.mind.recent[this.mind.recent.length - 1], { k: 1, random: this.rnd });
      if (mp.dreamBouts) { if (asleep && this.n % Math.max(1, mp.dreamEvery) === 0) this.dream(); }   // she dreams only asleep, and only when full
      else if (this.n % Math.max(8, Math.round(20 / rush)) === 0) this.dream();
      return row;
    } finally {
      this.busy = false;
      if (this.pendingMove) { const p = this.pendingMove; this.pendingMove = null; this.place(p.dest, p.opts); }
      if (this.pendingDream) { const p = this.pendingDream; this.pendingDream = null; this.lastAskedDream = -1e9; this.dreamAsked(p); }
    }
  }

  // the share of her concepts that were born in a dream rather than of anything she was told
  dreamtShare() { const ns = this.mind.gng.nodes; return ns.length ? ns.filter((n) => n.dreamt).length / ns.length : 0; }

  // what the curve marks (kept for the whole run, and saved)
  mark(id, type) { const e = { id, type }; this.events.push(e); this.marks.push(e); if (this.marks.length > 1000) this.marks.shift(); }

  // the long curve: one point every `stride` windows; when there are too many the stride doubles and every other point goes
  sample(r) {
    if (this.n % this.stride) return;
    this.series.push([r.id, r.energy, r.strength, r.nodes, r.known, r.hunger, r.rumination, Math.round(r.dist_home_m / 10) / 100, r.mood_P, r.mood_P_old]);
    if (this.series.length > 4000) { this.series = this.series.filter((_, i) => i % 2 === 0); this.stride *= 2; }
  }

  // for the supervisor: the latest stretch and the one before it, as numbers
  evaluationInput(every) {
    const rs = this.rows, a = Math.max(0, rs.length - every), b = Math.max(0, a - every);
    return { n: this.n, minutes: Math.round(this.t / 60), latest: summarize(rs, a, rs.length), previous: summarize(rs, b, a), params: dialsNow(this.mind.p) };
  }
  recordReport(rep) { this.reports.push(rep); if (this.reports.length > 40) this.reports.shift(); for (const c of rep.applied || []) this.paramLog.push({ n: rep.n, ...c }); if (rep.applied && rep.applied.length) this.mark(this.n, 'tuned'); }

  dream() {
    const items = this.mind.dream(3, this.rnd, { avoid: (a, b) => this.labels.has(a) && this.labelOf(a) === this.labelOf(b) });   // two names for one place make no dream
    if (!items.length) { this.lastDream = { n: this.n, tired: !!items.tired, items: [], caption: items.tired ? 'DREAM  too tired to dream' : '' }; return this.lastDream; }
    this.events.push({ id: this.n, type: 'dream' });
    const [a, b] = items[0].from;
    this.dreamLog.push({ n: this.n, text: `she recalls “${this.labelOf(items[0].recalled)}” and imagines something between “${this.labelOf(a)}” and “${this.labelOf(b)}”` }); if (this.dreamLog.length > 8) this.dreamLog.shift();
    this.lastDream = {
      n: this.n, tired: false, caption: `DREAM  she recalls “${this.labelOf(items[0].recalled)}” and imagines something between “${this.labelOf(a)}” and “${this.labelOf(b)}”  (inferred: never seen)`,
      items: items.map((it) => ({ pos: it.pos, vec: Array.from(it.vec, (v) => round(v, 3)), from: it.from, recalled: it.recalled })),
    };
    return this.lastDream;
  }

  // what a viewer needs: the graph as it is now, the rows it has not seen, what she was told, and the sensor status
  snapshot(sinceId = 0, { rowsLimit = 600 } = {}) {
    const g = this.mind.gng;
    const rows = sinceId ? this.rows.filter((r) => r.id > sinceId) : this.rows.slice(-rowsLimit);
    return {
      n: this.n, t: this.t, clock: this.clock, simClock: this.simClock, env: this.env, placeName: this.placeName, last: this.last, stats: this.mind.stats(), winner: this.winner, seed: this.seed, settings: this.settings,
      pos: this.trail[this.trail.length - 1], trail: this.trail.slice(-120),
      graph: {
        maxAge: g.o.maxAge,
        nodes: g.nodes.map((nd) => ({ id: nd.id, x: round(nd.pos.x, 2), y: round(nd.pos.y, 2), tone: nd.tone || 'g', hits: nd.hits, S: round(nd.S), heat: round(nd.heat, 2), tag: round(nd.tag), born: nd.born, recalls: nd.recalls, label: this.labelOf(nd.id), w: Array.from(nd.w, (v) => round(v, 3)) })),
        edges: [...g.edges.values()].map((e) => [e.a, e.b, e.age]),
      },
      rows, events: this.events.filter((e) => e.id > (sinceId || this.n - rowsLimit)), told: this.told.slice(0, 8), dream: this.lastDream, esp: this.espStatus(), note: this.note || '',
      reports: this.reports.slice(-6), rescues: this.rescues.slice(-6), moves: this.moves.slice(-6), dreams: this.dreamLog.slice(-4), askedDreams: this.askedDreams.slice(-6), dreamReadyIn: this.dreamReadyIn(), params: dialsNow(this.mind.p), healthFixes: this.healthFixes, asleep: this.asleep, sleeps: this.sleeps, woken: this.woken, scout: this.lastScout, travelling: Boolean(this.walker.target && this.walker.target.far),
    };
  }

  // ---- save and load (the rows are kept elsewhere, by the daemon)
  toJSON() {
    return {
      v: 1, seed: this.seed, start: this.start, radius: this.radius, hour0: this.hour0, t: this.t, n: this.n, settings: this.settings, trail: this.trail, last: this.last, winner: this.winner, placeName: this.placeName,
      walker: { pos: this.walker.pos, speed: this.pace, heading: this.walker.heading, visited: [...this.walker.visited], target: this.walker.target },
      baselines: { s: this.baselines.s, n: this.baselines.n }, mind: this.mind.toJSON(),
      told: this.told, labels: [...this.labels].map(([id, m]) => [id, [...m]]), articles: [...this.articles.values()], kcells: [...this.kcells], events: this.events.slice(-2000),
      extra: { params: dialsNow(this.mind.p), reports: this.reports, paramLog: this.paramLog, healthFixes: this.healthFixes, series: this.series, stride: this.stride, moves: this.moves, dreamLog: this.dreamLog, marks: this.marks, cells: [...this.cells], lastFactN: this.lastFactN, scoutedAt: this.scoutedAt, rescues: this.rescues, lastRescueAt: this.lastRescueAt, starving: this.starving, askedDreams: this.askedDreams, lastAskedDream: this.lastAskedDream, asleep: this.asleep, sleeps: this.sleeps, woken: this.woken, wokenAt: this.wokenAt, home: this.walker.home },
    };
  }

  static fromJSON(j, io, extra = {}) {
    const s = new Session({ seed: j.seed, pace: j.walker.speed, io, hour0: j.hour0, radius: j.radius ?? 6000, ...(j.start ? { start: j.start } : {}), ...extra });
    s.t = j.t; s.n = j.n; s.settings = { ...s.settings, ...j.settings }; s.trail = j.trail; s.last = j.last; s.winner = j.winner; s.placeName = j.placeName;
    s.walker.pos = j.walker.pos; s.walker.heading = j.walker.heading; s.walker.visited = new Set(j.walker.visited); s.walker.target = j.walker.target;
    s.baselines.s = j.baselines.s; s.baselines.n = j.baselines.n; s.mind = Mind.fromJSON(j.mind);
    s.told = j.told; s.labels = new Map(j.labels.map(([id, m]) => [id, new Map(m)])); s.articles = new Map(j.articles.map((a) => [a.name, a])); s.kcells = new Set(j.kcells); s.events = j.events || [];
    s.rnd = rng(j.seed + j.n);
    const x = j.extra || {};
    if (x.params) Object.assign(s.mind.p, x.params);
    s.reports = x.reports || []; s.paramLog = x.paramLog || []; s.healthFixes = x.healthFixes || 0; s.series = x.series || []; s.stride = x.stride || 5; s.marks = x.marks || []; s.moves = x.moves || []; s.dreamLog = x.dreamLog || [];
    s.cells = new Set(x.cells || []); s.lastFactN = x.lastFactN ?? j.n; s.scoutedAt = x.scoutedAt ?? -1000; s.rescues = x.rescues || []; s.lastRescueAt = x.lastRescueAt ?? -1e9; s.starving = x.starving || 0; s.askedDreams = x.askedDreams || []; s.lastAskedDream = x.lastAskedDream ?? -1e9; s.asleep = Boolean(x.asleep); s.sleeps = x.sleeps || 0; s.woken = x.woken || 0; s.wokenAt = x.wokenAt ?? -1e9; if (x.home) s.walker.home = x.home;
    return s;
  }
}
