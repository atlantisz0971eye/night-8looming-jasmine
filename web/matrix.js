// The memory matrix drawn so it can be read: one column per 10-second window, one row per variable, grouped as the
// chain runs (vision, hearing, appraisal, mood, needs). Colours: green above, red below, black at rest. Pure drawing
// and arithmetic, no network: the page passes a canvas context and the rows from affect.js.
const GREEN = [61, 255, 143], RED = [224, 18, 31], CREAM = [239, 230, 210], DARK = [8, 14, 11];

// kind: feat = a sensed feature (deviation in standard deviations, or the raw value), signed = -1..1, unit = 0..1,
// auto = a quantity scaled to what is on screen
export const ROWS = [
  { group: 'VISION', key: 'luminance_mean', label: 'brightness', kind: 'feat' },
  { group: 'VISION', key: 'luminance_contrast', label: 'contrast', kind: 'feat' },
  { group: 'VISION', key: 'saturation_mean', label: 'saturation', kind: 'feat' },
  { group: 'VISION', key: 'hue_variety', label: 'colour variety', kind: 'feat' },
  { group: 'VISION', key: 'edge_density', label: 'edges (disorder)', kind: 'feat' },
  { group: 'VISION', key: 'frame_change', label: 'frame change', kind: 'feat' },
  { group: 'HEARING', key: 'loudness_rel', label: 'loudness', kind: 'feat' },
  { group: 'HEARING', key: 'centroid_norm', label: 'pitch centre', kind: 'feat' },
  { group: 'HEARING', key: 'flatness', label: 'noisiness', kind: 'feat' },
  { group: 'HEARING', key: 'onset_norm', label: 'onsets', kind: 'feat' },
  { group: 'SURPRISE', key: 'pred_err', label: 'prediction miss', kind: 'auto' },
  { group: 'SURPRISE', key: 'quant', label: 'no concept yet', kind: 'auto' },
  { group: 'SURPRISE', key: 'surprise', label: 'surprise', kind: 'auto' },
  { group: 'LEARNING', key: 'progress', label: 'learning progress', kind: 'signed' },
  { group: 'LEARNING', key: 'nodes', label: 'concepts', kind: 'auto' },
  { group: 'LEARNING', key: 'gain', label: 'facts gained', kind: 'auto' },
  { group: 'LEARNING', key: 'known', label: 'facts known', kind: 'auto' },
  { group: 'LEARNING', key: 'depth', label: 'depth of this place', kind: 'unit' },
  { group: 'LEARNING', key: 'energy', label: 'energy', kind: 'unit' },
  { group: 'LEARNING', key: 'strength', label: 'mean strength', kind: 'unit' },
  { group: 'LEARNING', key: 'recalls', label: 'recalls (total)', kind: 'auto' },
  { group: 'LEARNING', key: 'forgot', label: 'forgotten', kind: 'auto' },
  { group: 'LEARNING', key: 'rumination', label: 'rumination', kind: 'unit' },
  { group: 'AFFECT', key: 'P', label: 'P valence', kind: 'signed' },
  { group: 'AFFECT', key: 'A', label: 'A arousal', kind: 'signed' },
  { group: 'AFFECT', key: 'D', label: 'D dominance', kind: 'signed' },
  { group: 'AFFECT', key: 'hunger', label: 'hunger (low energy)', kind: 'unit' },
  { group: 'AFFECT', key: 'mood_P', label: 'mood P (slow)', kind: 'signed' },
  { group: 'AFFECT', key: 'mood_A', label: 'mood A (slow)', kind: 'signed' },
  { group: 'AFFECT', key: 'mood_D', label: 'mood D (slow)', kind: 'signed' },
];

const clamp = (x, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, x));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

// the number a row shows for one window: features are shown as raw values or as deviations from the baseline
export function valueFor(def, row, mode = 'z') {
  if (def.kind === 'feat') return mode === 'z' ? row['z_' + def.key] : row[def.key];
  return row[def.key];
}

