// The talking loop. It never runs dry: curated stop segments first, then something about a nearby
// place if there is one, then a drift ramble. The next job is prepared while the current one is spoken.
import { localNarration } from './fallback.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Engine {
  // hooks: { onSegment(seg, meta), onIdle(state), log(msg), getContext() -> {time_of_day, weather, position} }
  constructor({ voice, hooks, getCode }) {
    this.voice = voice;
    this.hooks = hooks;
    this.getCode = getCode;
    this.anchors = []; // curated segments for the route's stops, highest priority
    this.places = new Map(); // place key -> place, not yet narrated
    this.told = new Set(); // place keys already narrated
    this.recent = []; // last spoken lines, to steer the model away from repeating
    this.running = false;
    this.token = 0;
    this.useModel = false;
  }

  // A stop on the route. `place` carries its facts, so the model writes the talk live. `segments` are the
  // scripted lines, used only if the model is off or too slow.
  addAnchor(stop, segments, place) {
    const job = { kind: 'anchor', stop, segments, place, source: 'scripted' };
    if (this.useModel && place) job.pending = this.callModel('place', place);
    this.anchors.push(job);
    this.hooks.log(`stop queued: ${stop.id}${job.pending ? ' (asking the model)' : ' (scripted)'}`);
  }

  // Replace the pool of nearby places. Only places not yet narrated are kept.
  offerPlaces(list) {
    this.places.clear();
    for (const p of list) {
      const key = `${p.source}:${p.name}`.toLowerCase();
      if (!this.told.has(key)) this.places.set(key, { key, ...p });
    }
  }

  nextPlace() {
    let best = null;
    for (const p of this.places.values()) {
      if (!best || (p.distance_m ?? 1e9) < (best.distance_m ?? 1e9)) best = p;
    }
    return best;
  }

  // Ask the server's model for segments. Resolves to an array, or null if it is off or fails.
  async callModel(mode, place) {
    const ctx = this.hooks.getContext();
    try {
      const r = await fetch('/api/narrate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-ants-code': this.getCode() },
        body: JSON.stringify({
          mode,
          place: place || undefined,
          context: { time_of_day: ctx.time_of_day, weather: ctx.weather, recent: this.recent },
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
    const ctx = this.hooks.getContext();
    if (place) {
      this.places.delete(place.key);
      this.told.add(place.key);
    }
    const mode = place ? 'place' : 'drift';
    if (this.useModel) {
      const segments = await this.callModel(mode, place);
      if (segments) return { kind: mode, place, source: 'model', segments };
    }
    return { kind: mode, place, source: 'offline', segments: localNarration({ place, time_of_day: ctx.time_of_day }) };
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
        // something worth talking about turned up since this ramble was prepared
        if (job.kind === 'drift' && this.nextPlace()) job = await this.generate();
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
      // prepare the next ramble while this one is spoken, unless a curated stop is waiting
      if (!this.anchors.length && !upcoming) upcoming = this.generate();
      await this.play(job, token);
      if (token !== this.token) return;
      await sleep(job.kind === 'anchor' ? 900 : 350);
    }
  }

  async play(job, token) {
    this.hooks.log(`play ${job.kind}${job.place ? ' ' + job.place.name : ''}${job.stop ? ' ' + job.stop.id : ''} [${job.source || 'curated'}]`);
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
    this.places.clear();
    this.told.clear();
    this.recent = [];
  }
}
