// The talking loop. It never runs dry. In order: curated stops, then talk about a place worth it, then a drift
// ramble. What counts as "worth it" depends on the heat around you (see heat.js):
//   cold  nothing to look at: drift only, longer and stranger
//   warm  drift, with a place slipping in now and then
//   hot   leave the drift, stay on the best place around, then the next
// The next job is prepared while the current one is spoken.
import { localNarration } from './fallback.js';
import { CLASS_WEIGHT, RADIUS_M, distanceM } from './heat.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const keyOf = (p) => p.name.toLowerCase();
const WARM_MIN_PRIORITY = 1.5; // a place has to be at least this interesting to be mentioned in a warm stretch
const WARM_EVERY = 2; // in a warm stretch, at most one mention every this many jobs

// How much a place deserves to be talked about right now.
function priorityOf(p) {
  if (p.contribution !== undefined) return p.contribution; // from the tiles, already weighted by distance
  const near = 1 - Math.min(p.distance_m ?? RADIUS_M, RADIUS_M) / RADIUS_M;
  if (p.source === 'wikipedia') return 4 * near;
  return (CLASS_WEIGHT[String(p.kind || '').replace(/ /g, '_')] || 0.3) * near;
}

export class Engine {
  // hooks: { onSegment(seg, meta), log(msg), getContext() -> {time_of_day, weather} }
  constructor({ voice, hooks, getCode }) {
    this.voice = voice;
    this.hooks = hooks;
    this.getCode = getCode;
    this.anchors = []; // curated stops, highest priority
    this.pools = {}; // source name -> places offered by it
    this.zones = []; // circles around stops already handled: places inside them are not talked about again
    this.told = new Set(); // place keys already narrated
    this.recent = []; // last spoken lines, to steer the model away from repeating
    this.heat = { level: 'cold', score: 0 };
    this.sinceMention = 99;
    this.running = false;
    this.token = 0;
    this.useModel = false;
  }

  setHeat({ level, score }) {
    if (level !== this.heat.level) this.hooks.log(`heat ${this.heat.level} -> ${level} (${score.toFixed(1)})`);
    this.heat = { level, score };
  }

  // Replace what one source knows about the surroundings.
  setPool(name, list) {
    this.pools[name] = list;
  }

  // A stop on the route. `place` carries its facts, so the model writes the talk live. `segments` are the
  // scripted lines, used only if the model is off or too slow.
  addAnchor(stop, segments, place) {
    const job = { kind: 'anchor', stop, segments, place, source: 'scripted' };
    if (this.useModel && place) job.pending = this.callModel('place', place, { heat: 'hot' });
    this.anchors.push(job);
    this.zones.push({ lat: stop.lat, lon: stop.lon, r: stop.radius_m + 40 });
    this.hooks.log(`stop queued: ${stop.id}${job.pending ? ' (asking the model)' : ' (scripted)'}`);
  }

  // Places not yet talked about, merged by name across sources, best first.
  candidates() {
    const merged = new Map();
    for (const list of Object.values(this.pools)) {
      for (const p of list) {
        const key = keyOf(p);
        if (this.told.has(key)) continue;
        if (p.lat !== undefined && this.zones.some((z) => distanceM(p.lat, p.lon, z.lat, z.lon) < z.r)) continue;
        const prio = priorityOf(p);
        const old = merged.get(key);
        if (!old) {
          merged.set(key, { ...p, key, priority: prio, facts: [...(p.facts || [])] });
        } else {
          for (const f of p.facts || []) if (!old.facts.includes(f)) old.facts.push(f);
          if (prio > old.priority) old.priority = prio;
          if (old.lat === undefined && p.lat !== undefined) Object.assign(old, { lat: p.lat, lon: p.lon });
          if ((p.reviews || []).length) old.reviews = p.reviews;
        }
      }
    }
    return [...merged.values()].sort((a, b) => b.priority - a.priority);
  }

  // The place to talk about next, or null when the surroundings do not call for it.
  nextPlace() {
    const level = this.heat.level;
    if (level === 'cold') return null;
    const best = this.candidates()[0];
    if (!best) return null;
    if (level === 'warm' && (best.priority < WARM_MIN_PRIORITY || this.sinceMention < WARM_EVERY)) return null;
    return best;
  }

