// The energy curve: how her energy has gone over the whole run, with the things that happened marked on it. Pure drawing
// and arithmetic (the page hands in a canvas context and the series), so it is tested without a browser.
//
// series: [[n, energy, strength, nodes, known, hunger, rumination, km_from_start, mood_P, mood_P_old], ...] (see Session.sample)
const GREEN = '#3dff8f', RED = '#e0121f', CREAM = '#efe6d2', SMOKE = '#8d948c', TEAL = '#1b9a6b', DARK = '#030605';
export const COLS = { n: 0, energy: 1, strength: 2, nodes: 3, known: 4, hunger: 5, rumination: 6, km: 7, mood: 8, moodOld: 9 };

// the extra lines that can be laid over the energy: [label, column, colour, fixed top of the scale or null = the largest value]
export const ALSO = {
  strength: ['mean strength', COLS.strength, CREAM, 1],
  rumination: ['rumination', COLS.rumination, RED, 1],
  facts: ['facts known', COLS.known, '#6fd3ff', null],
  concepts: ['concepts', COLS.nodes, '#d6a5ff', null],
  distance: ['km from start', COLS.km, '#ffb347', null],
  // feelings run from -1 to 1: drawn so that 0 is the middle of the scale
  mood: ['mood P, food (-1 to 1)', COLS.mood, '#ffe08a', 1, true],
  moodOld: ['mood P, learning progress (probe)', COLS.moodOld, '#7fbfa0', 1, true],
};
export const THRESH = { hungry: 0.6, looks: 0.36 }; // energy below which hunger starts, and below which she goes looking

const LEFT = 36, TOP = 8, BOTTOM = 18, RIGHT = 8;
export const MARKS = { scout: [RED, '▶', 'sets out to find food'], tuned: [CREAM, '◆', 'the supervisor changed a dial'], health: ['#ffd23d', '!', 'a number was out of range and was repaired'], ecstasy: ['#ffe08a', '✦', 'food she did not expect, while starving'], rescue: ['#ffffff', '★', 'the parent put her down where there is food'], jasmine: ['#7fd8ff', '◇', 'Jasmine put her down somewhere'], dream_asked: ['#b9a7ff', '☾', 'a dream the audience asked for, via Jasmine'] };

// 10 s per window: a label for a time on the axis
export function timeLabel(n) {
  const min = (n * 10) / 60;
  if (min < 90) return Math.round(min) + ' min';
  const h = min / 60; return (h < 48 ? h.toFixed(h < 10 ? 1 : 0) + ' h' : (h / 24).toFixed(1) + ' d');
}
// round steps for the axis
export function niceStep(span, target = 6) {
  const raw = span / target, p = 10 ** Math.floor(Math.log10(raw || 1)), f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}

// which points are shown: all of them, or the last `last` windows
export function visible(series, last) {
  if (!series.length) return [];
  if (!last || last === 'all') return series;
  const top = series[series.length - 1][0], from = top - last;
  let i = series.findIndex((r) => r[0] >= from); if (i < 0) i = 0;
  return series.slice(i);
}

