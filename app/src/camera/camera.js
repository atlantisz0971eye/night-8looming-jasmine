// The audience, as numbers. The Mac's camera is read in the page: where the faces are (MediaPipe's face landmarker), how bright the room is and how much moves
// (the visual features of the sensor protocol, web/camfeatures.js). Nothing is kept or sent as a picture. Two things are done with the numbers:
//   - drawn at once: the eye turns towards the nearest face, the pupil closes in a bright room (store.cam, read by the scene);
//   - given to her, if the audience-feed switch is on: the six visual features go to the mind (POST /sense, partial: no microphone) as her sense, so the light
//     of the room reaches her through her own laws (and, with --laws ambient=1, her pleasure).
// A fake camera (the mouse for the face, a slider for the light) lets all of it be tried with no camera.
import { frameFeatures, senseBody } from '@yas/camfeatures.js';
import { store, notify } from '../store.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
let video = null, stream = null, running = false, landmarker = null, small = null, sctx = null, prevGrey = null, baseLight = null, lastFeat = 0, lastFace = 0, sendTimer = null, fakeCleanup = null;

async function loadLandmarker() {
  try {
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
    const make = (delegate) => FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: './mediapipe/face_landmarker.task', delegate }, runningMode: 'VIDEO', numFaces: 4 });
    try { landmarker = await make('GPU'); } catch { landmarker = await make('CPU'); }   // the GPU delegate where there is one, else the CPU
    store.cam.model = 'ready';
  } catch (e) { landmarker = null; store.cam.model = 'missing'; store.cam.status = 'face model not loaded (' + String(e.message || e).slice(0, 80) + '): run  npm run models'; }
  notify();
}

function readLight(now) {
  if (now - lastFeat < 100 || !video || video.readyState < 2) return;
  lastFeat = now;
  if (!small) { small = document.createElement('canvas'); small.width = 64; small.height = 48; sctx = small.getContext('2d', { willReadFrequently: true }); }
  sctx.drawImage(video, 0, 0, 64, 48);
  const f = frameFeatures(sctx.getImageData(0, 0, 64, 48).data, 64, 48, prevGrey); prevGrey = f.grey;
  const c = store.cam, lum = f.features.luminance_mean;
  baseLight = baseLight === null ? lum : baseLight + (lum - baseLight) * 0.01;   // what has been usual in this room
  c.light = lum; c.lightRel = clamp((lum - baseLight) / 0.15, -1, 1); c.motion = f.features.frame_change; c.visual = f;
}

function readFaces(now) {
  if (!landmarker || now - lastFace < 66 || !video || video.readyState < 2) return;
  lastFace = now;
  const res = landmarker.detectForVideo(video, now), c = store.cam, faces = (res.faceLandmarks || []).map((lm) => {
    let x0 = 1, x1 = 0, y0 = 1, y1 = 0; for (const p of lm) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const nose = lm[1]; return { x: nose.x, y: nose.y, size: x1 - x0 };
  });
  c.faces = faces.length;
  if (faces.length) { const f = faces.reduce((a, b) => (b.size > a.size ? b : a)); c.size = f.size; const gx = -(f.x - 0.5) * 2, gy = -(f.y - 0.5) * 2; c.gaze.x += (gx - c.gaze.x) * 0.35; c.gaze.y += (gy - c.gaze.y) * 0.35; }
  else { c.gaze.x *= 0.96; c.gaze.y *= 0.96; c.size = 0; }
}

function loop() { if (!running) return; const now = performance.now(); readLight(now); readFaces(now); requestAnimationFrame(loop); }

export async function startCamera() {
  stopCamera();
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
  } catch (e) { store.cam.status = 'no camera: ' + (e.message || e); store.cam.mode = 'off'; notify(); return; }
  video = document.createElement('video'); video.playsInline = true; video.muted = true; video.srcObject = stream; await video.play();
  store.cam.mode = 'camera'; store.cam.status = ''; running = true; notify(); await loadLandmarker(); loop(); setFeed(store.cam.feed);
}

export function startFake() {
  stopCamera(); const c = store.cam; c.mode = 'fake'; c.status = 'a fake camera: the mouse is the face, the slider the light'; c.light = 0.5; c.model = 'none';
  const onMove = (e) => { c.faces = 1; c.size = 0.3; c.gaze.x += (-(e.clientX / innerWidth - 0.5) * 2 - c.gaze.x) * 0.5; c.gaze.y += (-(e.clientY / innerHeight - 0.5) * 2 - c.gaze.y) * 0.5; };
  const onLeave = () => { c.faces = 0; };
  addEventListener('mousemove', onMove); document.addEventListener('mouseleave', onLeave); fakeCleanup = () => { removeEventListener('mousemove', onMove); document.removeEventListener('mouseleave', onLeave); };
  baseLight = null; running = true;
  const t = setInterval(() => { if (c.mode !== 'fake') return clearInterval(t); baseLight = baseLight === null ? c.light : baseLight + (c.light - baseLight) * 0.01; c.lightRel = clamp((c.light - baseLight) / 0.15, -1, 1); c.visual = { features: { luminance_mean: c.light, luminance_contrast: 0.3, saturation_mean: 0.3, hue_variety: 0.5, edge_density: 0.3, frame_change: c.motion }, hue_dominant: 30 }; }, 100);
  notify(); setFeed(c.feed);
}
export function setFakeLight(v) { store.cam.light = v; }

export function stopCamera() {
  running = false; if (fakeCleanup) { fakeCleanup(); fakeCleanup = null; }
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  video = null; if (landmarker) { try { landmarker.close(); } catch { /* gone */ } landmarker = null; }
  const c = store.cam; c.mode = 'off'; c.faces = 0; c.gaze.x = 0; c.gaze.y = 0; c.size = 0; c.visual = null; prevGrey = null; baseLight = null; setFeed(false); notify();
}

// give her the room: the visual features, once a second (her pace, so that the queue of windows does not grow), as a partial sensor window
export function setFeed(on) {
  store.cam.feed = on; clearInterval(sendTimer); sendTimer = null;
  if (!on || store.cam.mode === 'off' || !store.liveUrl) { notify(); return; }
  fetch(store.liveUrl + '/control', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: 'mixed' }) }).catch(() => {});
  sendTimer = setInterval(async () => {
    const v = store.cam.visual; if (!v) return;
    try { const r = await fetch(store.liveUrl + '/sense', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(senseBody(v, 'webcam')) }); if (r.ok) store.cam.sent++; else store.cam.status = 'the mind refused a window: ' + r.status; } catch { store.cam.status = 'cannot reach the mind'; }
  }, 1000);
  notify();
}