// colour for a value: diverging (green up, red down) or a ramp from black through green to cream
export function colorFor(def, v, mode = 'z', scale = null) {
  if (v == null || Number.isNaN(v)) return rgb(DARK);
  let t, diverging = true;
  if (def.kind === 'feat') { if (mode === 'z') t = clamp(v / 3); else { diverging = false; t = clamp(v, 0, 1); } }
  else if (def.kind === 'signed') t = clamp(v);
  else if (def.kind === 'auto') { diverging = false; const lo = scale ? scale.min : 0, hi = scale ? scale.max : 1; t = clamp(hi > lo ? (v - lo) / (hi - lo) : 0, 0, 1); }
  else { diverging = false; t = clamp(v, 0, 1); }
  if (diverging) {
    const s = Math.abs(t) ** 0.8;
    return rgb(mix(DARK, t >= 0 ? GREEN : RED, s));
  }
  return rgb(t < 0.8 ? mix(DARK, GREEN, t / 0.8) : mix(GREEN, CREAM, (t - 0.8) / 0.2));
}

// which windows are drawn: the last `window` of them, or all, averaged into bins when they outnumber the pixels
export function columnsFor(n, window, maxCols) {
  const count = window === 'all' ? n : Math.min(n, window);
  const start = n - count;
  const bin = Math.max(1, Math.ceil(count / Math.max(1, maxCols)));
  const cols = [];
  for (let i = start; i < n; i += bin) cols.push({ from: i, to: Math.min(n, i + bin) });
  return cols;
}

function avgValue(def, rows, from, to, mode) {
  let s = 0, k = 0;
  for (let i = from; i < to; i++) { const v = valueFor(def, rows[i], mode); if (v != null && !Number.isNaN(v)) { s += v; k++; } }
  return k ? s / k : null;
}

export const LAYOUT = { labelW: 124, topH: 26, axisH: 16, groupGap: 4 };

