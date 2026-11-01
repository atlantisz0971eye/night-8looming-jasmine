// Every frame: her view into the living body, and her state into what the flesh does (smoothed, so that nothing the mind does in a moment makes it twitch).
import { bodyParams } from '@yas/body.js';
import { smoothParams } from '@yas/bodymodel.js';
import { figureOf } from '@yas/human.js';
import { store } from './store.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const TAU = { tint: 1.5, thin: 2.5, edges: 2.5, static: 1.5, tremor: 1.5, breath: 3, breathDepth: 3, pupil: 0.6, lid: 1.0, light: 1.2, bloom: 0.4, colour: 1.5 };

let pFast = 0;   // her pleasure of the last minute or two (about 25 s of the page's time, a few windows at the usual pace): what the figure follows
export function tick(dt) {
  const v = store.getView && store.getView(); if (!v) return;
  store.model.update(v, dt);
  const l = v.last || {}, rows = v.rows || [], last = rows.length ? rows[rows.length - 1] : null;
  const s = { n: v.n, energy: l.energy, hunger: l.hunger, frus: l.frus ?? 0, buff: l.buff ?? 0, P: l.P, A: l.A, D: l.D, moodP: (l.mood || {}).P ?? 0, recalls: (v.stats && v.stats.recalls) ?? (last ? last.recalls : 0) };
  if (!Number.isFinite(s.energy)) return;
  store.state = s;
  store.model.setAudience(store.cam.people, store.cam.faces);
  pFast += ((Number.isFinite(s.P) ? s.P : 0) - pFast) * (1 - Math.exp(-dt / 25));
  store.model.setFigure({ ...figureOf({ P: pFast, frus: s.frus, energy: s.energy, hunger: s.hunger }), speed: v.speed ?? (v.cfg && v.cfg.pace) ?? 1.4, ...(store.force || {}) });   // store.force: for trying the figure by hand
  const p = bodyParams(s), c = store.cam;
  p.tremor = Math.min(0.6, p.tremor > 0.5 ? (p.tremor - 0.5) * 2 * (0.4 + 0.6 * p.static) : 0.15 * p.static);
  store.params = smoothParams(store.params, p, dt, TAU);
  store.attention += ((c.mode !== 'off' && c.faces > 0 ? 1 : 0) - store.attention) * Math.min(1, dt * 2);
}
