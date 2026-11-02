// Offline test of the dot-matrix garden module (web/dotgarden.js). Run: node scripts/test_dotgarden.mjs
import assert from 'assert';
import fs from 'node:fs';
import { glyphModel, glyphCells, glyphCodes, cellsOfCode, renderGarden, COL } from '../web/dotgarden.js';

const rnd = (() => { let x = 7; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; })();
const nodes = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, w: Array.from({ length: 42 }, () => rnd()), x: Math.cos(i) * 40, y: Math.sin(i) * 25, S: 0.2 + 0.02 * i, heat: i % 4, tone: i % 3 ? 'g' : 'r' }));
const m = glyphModel(nodes);
assert(m.dims.length === 25 && m.dims.slice(0, 10).join() === '0,1,2,3,4,5,6,7,8,9' && m.dims.slice(10).every((d) => d >= 10 && d < 42), 'the glyph reads the ten senses and the fifteen fact dimensions that differ most');
const a = glyphCells(nodes[0].w, m), b = glyphCells(nodes[1].w, m);
assert(a.length === 25 && a.every((v) => v >= 0 && v <= 1) && a.join() !== b.join(), 'two concepts that differ look different');
assert(glyphCells(nodes[0].w, m, true).every((v) => v === 0 || v === 0.9), 'tidy is the crude encoding');
const codes = glyphCodes(nodes); assert(codes.length === 30 && codes.every((c) => c.length === 25 && /^[0-3]+$/.test(c)), 'codes: a character a cell');
assert(cellsOfCode('0123').join() === '0,0.3333333333333333,0.6666666666666666,1', 'and back');

// drawn on a recording context
const calls = []; const ctx = { canvas: {}, drawImage() {}, fillRect: (...x) => calls.push(['rect', ...x]), beginPath() {}, arc: (...x) => calls.push(['arc', ...x]), fill() {}, set fillStyle(v) { calls.push(['style', v]); }, set globalAlpha(v) {} };
const view = { nodes, edges: [{ a: 1, b: 2, age: 0 }, { a: 2, b: 99, age: 0 }], maxAge: 40, winner: 3 };
const r = renderGarden(ctx, 900, 540, view, { pitch: 9 });
assert(r.lw === 100 && r.lh === 60, 'the grid');
const arcs = calls.filter((c) => c[0] === 'arc'), styles = new Set(calls.filter((c) => c[0] === 'style').map((c) => c[1]));
assert(arcs.length > 200 && styles.has(COL.neon) && styles.has(COL.red) && styles.has(COL.cream) && styles.has(COL.edge), 'glyphs, edges (only between nodes that exist), the winner\'s frame');
assert(arcs.every((c) => c[1] >= 0 && c[1] <= 900 && c[2] >= 0 && c[2] <= 540 && Number.isFinite(c[3])), 'all inside the canvas');
calls.length = 0; assert.deepStrictEqual(renderGarden(ctx, 900, 540, { nodes: [], edges: [] }, { pitch: 9 }), { lw: 100, lh: 60 }); assert(calls.filter((c) => c[0] === 'arc').length === 0, 'an empty graph is just the grid');
const calls2 = []; const ctx2 = { ...ctx, canvas: {}, arc: (...x) => calls2.push(x) }; renderGarden(ctx2, 900, 540, { nodes: nodes.map(({ w, ...n }) => n), edges: [] }, { pitch: 9 }); assert(calls2.length > 100, 'a node with no vector still gets a pattern');
// the real replay carries the patterns
const rp = JSON.parse(fs.readFileSync(new URL('../web/replay/body.json', import.meta.url), 'utf8'));
assert(rp.nodes.every((n) => typeof n.g === 'string' && n.g.length === 25), 'the replay file has the glyph of each concept');
console.log('dotgarden: all checks passed');
