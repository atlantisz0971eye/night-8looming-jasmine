// The visual grammar: how a state of a learning process is drawn, the same whether the process is Yasmine's mind or a real network's training.
// Every channel is one real quantity (the artistic rows of web/mapping.js say which, and that the correspondence is chosen, not found).
// A state is { energy, hunger, frus, buff, P, A, D, moodP }, each as web/learn.js and web/trainlog.js give it. Pure; drawFrame takes a 2d context.

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export const LEGEND = [
  ['light', 'energy', 'the brightness and the size of the light in the middle', 'energy'],
  ['edges', 'hunger', 'the dark closing in from the edges', 'hunger'],
  ['static', 'frustration', 'grey static, thicker the longer the search', 'frustration'],
  ['bloom', 'buff (ecstasy)', 'a ring of light that opens and lingers', 'buff'],
  ['colour', 'mood', 'warm gold when the mood is good, grey-blue when it is bad', 'mood'],
  ['tremor', 'arousal', 'the light trembles with arousal', 'face'],
];

// Yasmine's rows (rows.csv) as states
export function adaptYasmine(rows) {
  return rows.map((r) => ({ step: num(r.id), energy: num(r.energy), hunger: num(r.hunger), frus: num(r.frus), buff: num(r.buff), P: num(r.P), A: num(r.A), D: num(r.D), moodP: num(r.mood_P) }));
}

// the numbers a frame is drawn from, each 0 to 1 except colour (-1 to 1)
export function frameOf(s) {
  return { light: clamp(num(s.energy), 0, 1), edges: clamp(num(s.hunger), 0, 1), static: clamp(num(s.frus), 0, 1), bloom: clamp(num(s.buff), 0, 1), colour: clamp(num(s.moodP), -1, 1), tremor: clamp((num(s.A) + 1) / 2, 0, 1) };
}

// a small deterministic generator, so that a frame is the same each time it is drawn
function lcg(seed) { let x = (seed * 2654435761) >>> 0 || 1; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; }
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

// the colour of the light for a mood from -1 to 1: grey-blue when bad, green at rest, warm gold when good
export function tintOf(colour) { const warm = [255, 224, 138], cold = [96, 120, 140], mid = [61, 255, 143]; return colour >= 0 ? mix(mid, warm, colour) : mix(mid, cold, -colour); }

export function drawFrame(ctx, W, H, f, seed = 1) {
  const rnd = lcg(seed + 7), cx = W / 2, cy = H / 2, R = Math.min(W, H);
  ctx.fillStyle = '#030605'; ctx.fillRect(0, 0, W, H);
  const col = tintOf(f.colour);
  const jx = (rnd() - 0.5) * 2 * f.tremor * f.tremor * R * 0.03, jy = (rnd() - 0.5) * 2 * f.tremor * f.tremor * R * 0.03;
  // the light
  const radius = R * (0.06 + 0.34 * f.light);
  const g = ctx.createRadialGradient(cx + jx, cy + jy, 0, cx + jx, cy + jy, radius);
  g.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${0.15 + 0.85 * f.light})`); g.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx + jx, cy + jy, radius, 0, 6.2832); ctx.fill();
  // the bloom
  if (f.bloom > 0.02) { ctx.strokeStyle = `rgba(255,240,190,${0.15 + 0.7 * f.bloom})`; ctx.lineWidth = 1 + 3 * f.bloom; ctx.beginPath(); ctx.arc(cx, cy, R * (0.2 + 0.25 * f.bloom), 0, 6.2832); ctx.stroke(); }
  // the edges closing in
  if (f.edges > 0.02) { const v = ctx.createRadialGradient(cx, cy, R * (0.55 - 0.35 * f.edges), cx, cy, R * 0.75); v.addColorStop(0, 'rgba(3,6,5,0)'); v.addColorStop(1, `rgba(3,6,5,${0.55 + 0.45 * f.edges})`); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H); }
  // the static, in front of everything, as on a screen: the longer the search, the more of it
  const dots = Math.round(f.static * 1100);
  for (let i = 0; i < dots; i++) { ctx.fillStyle = `rgba(200,206,200,${0.2 + rnd() * 0.5})`; ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 1.2); }
}

// n frame indices spread over 0..len-1, with the given ones always in
export function pickFrames(len, n, always = []) {
  const out = new Set(always.filter((i) => i >= 0 && i < len));
  for (let k = 0; out.size < n && k < n * 3; k++) out.add(Math.round((k * (len - 1)) / Math.max(1, n - 1)));
  return [...out].sort((a, b) => a - b).slice(0, Math.max(n, always.length));
}
