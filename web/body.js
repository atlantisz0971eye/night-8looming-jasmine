// Yasmine's body, as data: her concept graph read as a building made of flesh, and her state as what the flesh does. Pure (no drawing, no three.js):
// web/body_scene.js draws it. Nothing here is invented about her: the rooms are her concepts, the corridors her associations, the floors the order
// in which the concepts were born, and each channel is one of web/grammar.js's. What is chosen for expression (the tower, the pulses) is named as
// artistic in web/mapping.js.
import { frameOf, tintOf } from './grammar.js';
import { glyphCodes } from './dotgarden.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
function hash(i) { let x = (Math.imul(i + 1, 2654435761) >>> 0); x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; }   // 0..1, the same each time

// ---- the replay file: the survivors of a finished run's graph, and her states over time
// state: a saved Session (toJSON); rows: its rows.csv as objects; every: one state per this many windows
export function buildReplay(state, rows, { every = 15, source = '' } = {}) {
  const g = state.mind.gng, total = num(state.n) || rows.length, gcount = num(g.count) || total;
  const cx = g.nodes.reduce((s, n) => s + n.pos.x, 0) / g.nodes.length, cy = g.nodes.reduce((s, n) => s + n.pos.y, 0) / g.nodes.length;
  const scale = Math.max(1e-9, ...g.nodes.map((n) => Math.hypot(n.pos.x - cx, n.pos.y - cy)));
  const labels = new Map((state.labels || []).map(([id, m]) => [id, m]));
  const top = (id) => { const m = labels.get(id); if (!m) return ''; let best = '', bc = 0; for (const [k, c] of m) if (c > bc && k !== 'street') { bc = c; best = k; } return best; };
  const codes = g.nodes.every((n) => n.w) ? glyphCodes(g.nodes) : null;   // the 25-dot pattern of each concept, for the garden drawn behind
  const nodes = g.nodes.map((n, i) => ({ id: n.id, ...(codes ? { g: codes[i] } : {}), t: clamp(num(n.born) / gcount, 0, 1), S: Math.round(n.S * 1000) / 1000, tone: n.tone || 'g', hits: n.hits, label: top(n.id), x: Math.round(((n.pos.x - cx) / scale) * 1000) / 1000, y: Math.round(((n.pos.y - cy) / scale) * 1000) / 1000 }));
  const states = [];
  for (let i = 0; i < rows.length; i += every) { const r = rows[i]; states.push([num(r.id), num(r.energy), num(r.hunger), num(r.frus), num(r.buff), num(r.P), num(r.A), num(r.D), num(r.mood_P), num(r.recalls)]); }
  const last = rows[rows.length - 1]; if (last && states[states.length - 1][0] !== num(last.id)) states.push([num(last.id), num(last.energy), num(last.hunger), num(last.frus), num(last.buff), num(last.P), num(last.A), num(last.D), num(last.mood_P), num(last.recalls)]);
  return { meta: { source, windows: total, every, note: 'a concept is placed at the moment it was born, as a share of the run: born / the graph\'s own counter, which also counts the learning done in dreams, so the time is approximate. Only the concepts that survive to the end are here; the forgotten ones are gone.' },
    keys: ['n', 'energy', 'hunger', 'frus', 'buff', 'P', 'A', 'D', 'moodP', 'recalls'], nodes, edges: g.edges.filter((e) => nodes.some((x) => x.id === e.a) && nodes.some((x) => x.id === e.b)).map((e) => [e.a, e.b]), states };
}

// ---- her state at window n, between two samples
export function stateAt(replay, n) {
  const s = replay.states, k = replay.keys; if (!s.length) return null;
  let lo = 0, hi = s.length - 1; if (n <= s[0][0]) return Object.fromEntries(k.map((key, i) => [key, s[0][i]]));
  if (n >= s[hi][0]) return Object.fromEntries(k.map((key, i) => [key, s[hi][i]]));
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s[mid][0] <= n) lo = mid; else hi = mid; }
  const a = s[lo], b = s[hi], t = (n - a[0]) / Math.max(1, b[0] - a[0]);
  return Object.fromEntries(k.map((key, i) => [key, key === 'n' ? n : key === 'recalls' ? a[i] : a[i] + (b[i] - a[i]) * t]));
}

// ---- the building: a concept is a room, an association a corridor, the floors are the order of birth (older below), narrowing and turning as it rises
export function layoutBuilding(nodes, { height = 16, radius = 8.5, twist = Math.PI * 0.6, taper = 0.5 } = {}) {
  return nodes.map((n) => {
    const t = clamp(num(n.t), 0, 1), r = radius * (1 - (1 - taper) * t), a = twist * t, c = Math.cos(a), s = Math.sin(a);
    const x = num(n.x) * r, z = num(n.y) * r;
    return { id: n.id, x: x * c - z * s, y: t * height + (hash(n.id) - 0.5) * 0.7, z: x * s + z * c, size: 0.55 + 1.0 * clamp(num(n.S), 0, 1) };
  });
}

// ---- what the flesh does, from a state: the channels of web/grammar.js, and the motions that follow from them
export function bodyParams(s) {
  const f = frameOf({ energy: s.energy, hunger: s.hunger, frus: s.frus, buff: s.buff, moodP: s.moodP, A: s.A });
  const tint = tintOf(f.colour).map((v) => v / 255);
  return {
    ...f, tint,
    breath: 0.12 + 0.22 * f.tremor,                         // breaths a second: faster the more aroused (artistic)
    breathDepth: 0.015 + 0.03 * f.tremor,
    thin: f.edges,                                           // the flesh thins with hunger (artistic)
    pupil: clamp(0.32 + 0.5 * Math.max(0, num(s.A)), 0.2, 0.85),   // the pupil opens with arousal
    lid: clamp(0.25 + 0.75 * f.light * (0.6 + 0.4 * f.tremor), 0.08, 1),   // heavy when out of energy
  };
}

// how many pulses to send along the corridors when her recalls have gone from prev to now (at most 5 at once)
export function pulsesFor(prev, now) { return clamp(Math.floor(num(now) - num(prev)), 0, 5); }
