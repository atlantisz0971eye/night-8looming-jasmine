// Her data: a replay of a finished run, or the live mind. Both end as store.graph (rooms and corridors) and store.state (what she is now).
import { stateAt, bodyParams } from '@yas/body.js';
import { glyphModel, glyphCells, cellsOfCode } from '@yas/dotgarden.js';
import { store, notify } from './store.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export async function loadReplay(url = './replay/body.json') {
  const r = await (await fetch(url)).json();
  store.mode = 'replay'; store.replay = r;
  store.graph = { nodes: r.nodes.map((n) => ({ ...n, cells: n.g ? cellsOfCode(n.g) : null })), edges: r.edges };
  notify();
}

let pollTimer = null;
export function startLive(base) {
  store.mode = 'live'; store.liveUrl = base.replace(/\/$/, '');
  const getState = async () => {
    try {
      const s = await (await fetch(store.liveUrl + '/state')).json(), l = s.last || {};
      store.live = { n: s.n, energy: l.energy, hunger: l.hunger, frus: l.frus, buff: l.buff, P: l.P, A: l.A, D: l.D, moodP: (l.mood || {}).P, recalls: (s.stats || {}).recalls, place: s.placeName, pos: s.pos, travelling: s.travelling };
      store.liveError = '';
    } catch (e) { store.liveError = 'no mind at ' + store.liveUrl; }
  };
  const getGraph = async () => {
    try {
      const g = await (await fetch(store.liveUrl + '/graph.json')).json(), nodes = g.nodes, mx = Math.max(1, ...nodes.map((x) => x.born));
      const gm = nodes.length ? glyphModel(nodes) : null;
      const sig = nodes.length + ':' + g.edges.length;
      if (!store.graph || store.graph.sig !== sig) {
        store.graph = { sig, nodes: nodes.map((n) => ({ id: n.id, t: clamp(n.born / mx, 0, 1), S: n.S, tone: n.tone, label: n.label, x: n.pos.x, y: n.pos.y, cells: glyphCells(n.w, gm) })), edges: g.edges.map((e) => [e.a, e.b, e.age]) };
        // body.js lays the building out from x, y in -1..1: bring the live positions into that
        const xs = store.graph.nodes.map((n) => n.x), ys = store.graph.nodes.map((n) => n.y), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, sc = Math.max(1e-9, ...store.graph.nodes.map((n) => Math.hypot(n.x - cx, n.y - cy)));
        for (const n of store.graph.nodes) { n.x = (n.x - cx) / sc; n.y = (n.y - cy) / sc; }
        notify();
      }
    } catch { /* the next poll */ }
  };
  getState(); getGraph(); clearInterval(pollTimer);
  pollTimer = setInterval(getState, 1500); setInterval(getGraph, 4000);
}

// every frame: where she is in the replay (or the live state), and what the flesh does about it, with what the audience brings
export function tick(dt) {
  let s = null;
  if (store.mode === 'replay' && store.replay) {
    if (store.playing) { store.n += dt * store.speed; if (store.n > store.replay.meta.windows) store.n = 0; }
    s = stateAt(store.replay, store.n); store.progress = store.n / store.replay.meta.windows;
  } else if (store.mode === 'live' && store.live) { s = store.live; store.progress = 1; store.n = s.n; }
  store.state = s; if (!s) return;
  const p = bodyParams(s), c = store.cam, active = c.mode !== 'off';
  store.attention += ((active && c.faces > 0 ? 1 : 0) - store.attention) * Math.min(1, dt * 2);
  // the pupil's light reflex: a brighter room closes it (chosen: the audience's light and presence reach the body here, and the mind through the sensor)
  if (active) p.pupil = clamp(p.pupil * (1.25 - 0.8 * c.light), 0.2, 0.9);
  store.params = p;
}
