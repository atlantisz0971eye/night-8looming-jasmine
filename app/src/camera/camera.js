// The audience, as a gaze. The Mac's camera is read in the page: where the faces are (MediaPipe's face landmarker) and nothing else: no picture is kept or sent,
// and the room's light is not used (for now). The eye turns towards the nearest face. A fake camera (the mouse for the face) lets it be tried with no camera.
import { store, notify } from '../store.js';

let video = null, stream = null, running = false, landmarker = null, lastFace = 0, fakeCleanup = null;

async function loadLandmarker() {
  try {
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
    const base = store.opts.mediapipeBase, files = await FilesetResolver.forVisionTasks(base + '/wasm');
    const make = (delegate) => FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: base + '/face_landmarker.task', delegate }, runningMode: 'VIDEO', numFaces: 4 });
    try { landmarker = await make('GPU'); } catch { landmarker = await make('CPU'); }   // the GPU delegate where there is one, else the CPU
    store.cam.model = 'ready';
  } catch (e) { landmarker = null; store.cam.model = 'missing'; store.cam.status = 'face model not loaded (' + String(e.message || e).slice(0, 80) + '): run  npm run models'; }
  notify();
}

function readFaces(now) {
  if (!landmarker || now - lastFace < 66 || !video || video.readyState < 2) return;
  lastFace = now;
  const res = landmarker.detectForVideo(video, now), c = store.cam, faces = (res.faceLandmarks || []).map((lm) => {
    let x0 = 1, x1 = 0; for (const p of lm) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); }
    const nose = lm[1]; return { x: nose.x, y: nose.y, size: x1 - x0 };
  });
  c.faces = faces.length;
  // raw frame: a person on the audience's left is on the image's right; the eye should look to the screen's left, so x is mirrored; y up is up
  if (faces.length) { const f = faces.reduce((a, b) => (b.size > a.size ? b : a)); c.size = f.size; const gx = -(f.x - 0.5) * 2, gy = -(f.y - 0.5) * 2; c.gaze.x += (gx - c.gaze.x) * 0.35; c.gaze.y += (gy - c.gaze.y) * 0.35; }
  else { c.gaze.x *= 0.96; c.gaze.y *= 0.96; c.size = 0; }
}
function loop() { if (!running) return; readFaces(performance.now()); requestAnimationFrame(loop); }

export async function startCamera() {
  stopCamera();
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false }); }
  catch (e) { store.cam.status = 'no camera: ' + (e.message || e); store.cam.mode = 'off'; notify(); return; }
  video = document.createElement('video'); video.playsInline = true; video.muted = true; video.srcObject = stream; await video.play();
  store.cam.mode = 'camera'; store.cam.status = ''; running = true; notify(); await loadLandmarker(); loop();
}

export function startFake() {
  stopCamera(); const c = store.cam; c.mode = 'fake'; c.status = 'a fake camera: the mouse is the face'; c.model = 'none';
  const onMove = (e) => { c.faces = 1; c.size = 0.3; c.gaze.x += (-(e.clientX / innerWidth - 0.5) * 2 - c.gaze.x) * 0.5; c.gaze.y += (-(e.clientY / innerHeight - 0.5) * 2 - c.gaze.y) * 0.5; };
  const onLeave = () => { c.faces = 0; };
  addEventListener('mousemove', onMove); document.addEventListener('mouseleave', onLeave); fakeCleanup = () => { removeEventListener('mousemove', onMove); document.removeEventListener('mouseleave', onLeave); };
  notify();
}

export function stopCamera() {
  running = false; if (fakeCleanup) { fakeCleanup(); fakeCleanup = null; }
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  video = null; if (landmarker) { try { landmarker.close(); } catch { /* gone */ } landmarker = null; }
  const c = store.cam; c.mode = 'off'; c.faces = 0; c.gaze.x = 0; c.gaze.y = 0; c.size = 0; notify();
}
