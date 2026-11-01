// The garden's dots, as a module: how a concept is drawn as a glyph of 25 dots (its own vector read out), and how a whole graph is drawn in dots on a canvas.
// The glyph encoding is the one web/garden.js uses (glyphModel, glyphCells); garden.js imports them from here, so a glyph looks the same on both pages.
// A view is { nodes: [{ id, x, y, S, heat, tone, cells? | w? }], edges: [{ a, b, age }], maxAge, winner }; positions in any units.

export const COL = { neon: '#3dff8f', red: '#e0121f', cream: '#efe6d2', smoke: '#8d948c', edge: '#1b9a6b' };

// The pattern in a concept's glyph is its own vector read out: 25 cells, the ten sensed features first (two rows), then the fifteen fact dimensions that
// differ most between concepts (three rows). A cell is brighter the further that dimension is above the average concept and dark when below it.
export function glyphModel(nodes) {
  const dim = nodes[0] && nodes[0].w ? nodes[0].w.length : 42, n = Math.max(1, nodes.length);
  const mean = new Float64Array(dim), sd = new Float64Array(dim);
  for (const nd of nodes) for (let i = 0; i < dim; i++) mean[i] += nd.w[i] / n;
  for (const nd of nodes) for (let i = 0; i < dim; i++) sd[i] += (nd.w[i] - mean[i]) ** 2 / n;
  for (let i = 0; i < dim; i++) sd[i] = Math.sqrt(sd[i]);
  const facts = [...Array(Math.max(0, dim - 10)).keys()].map((i) => i + 10).sort((a, b) => sd[b] - sd[a]).slice(0, 15).sort((a, b) => a - b);
  return { mean, sd, dims: [...Array(Math.min(10, dim)).keys(), ...facts] };
}
// 25 brightnesses, 0..1 (0 = dark). tidy keeps the earlier, cruder encoding whose regular squares look good on a wall.
export function glyphCells(w, m, tidy = false) {
  if (tidy) return Array.from({ length: 25 }, (_, i) => { const k = (i * 7 + 3) % w.length; return w[k] > m.mean[k] + 0.002 ? 0.9 : 0; });
  return Array.from({ length: 25 }, (_, i) => { const k = m.dims[i]; if (k === undefined) return 0; const z = (w[k] - m.mean[k]) / (m.sd[k] + 0.02); return Math.min(1, Math.max(0, (z + 1) / 2.6)); });
}
// the cells of every node, as a short string each ('0' to '3' a cell) for files that cannot carry the vectors
export function glyphCodes(nodes) { const m = glyphModel(nodes); return nodes.map((nd) => glyphCells(nd.w, m).map((v) => (v > 0.18 ? Math.min(3, Math.round(v * 3)) : 0)).join('')); }
export const cellsOfCode = (code) => [...String(code || '')].map((c) => (Number(c) || 0) / 3);
// a plausible pattern for a node that has neither: stable per id
function fallbackCells(id) { let x = (Math.imul(id + 1, 2654435761) >>> 0); return Array.from({ length: 25 }, () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296 > 0.55 ? 0.6 + 0.4 * ((x >>> 8) / 16777216) : 0; }); }

const bgCache = new WeakMap();
// Draws the view as dots on ctx (W x H device pixels), pitch pixels apart. time: seconds, for the winner's frame to blink. Returns { lw, lh }.
export function renderGarden(ctx, W, H, view, { pitch = 9, time = 0, margin = 0.08 } = {}) {
  const lw = Math.max(20, Math.floor(W / pitch)), lh = Math.max(20, Math.floor(H / pitch)), canvas = ctx.canvas;
  // the dim grid behind everything, drawn once per size
  let bg = canvas && bgCache.get(canvas);
  if (!bg || bg.w !== W || bg.h !== H || bg.p !== pitch) {
    const c = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (c) { c.width = W; c.height = H; const b = c.getContext('2d'); b.fillStyle = '#020403'; b.fillRect(0, 0, W, H); b.fillStyle = '#0a1a10'; for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) { b.beginPath(); b.arc((x + 0.5) * pitch, (y + 0.5) * pitch, pitch * 0.14, 0, 6.2832); b.fill(); } }
    bg = { w: W, h: H, p: pitch, c }; if (canvas) bgCache.set(canvas, bg);
  }
  if (bg.c) ctx.drawImage(bg.c, 0, 0); else { ctx.fillStyle = '#020403'; ctx.fillRect(0, 0, W, H); }
  const nodes = view.nodes || []; if (!nodes.length) return { lw, lh };
  const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min((lw * (1 - 2 * margin)) / Math.max(1e-9, x1 - x0), (lh * (1 - 2 * margin)) / Math.max(1e-9, y1 - y0)), cx = lw / 2, cy = lh / 2, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const sx = (n) => (n.x - mx) * k + cx, sy = (n) => (n.y - my) * k + cy, byId = new Map(nodes.map((n) => [n.id, n]));
  const put = (x, y, col, a = 1) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= lw || y >= lh) return; ctx.globalAlpha = Math.min(1, a); ctx.fillStyle = col; ctx.beginPath(); ctx.arc((x + 0.5) * pitch, (y + 0.5) * pitch, pitch * (0.26 + 0.2 * Math.min(1, a)), 0, 6.2832); ctx.fill(); };
  for (const e of view.edges || []) {
    const A = byId.get(e.a), B = byId.get(e.b); if (!A || !B) continue;
    const ax = sx(A), ay = sy(A), bx = sx(B), by = sy(B), len = Math.hypot(bx - ax, by - ay), a = 0.18 + 0.5 * (1 - (e.age || 0) / (view.maxAge || 40));
    for (let i = 3; i < len - 3; i += 2) put(ax + ((bx - ax) * i) / len, ay + ((by - ay) * i) / len, COL.edge, a);
  }
  const gm = nodes.some((n) => n.w) ? glyphModel(nodes.filter((n) => n.w)) : null;
  for (const n of nodes) {
    const x = sx(n), y = sy(n), c = n.tone === 'r' ? COL.red : COL.neon, active = n.id === view.winner, S = n.S ?? 0.5;
    const bright = 0.35 + 0.65 * Math.min(1, S) + Math.min(0.25, (n.heat || 0) * 0.05);
    const cells = n.cells || (n.w && gm ? glyphCells(n.w, gm) : fallbackCells(n.id));
    cells.forEach((v, i) => { if (v > 0.18) put(x - 2 + (i % 5), y - 2 + Math.floor(i / 5), c, Math.min(1, (active ? 1 : bright) * (0.3 + 0.7 * v))); });
    put(x, y, COL.cream, Math.min(0.9, 0.2 + 0.5 * S));
    if (active) for (let q = -4; q <= 4; q++) { const a = 0.5 + 0.4 * Math.sin(time * 5); put(x + q, y - 4, COL.cream, a); put(x + q, y + 4, COL.cream, a); put(x - 4, y + q, COL.cream, a); put(x + 4, y + q, COL.cream, a); }
  }
  ctx.globalAlpha = 1;
  return { lw, lh };
}