// Draws the matrix; returns the geometry so the page can turn a mouse position into a window and a row.
export function drawMatrix(ctx, W, H, rows, { window = 120, mode = 'z', pinned = null, hover = null, events = [] } = {}) {
  const { labelW, topH, axisH, groupGap } = LAYOUT;
  ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#030605'; ctx.fillRect(0, 0, W, H);
  const groups = [...new Set(ROWS.map((r) => r.group))];
  const rowH = Math.max(8, Math.floor((H - topH - axisH - groupGap * (groups.length - 1)) / ROWS.length));
  const areaW = W - labelW - 6;
  const cols = columnsFor(rows.length, window, Math.floor(areaW / 2));
  const cw = cols.length ? areaW / cols.length : areaW;
  const geo = { labelW, topH, rowH, cw, cols, rowYs: [], areaW };
  // rows that show a quantity are scaled to the largest and smallest value on screen
  const scales = {};
  for (const def of ROWS) if (def.kind === 'auto') { let lo = Infinity, hi = -Infinity; for (const c of cols) { const v = avgValue(def, rows, c.from, c.to, mode); if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } } scales[def.key] = { min: Number.isFinite(lo) ? lo : 0, max: Number.isFinite(hi) ? hi : 1 }; }
  let y = topH, lastGroup = null;
  ctx.font = (rowH >= 10 ? '10px' : '9px') + ' "Courier New", monospace'; ctx.textBaseline = 'middle';
  ROWS.forEach((def, ri) => {
    if (def.group !== lastGroup) { if (lastGroup) y += groupGap; ctx.fillStyle = '#c4121e'; ctx.fillText(def.group, 4, y + 5); lastGroup = def.group; }
    geo.rowYs.push(y);
    ctx.fillStyle = '#8d948c'; ctx.fillText(def.label, labelW - 4 - ctx.measureText(def.label).width, y + rowH / 2);
    cols.forEach((c, ci) => {
      ctx.fillStyle = colorFor(def, avgValue(def, rows, c.from, c.to, mode), mode, scales[def.key]);
      ctx.fillRect(labelW + ci * cw, y, Math.max(1, cw - (cw > 3 ? 0.6 : 0)), rowH - 1);
    });
    y += rowH;
  });
  // the strip on top: where she was, and what happened to her
  ctx.fillStyle = '#8d948c'; ctx.textBaseline = 'alphabetic';
  let lastPlace = null, lastLabelX = -999;
  cols.forEach((c, ci) => {
    const r = rows[c.from], x = labelW + ci * cw;
    if (r.place !== lastPlace) {
      ctx.fillStyle = '#1b6b45'; ctx.fillRect(x, 14, 1, 10);
      if (x - lastLabelX > 78) { ctx.fillStyle = '#efe6d2'; ctx.fillText(String(r.place || '').slice(0, 13), x + 3, 22); lastLabelX = x; }
      lastPlace = r.place;
    }
  });
  const EV = { forgot: ['#8a0d16', '✕'], told: ['#efe6d2', '▲'], concept: ['#3dff8f', '●'], dream: ['#efe6d2', '◆'], ask: ['#e0121f', '▲'], answered: ['#3dff8f', '●'], denied: ['#8a0d16', '✕'], scout: ['#e0121f', '▶'], tuned: ['#efe6d2', '■'], health: ['#ffd23d', '!'] };
  for (const e of events) {
    const ci = cols.findIndex((c) => rows[c.from] && e.id >= rows[c.from].id && e.id <= rows[Math.min(rows.length, c.to) - 1].id);
    if (ci < 0 || !EV[e.type]) continue;
    ctx.fillStyle = EV[e.type][0]; ctx.fillText(EV[e.type][1], labelW + ci * cw, 10);
  }
  // time axis
  ctx.fillStyle = '#8d948c';
  let lastT = -999;
  cols.forEach((c, ci) => {
    const x = labelW + ci * cw;
    if (x - lastT > 90) { const r = rows[c.from]; ctx.fillText(rowClock(r), x, H - 3); lastT = x; }
  });
  // hover and pinned windows
  const mark = (id, color) => {
    const ci = cols.findIndex((c) => rows[c.from].id <= id && id <= rows[c.to - 1].id);
    if (ci < 0) return;
    ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.strokeRect(labelW + ci * cw - 0.5, topH - 2, Math.max(2, cw) + 1, y - topH + 2);
  };
  if (hover != null) mark(hover, 'rgba(239,230,210,.55)');
  if (pinned != null) mark(pinned, '#efe6d2');
  ctx.fillStyle = '#3dff8f'; ctx.fillRect(labelW + areaW, topH, 2, y - topH); // now
  geo.bottom = y;
  return geo;
}

// the time on a row: the real moment it was collected (UTC); rows from before the real clock fall back to the sped-up one
export function rowClock(r) {
  if (r && Number.isFinite(r.utc)) { const d = new Date(r.utc); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); }
  return clockOf(r ? r.t : 0);
}

export function clockOf(t, hour0 = 17.5) {
  const h = (hour0 + t / 3600) % 24;
  return String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor((h % 1) * 60)).padStart(2, '0');
}

// mouse position (css px, relative to the canvas) -> { row index into ROWS or -1, window row from `rows` }
export function hit(geo, rows, x, y) {
  if (!geo || !geo.cols.length) return null;
  const ci = Math.floor((x - geo.labelW) / geo.cw);
  if (ci < 0 || ci >= geo.cols.length) return null;
  let ri = -1;
  for (let i = 0; i < geo.rowYs.length; i++) if (y >= geo.rowYs[i] && y < geo.rowYs[i] + geo.rowH) { ri = i; break; }
  const c = geo.cols[ci];
  return { col: ci, rowIndex: ri, row: rows[Math.min(c.to, rows.length) - 1] };
}
