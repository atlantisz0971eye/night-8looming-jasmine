// The phone's own gyroscope turns the camera, when the page runs on the phone itself (the page of the exhibition, opened on a phone): where it points, the camera looks from.
// iOS asks for permission, and only after a tap; the page must be on https (or localhost). Nothing leaves the phone: three angles, read here. The first reading is the front; R (or recentre) makes the next one the front.
import { store, notify } from './store.js';

let handler = null, timer = null;
export const gyroSupported = () => typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;

export async function startGyro() {
  stopGyro(); const o = store.orient;
  if (!gyroSupported()) { o.status = 'no gyroscope on this device'; notify(); return false; }
  try {
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      const r = await DeviceOrientationEvent.requestPermission();
      if (r !== 'granted') { o.status = 'the gyroscope was not allowed (Settings > Safari > Motion & Orientation Access)'; notify(); return false; }
    }
  } catch (e) { o.status = 'the gyroscope could not start: ' + (e.message || e); notify(); return false; }
  let got = false;
  handler = (e) => {
    if (e.alpha === null || e.alpha === undefined || e.beta === null) return;
    got = true; o.alpha = e.alpha; o.beta = e.beta; o.gamma = e.gamma; o.at = performance.now(); o.active = true; o.status = 'phone gyroscope';
  };
  addEventListener('deviceorientation', handler);
  // a desk computer has the event but sends none
  timer = setTimeout(() => { if (!got) { o.status = 'no gyroscope readings (a computer has none)'; o.active = false; notify(); } }, 1800);
  o.a0 = null; o.status = 'waiting for the gyroscope...'; notify(); return true;
}

export function stopGyro() {
  if (handler) removeEventListener('deviceorientation', handler); handler = null; if (timer) clearTimeout(timer); timer = null;
  const o = store.orient; o.active = false; o.a0 = null; o.status = ''; notify();
}
export const recentre = () => { store.orient.a0 = null; };
