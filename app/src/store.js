// What the scene reads every frame, outside React (so that nothing re-renders at 60 fps): her view, the living body, what the flesh does, the audience, the phone.
import { BodyModel } from '@yas/bodymodel.js';

export const store = {
  opts: { mediapipeBase: './mediapipe' },
  getView: null,                      // () => her view (nodes, edges, last, stats): the garden's own view when embedded, the daemon's when on its own
  model: new BodyModel(), state: null, params: null, attention: 0, lastRecalls: 0, error: '',
  background: null,                   // the garden's own canvas, when embedded: drawn as the background texture
  cam: { mode: 'off', faces: 0, gaze: { x: 0, y: 0 }, size: 0, model: 'none', pose: 'none', status: '', list: [], people: [], fakeN: 1 },   // list: each face's gaze; people: each person's arms (web/mimic.js): numbers only, no picture
  orient: { active: false, alpha: 0, beta: 90, gamma: 0, a0: null, flip: false, at: 0, status: '' },
  orbit: false, version: 0, force: null,
};
const listeners = new Set();
export const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const notify = () => { store.version++; listeners.forEach((f) => f()); };
