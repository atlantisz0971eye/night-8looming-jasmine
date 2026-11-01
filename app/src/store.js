// The one mutable thing the scene reads every frame (so that React does not re-render at 60 fps), and a version counter for what React does need to know.
export const store = {
  mode: 'replay', replay: null, graph: null, version: 0,
  n: 0, playing: true, speed: 120, state: null, params: null, progress: 1, lastRecalls: 0, attention: 0,
  liveUrl: null, live: null,
  cam: { mode: 'off', faces: 0, gaze: { x: 0, y: 0 }, size: 0, light: 0.5, lightRel: 0, motion: 0, model: 'none', feed: false, sent: 0, status: '', visual: null },
};
const listeners = new Set();
export const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const notify = () => { store.version++; listeners.forEach((f) => f()); };
