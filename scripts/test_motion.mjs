// Checks for web/motion.js: she never flies and never lurches. Run: node scripts/test_motion.mjs
import assert from 'node:assert';
import { Glider, V_MAX_MPS, V_MIN_MPS, ACCEL_MPS2, MAX_BACKLOG_M } from '../web/motion.js';
import { destination } from '../web/guide.js';
import { distanceM } from '../web/heat.js';

const origin = { lat: 51.5, lon: -0.25 };
const at = (m, b) => ({ ...destination(origin, b, m) });
const DT = 0.05;

// run until she has nothing left to pass, recording speed and the size of every step
function run(g, seconds = 600) {
  const speeds = [];
  const steps = [];
  const passed = [];
  let t = 0;
  while (t < seconds) {
    const before = g.pos;
    passed.push(...g.step(DT).map((p) => p.name));
    steps.push(distanceM(before.lat, before.lon, g.pos.lat, g.pos.lon));
    speeds.push(g.speed);
    t += DT;
    if (!g.queue.length && g.speed === 0) break;
  }
  return { speeds, steps, passed, time: t };
}

// a very long hop, which used to be flown in a few seconds: it is walked at no more than V_MAX
{
  const g = new Glider();
  g.setPosition(origin);
  g.push({ name: 'Far', ...at(600, 90) });
  const r = run(g);
  assert(Math.max(...r.speeds) <= V_MAX_MPS + 1e-9, `never faster than ${V_MAX_MPS} m/s, got ${Math.max(...r.speeds)}`);
  assert(Math.max(...r.steps) <= V_MAX_MPS * DT + 1e-6, 'no step is a leap');
  assert(r.time > 600 / V_MAX_MPS, 'so it takes a good while: it cannot be flown');
  assert.deepStrictEqual(r.passed, ['Far']);
  assert(distanceM(g.pos.lat, g.pos.lon, at(600, 90).lat, at(600, 90).lon) < 1, 'and she ends up there');
  assert.strictEqual(g.speed, 0, 'stopped');
}

// speed only ever eases: no step in speed bigger than the acceleration limit allows, on any path
{
  const g = new Glider();
  g.setPosition(origin);
  g.push({ name: 'A', ...at(40, 0) });
  g.push({ name: 'B', ...at(180, 60) });
  g.push({ name: 'C', ...at(120, 150) });
  g.push({ name: 'D', ...at(400, 200) });
  const r = run(g);
  let worst = 0;
  for (let i = 1; i < r.speeds.length - 1; i++) worst = Math.max(worst, Math.abs(r.speeds[i] - r.speeds[i - 1]));
  assert(worst <= ACCEL_MPS2 * DT + 1e-9, `speed changes by at most ${ACCEL_MPS2 * DT} per step, worst ${worst}`);
  const settle = Math.abs(r.speeds[r.speeds.length - 1] - r.speeds[r.speeds.length - 2]);
  assert(settle < 0.3, `and the very last step, onto the final place, settles from under 0.3 m/s (${settle.toFixed(3)})`);
  assert.deepStrictEqual(r.passed, ['A', 'B', 'C', 'D'], 'passes the places in order');
}

// near the end she slows rather than stopping dead
{
  const g = new Glider();
  g.setPosition(origin);
  g.push({ name: 'Near', ...at(300, 0) });
  const r = run(g);
  const peak = Math.max(...r.speeds);
  const tail = r.speeds.slice(-Math.round(2 / DT));
  assert(tail[0] < peak, 'slower than her top speed in the last two seconds');
  assert(tail[0] < 2.5, `the last seconds are gentle (${tail[0].toFixed(2)} m/s)`);
}

// the further behind the words, the faster, up to the cap: a short path is slower than a long one
{
  const slow = new Glider(); slow.setPosition(origin); slow.push({ name: 's', ...at(60, 0) });
  const fast = new Glider(); fast.setPosition(origin); fast.push({ name: 'f', ...at(700, 0) });
  const a = run(slow); const b = run(fast);
  assert(Math.max(...a.speeds) < Math.max(...b.speeds), 'catching up a long way means a higher speed');
  assert(Math.max(...a.speeds) >= V_MIN_MPS * 0.9 || a.time < 60, 'a short hop is a stroll');
}

// new places added while she is moving cause no jump in speed or position
{
  const g = new Glider();
  g.setPosition(origin);
  g.push({ name: 'A', ...at(200, 90) });
  for (let i = 0; i < 400; i++) g.step(DT); // 20 s in
  const before = { pos: g.pos, speed: g.speed };
  g.push({ name: 'B', ...at(400, 90) });
  g.step(DT);
  assert(distanceM(before.pos.lat, before.pos.lon, g.pos.lat, g.pos.lon) <= V_MAX_MPS * DT + 1e-6, 'no jump in position');
  assert(Math.abs(g.speed - before.speed) <= ACCEL_MPS2 * DT + 1e-9, 'no jump in speed');
}

// she cuts the corner in the middle of the path instead of snapping to each place
{
  const g = new Glider();
  g.setPosition(origin);
  g.push({ name: 'Mid', ...at(100, 0) });
  g.push({ name: 'End', ...destination(at(100, 0), 90, 100) });
  let biggest = 0;
  for (let i = 0; i < 4000 && g.queue.length; i++) {
    const before = g.pos;
    g.step(DT);
    biggest = Math.max(biggest, distanceM(before.lat, before.lon, g.pos.lat, g.pos.lon));
  }
  assert(biggest <= V_MAX_MPS * DT + 1e-6, 'no snapping at the corner');
}

// too far behind her words: the places in between are dropped, and nothing jumps
{
  const g = new Glider();
  g.setPosition(origin);
  g.push({ name: 'one', ...at(100, 0) });
  g.push({ name: 'two', ...at(200, 40) });
  g.push({ name: 'three', ...at(300, 80) });
  g.push({ name: 'four', ...at(380, 120) });
  assert(g.remaining() > MAX_BACKLOG_M);
  const before = g.pos;
  assert.strictEqual(g.catchUp(), true);
  assert.deepStrictEqual(g.queue.map((p) => p.name), ['four'], 'only the latest place is kept');
  assert.strictEqual(g.pos, before, 'and she has not moved');
  const short = new Glider(); short.setPosition(origin); short.push({ name: 'a', ...at(30, 0) }); short.push({ name: 'b', ...at(60, 0) });
  assert.strictEqual(short.catchUp(), false, 'a short path is left alone');
  assert.strictEqual(short.queue.length, 2);
}

// idle, and a fresh start
{
  const g = new Glider();
  assert.deepStrictEqual(g.step(1), [], 'no position: nothing happens');
  g.setPosition(origin);
  g.step(1);
  assert.strictEqual(g.speed, 0);
  g.push({ name: 'x', ...at(100, 0) });
  for (let i = 0; i < 100; i++) g.step(DT);
  g.setPosition(at(500, 90));
  assert.strictEqual(g.speed, 0);
  assert.strictEqual(g.queue.length, 0, 'a fresh start forgets the old path');
}
console.log('motion: all checks passed');