// Draws the curve; returns the geometry so the page can turn a mouse position into a point.
export function drawCurve(ctx, W, H, series, { last = 'all', also = [], events = [], hover = null } = {}) {
  ctx.clearRect(0, 0, W, H); ctx.fillStyle = DARK; ctx.fillRect(0, 0, W, H);
  const pts = visible(series, last), geo = { left: LEFT, top: TOP, w: W - LEFT - RIGHT, h: H - TOP - BOTTOM, pts, x0: 0, x1: 1 };
  ctx.font = '10px "Courier New", monospace'; ctx.textBaseline = 'middle';
  const y = (v) => TOP + geo.h * (1 - Math.min(1, Math.max(0, v)));
  // the scale: 0 to 1
  ctx.strokeStyle = '#0f1f17'; ctx.lineWidth = 1; ctx.fillStyle = SMOKE; ctx.textAlign = 'right';
  for (let v = 0; v <= 1.001; v += 0.2) { ctx.beginPath(); ctx.moveTo(LEFT, y(v) + 0.5); ctx.lineTo(W - RIGHT, y(v) + 0.5); ctx.stroke(); ctx.fillText(v.toFixed(1), LEFT - 4, y(v)); }
  if (pts.length < 2) { ctx.textAlign = 'left'; ctx.fillStyle = SMOKE; ctx.fillText('the curve begins after a few windows…', LEFT + 8, TOP + 14); return geo; }
  const x0 = pts[0][0], x1 = pts[pts.length - 1][0] || 1; geo.x0 = x0; geo.x1 = x1;
  const x = (n) => LEFT + (geo.w * (n - x0)) / Math.max(1, x1 - x0);
  // hungry below 0.6 (grey), looking for food below 0.36 (red): the zones she is judged by
  ctx.fillStyle = 'rgba(141,148,140,0.07)'; ctx.fillRect(LEFT, y(THRESH.hungry), geo.w, y(0) - y(THRESH.hungry));
  ctx.fillStyle = 'rgba(224,18,31,0.10)'; ctx.fillRect(LEFT, y(THRESH.looks), geo.w, y(0) - y(THRESH.looks));
  ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
  ctx.strokeStyle = SMOKE; ctx.beginPath(); ctx.moveTo(LEFT, y(THRESH.hungry) + 0.5); ctx.lineTo(W - RIGHT, y(THRESH.hungry) + 0.5); ctx.stroke();
  ctx.strokeStyle = RED; ctx.beginPath(); ctx.moveTo(LEFT, y(THRESH.looks) + 0.5); ctx.lineTo(W - RIGHT, y(THRESH.looks) + 0.5); ctx.stroke(); ctx.setLineDash([]);
  ctx.textAlign = 'left'; ctx.fillStyle = SMOKE; ctx.fillText('hungry below', LEFT + 4, y(THRESH.hungry) - 6); ctx.fillStyle = RED; ctx.fillText('goes looking below', LEFT + 4, y(THRESH.looks) - 6);
  // time axis
  ctx.fillStyle = SMOKE; ctx.textAlign = 'center';
  const step = niceStep(x1 - x0, Math.max(3, Math.floor(geo.w / 110)));
  for (let n = Math.ceil(x0 / step) * step; n <= x1; n += step) { ctx.fillText(timeLabel(n), Math.min(W - 24, Math.max(LEFT + 14, x(n))), H - 7); ctx.fillStyle = '#0f1f17'; ctx.fillRect(x(n), TOP, 1, geo.h); ctx.fillStyle = SMOKE; }
  // things that happened
  const near = [];
  for (const e of events) {
    const m = MARKS[e.type]; if (!m || e.id < x0 || e.id > x1) continue;
    const ex = x(e.id);
    if (e.type === 'tuned') { ctx.strokeStyle = 'rgba(239,230,210,0.5)'; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(ex + 0.5, TOP); ctx.lineTo(ex + 0.5, TOP + geo.h); ctx.stroke(); ctx.setLineDash([]); }
    ctx.fillStyle = m[0]; ctx.textAlign = 'center'; ctx.fillText(m[1], ex, e.type === 'health' ? TOP + 6 : e.type === 'ecstasy' ? TOP + geo.h - 17 : e.type === 'rescue' ? TOP + 18 : e.type === 'dream_asked' ? TOP + 30 : TOP + geo.h - 6);
    near.push([ex, e]);
  }
  geo.marks = near;
  // the extra lines, each against its own scale
  const line = (col, color, top, width, signed = false) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
    let i = 0; for (const r of pts) { const px = x(r[0]), py = y(signed ? ((r[col] || 0) + 1) / 2 : (r[col] || 0) / top); if (i++) ctx.lineTo(px, py); else ctx.moveTo(px, py); } ctx.stroke();
  };
  let legendX = LEFT + geo.w - 4; ctx.textAlign = 'right';
  for (const k of also) {
    const a = ALSO[k]; if (!a) continue;
    const top = a[3] || Math.max(1e-9, ...pts.map((r) => r[a[1]] || 0)) * 1.05;
    line(a[1], a[2], top, 1.2, Boolean(a[4]));
    ctx.fillStyle = a[2]; const label = `${a[0]}${a[3] ? '' : ' (max ' + (top < 10 ? top.toFixed(1) : Math.round(top)) + ')'}`; ctx.fillText(label, legendX, TOP + 8 + 11 * (also.indexOf(k)));
  }
  // her energy, on top: a soft glow under a bright line
  ctx.lineJoin = 'round'; line(COLS.energy, 'rgba(61,255,143,0.22)', 1, 5); line(COLS.energy, GREEN, 1, 1.8);
  ctx.fillStyle = GREEN; ctx.textAlign = 'left'; ctx.fillText('energy', LEFT + 4, TOP + 8);
  const lastP = pts[pts.length - 1]; ctx.fillStyle = CREAM; ctx.beginPath(); ctx.arc(x(lastP[0]), y(lastP[1]), 3, 0, 6.2832); ctx.fill();
  if (hover != null) {
    const p = geo.pts.reduce((b, r) => (Math.abs(r[0] - hover) < Math.abs(b[0] - hover) ? r : b), pts[0]);
    ctx.strokeStyle = 'rgba(239,230,210,0.6)'; ctx.beginPath(); ctx.moveTo(x(p[0]) + 0.5, TOP); ctx.lineTo(x(p[0]) + 0.5, TOP + geo.h); ctx.stroke();
  }
  geo.x = x;
  return geo;
}

// mouse position (css px, relative to the canvas) -> the point under it and what it says
export function pointAt(geo, px) {
  if (!geo || !geo.pts.length || geo.x1 <= geo.x0) return null;
  const n = geo.x0 + ((px - geo.left) / geo.w) * (geo.x1 - geo.x0);
  if (n < geo.x0 - 1 || n > geo.x1 + 1) return null;
  const p = geo.pts.reduce((b, r) => (Math.abs(r[0] - n) < Math.abs(b[0] - n) ? r : b), geo.pts[0]);
  return { n: p[0], energy: p[1], strength: p[2], nodes: p[3], known: p[4], hunger: p[5], rumination: p[6], km: p[7], moodP: p[8], moodPOld: p[9] };
}
export function describePoint(p) {
  return p ? `window ${p.n} (${timeLabel(p.n)} of her time)  ·  energy ${p.energy}  hunger ${p.hunger}  ·  strength ${p.strength}  concepts ${p.nodes}  facts ${p.known}  rumination ${p.rumination}  ·  ${p.km} km from start  ·  mood P ${p.moodP} (learning-progress probe ${p.moodPOld})` : '';
}
