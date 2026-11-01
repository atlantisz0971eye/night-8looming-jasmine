// The body inside another page (the Quiet Garden): mountBody(container, { getView, background, mediapipeBase, orientUrl, orbitDom }).
//   getView: () => her view, the page's own (nodes with pos, S, tone, born; edges; last; stats)
//   background: the page's own dot canvas, used as the background texture
//   orientUrl: the mind's address, to read a phone's orientation from (GET /orient)
import React from 'react';
import { createRoot } from 'react-dom/client';
import BodyApp from './BodyApp.jsx';
import { store } from './store.js';
import { orientPoll } from './bridge.js';
import { startCamera, startFake, stopCamera } from './camera/camera.js';
import { startGyro, stopGyro, recentre, gyroSupported } from './gyro.js';
import css from './style.css?inline';
let styled = false;

export function mountBody(container, { getView, background = null, mediapipeBase = './body-app/mediapipe', orientUrl = null, orbitDom = null, gyroFlip = false } = {}) {
  store.getView = getView; store.background = background; store.opts.mediapipeBase = mediapipeBase; store.orient.flip = gyroFlip;
  if (!styled) { const st = document.createElement('style'); st.textContent = css.replace(/html, body, #root \{[^}]*\}/, ''); document.head.appendChild(st); styled = true; }
  container.classList.add('yasmine-body');
  Object.defineProperty(window, '__fleshOrbit', { get: () => store.orbit, configurable: true });   // the page's own panning and zooming step aside while the body is being orbited
  const root = createRoot(container); root.render(<BodyApp compact orbitDom={orbitDom || undefined} />);
  const stopOrient = orientUrl ? orientPoll(orientUrl) : () => {};
  return {
    unmount() { stopOrient(); stopCamera(); root.unmount(); container.classList.remove('yasmine-body'); },
    setOrbit(on) { store.orbit = on; }, startCamera, startFake, stopCamera, startGyro, stopGyro, recentre, gyroSupported, store,
    setOrientation(o) { Object.assign(store.orient, o, { at: performance.now(), active: true }); },
  };
}