  // Ask the server's model for segments. Resolves to an array, or null if it is off or fails.
  async callModel(mode, place, extra = {}) {
    const ctx = this.hooks.getContext();
    try {
      const r = await fetch('/api/narrate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-ants-code': this.getCode() },
        body: JSON.stringify({
          mode,
          place: place || undefined,
          context: { time_of_day: ctx.time_of_day, weather: ctx.weather, recent: this.recent, ...extra },
        }),
      });
      if (r.ok) {
        const data = await r.json();
        this.hooks.log(`model ok: ${data.provider}`);
        return data.segments;
      }
      this.hooks.log(`narrate ${r.status}, falling back`);
    } catch (e) {
      this.hooks.log(`narrate failed: ${e.message}, falling back`);
    }
    return null;
  }

  async generate() {
    const place = this.nextPlace();
    const level = this.heat.level;
    const ctx = this.hooks.getContext();
    let mode = 'drift';
    let extra = { heat: level };
    if (place) {
      mode = level === 'hot' ? 'place' : 'glimpse';
      this.told.add(place.key);
      this.sinceMention = 0;
      if (level === 'hot') {
        extra.also_near = this.candidates().slice(0, 2).map((p) => p.name);
      }
    } else {
      this.sinceMention++;
    }
    if (this.useModel) {
      const segments = await this.callModel(mode, place, extra);
      if (segments) return { kind: mode, place, source: 'model', segments };
    }
    return { kind: mode, place, source: 'offline', segments: localNarration({ place, mode, time_of_day: ctx.time_of_day }) };
  }

  async start() {
    if (this.running) return;
    this.running = true;
    const token = ++this.token;
    let upcoming = null;
    while (this.running && token === this.token) {
      let job;
      if (this.anchors.length) {
        job = this.anchors.shift();
      } else {
        job = await (upcoming || this.generate());
        upcoming = null;
        // we are somewhere worth attention now, but this ramble was prepared before we got here
        if (job.kind === 'drift' && this.heat.level === 'hot' && this.nextPlace()) job = await this.generate();
      }
      if (token !== this.token) return;
      if (job.pending) {
        const live = await Promise.race([job.pending, sleep(9000).then(() => null)]);
        if (live) {
          job.segments = live;
          job.source = 'model';
        } else {
          this.hooks.log(`no live talk for ${job.stop.id} in time: using the scripted lines`);
        }
        job.pending = null;
      }
      if (token !== this.token) return;
      // prepare the next job while this one is spoken, unless a curated stop is waiting
      if (!this.anchors.length && !upcoming) upcoming = this.generate();
      await this.play(job, token);
      if (token !== this.token) return;
      await sleep(job.kind === 'anchor' ? 900 : 350);
    }
  }

  async play(job, token) {
    this.hooks.log(
      `play ${job.kind}${job.place ? ' ' + job.place.name : ''}${job.stop ? ' ' + job.stop.id : ''} [${job.source || 'curated'}] heat ${this.heat.level}`
    );
    const segs = job.segments;
    // start fetching audio for the first two segments, then stay one ahead
    const prepared = segs.map(() => null);
    const prep = (i) => {
      if (i < segs.length && !prepared[i]) prepared[i] = this.voice.prepare(segs[i]);
    };
    prep(0);
    prep(1);
    for (let i = 0; i < segs.length; i++) {
      if (token !== this.token) return;
      // a curated stop came up while rambling: let it in at the next break
      if (job.kind !== 'anchor' && this.anchors.length) return;
      // the same for a hot place, when what is playing is only a ramble
      if (job.kind === 'drift' && i > 0 && this.heat.level === 'hot' && this.nextPlace()) {
        this.hooks.log('hot place ahead: leaving the ramble');
        return;
      }
      const seg = segs[i];
      this.hooks.onSegment(seg, { job, index: i });
      this.recent.push(seg.text);
      if (this.recent.length > 10) this.recent.shift();
      prep(i + 2);
      await this.voice.say(seg, prepared[i]);
      if (token !== this.token) return;
      await sleep(seg.pause_ms ?? 250);
    }
  }

  stop() {
    this.running = false;
    this.token++;
    this.voice.stop();
  }

  reset() {
    this.anchors = [];
    this.pools = {};
    this.zones = [];
    this.told.clear();
    this.recent = [];
    this.sinceMention = 99;
  }
}
