// Yasmine's mood as a face, in dots. Pure: the state in, a small set of numbers out (faceParams), and a drawing function
// that only calls put(x, y, colour, alpha) on a 32 x 22 grid, so it can be tested without a canvas.
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const FACE_W = 32, FACE_H = 22;

// P, A, D in -1..1 (the feeling), mood the same but slow; energy and hunger 0..1; surprise in 0..1
export function faceParams({ P = 0, A = 0, D = 0, energy = 0.6, hunger = 0, surprise = 0.15 } = {}) {
  return {
    eyeOpen: clamp(0.25 + 0.45 * (A + 1) / 2 + 0.3 * clamp(energy, 0, 1) - 0.1, 0.05, 1),   // wide when aroused, heavy when out of energy
    pupil: clamp(0.35 + 0.65 * clamp(surprise / 0.5, 0, 1), 0.2, 1),                           // large when surprised
    browTilt: clamp(-P, -1, 1),                                                                 // inner ends up when unhappy
    browLift: clamp(D, -1, 1),                                                                  // high and relaxed when in control
    mouthCurve: clamp(P * 1.2, -1, 1),                                                          // smile or frown
    mouthOpen: clamp((surprise - 0.35) / 0.4, 0, 1),                                           // an O for a big surprise
    cheeks: hunger > 0.6 ? 1 : 0,                                                               // marks of hunger
    tone: P < -0.4 ? 'red' : 'green',
  };
}

// put(x, y, colour, alpha). t: seconds, for the blink.
export function drawFace(put, f, t = 0) {
  const G = '#3dff8f', R = '#e0121f', C = '#efe6d2', col = f.tone === 'red' ? R : G;
  const blink = (t % 5.2) < 0.14 ? 0.15 : 1;                           // a blink every few seconds
  const open = f.eyeOpen * blink;
  for (const cx of [10, 22]) {
    const ry = 0.8 + open * 4.2, rx = 4.2;
    for (let y = -6; y <= 6; y++) for (let x = -5; x <= 5; x++) {
      const e = (x * x) / (rx * rx) + (y * y) / (ry * ry);
      if (e <= 1 && e > 0.55) put(cx + x, 8 + y, col, 0.95);        // the lid line
    }
    const pr = 0.7 + f.pupil * 1.5;
    if (open > 0.3) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (x * x + y * y <= pr * pr) put(cx + x, 8 + y, C, 1);
    // brow: a short line, the inner end (towards the middle) up when unhappy
    const inner = cx === 10 ? 1 : -1;
    for (let k = -4; k <= 4; k++) {
      const frac = (k * inner + 4) / 8;                                // 0 at the outer end, 1 at the inner
      put(cx + k, Math.round(3 - f.browLift * 1.2 - f.browTilt * 1.5 * (2 * frac - 1)), col, 0.9);
    }
  }
  if (f.mouthOpen > 0.5) {
    const r = 1.2 + f.mouthOpen * 2.6;
    for (let y = -4; y <= 4; y++) for (let x = -5; x <= 5; x++) { const e = x * x / (r * r * 1.4) + y * y / (r * r); if (e <= 1 && e > 0.5) put(16 + x, 17 + y, col, 1); }
  } else {
    for (let x = 9; x <= 23; x++) {
      const u = (x - 16) / 7;
      put(x, 17 - Math.round(2.6 * f.mouthCurve * u * u - 1.3 * f.mouthCurve), col, 1);
    }
  }
  if (f.cheeks) for (const x of [5, 27]) { put(x, 13, R, 0.9); put(x, 14, R, 0.6); }
}
