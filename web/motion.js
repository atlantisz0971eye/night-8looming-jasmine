// How Yasmine moves. Pure maths, no network and no DOM.
//
// Her path is whatever places she has named, in order. She must not fly and must not lurch, so she is not moved
// to fit the length of a sentence. She is a point with a speed, and the speed is shaped:
//   - it never exceeds V_MAX_MPS, so no leap is ever too big;
//   - it changes by at most ACCEL_MPS2 each second, so it only ever eases up and down, never jumps;
//   - it follows how much path is left: the further behind the words she is, the faster she goes (up to the cap),
//     and she slows smoothly to a stop at the last place on the path;
//   - she cuts the corner at each place a little, so there is no sharp turn.
import { distanceM } from './heat.js';

export const V_MIN_MPS = 1.0; // a slow stroll: she never crawls while there is somewhere to go
export const V_MAX_MPS = 3; // a brisk walk: the most she ever does, however far behind the words she is
export const ACCEL_MPS2 = 0.4; // how quickly her speed may change: 0 to 3 m/s takes about 7 s
export const CATCH_UP_S = 30; // she aims to be where the words are within about this long
export const MAX_BACKLOG_M = 150; // more path than this behind the words and the places in between are dropped
const CREEP_MPS = 0.15; // the slowest she goes while she still has somewhere to be
const ARRIVE_M = 6; // within this of a place in the middle of the path counts as passed

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export class Glider {
  constructor() {
    this.pos = null; // {lat, lon}
    this.speed = 0; // metres per second along the path
    this.queue = []; // places still to pass: {name, lat, lon}
  }

  // Put her somewhere at once (a fresh start, or you were moved a long way). She is still.
  setPosition(pos) {
    this.pos = { lat: pos.lat, lon: pos.lon };
    this.speed = 0;
    this.queue = [];
  }

  // Add a place to the end of her path.
  push(place) {
    this.queue.push({ name: place.name, lat: place.lat, lon: place.lon });
  }

  // Too far behind the words: skip the places in between and head for the latest. Her speed stays shaped, so there is
  // no jump; she simply stops trying to visit what was said a while ago.
  catchUp(maxM = MAX_BACKLOG_M) {
    if (this.queue.length > 1 && this.remaining() > maxM) {
      const latest = this.queue[this.queue.length - 1];
      this.queue = [latest];
      return true;
    }
    return false;
  }

  clear() {
    this.queue = [];
    this.speed = 0;
  }

  // Path length from where she is, through every queued place.
  remaining() {
    let total = 0;
    let at = this.pos;
    for (const p of this.queue) {
      total += distanceM(at.lat, at.lon, p.lat, p.lon);
      at = p;
    }
    return total;
  }

  // Move for `dt` seconds. Returns the places she has just passed.
  step(dt) {
    const passed = [];
    if (!this.pos) return passed;
    if (!this.queue.length) {
      this.speed = 0;
      return passed;
    }
    const left = this.remaining();
    // where she wants to be speed-wise: enough to catch up in CATCH_UP_S, within limits, and able to stop at the end
    // the braking curve never quite reaches zero, so she creeps the last metre instead of stalling short of the place
    const want = Math.min(clamp(left / CATCH_UP_S, V_MIN_MPS, V_MAX_MPS), Math.max(CREEP_MPS, Math.sqrt(2 * ACCEL_MPS2 * left)));
    this.speed += clamp(want - this.speed, -ACCEL_MPS2 * dt, ACCEL_MPS2 * dt);
    let move = this.speed * dt;
    while (this.queue.length) {
      const next = this.queue[0];
      const last = this.queue.length === 1;
      const d = distanceM(this.pos.lat, this.pos.lon, next.lat, next.lon);
      // a place in the middle of the path counts as passed when she is close: she cuts the corner, no snapping
      if (!last && d <= ARRIVE_M) {
        passed.push(this.queue.shift());
        continue;
      }
      if (d <= move) {
        move -= d;
        this.pos = { lat: next.lat, lon: next.lon };
        passed.push(this.queue.shift());
        if (last) this.speed = 0;
        continue;
      }
      const f = move / d;
      this.pos = { lat: this.pos.lat + (next.lat - this.pos.lat) * f, lon: this.pos.lon + (next.lon - this.pos.lon) * f };
      break;
    }
    return passed;
  }
}
