// The audience, as numbers. The camera is read in the page: where the faces are (MediaPipe's face landmarker) and where each person's arms point (its pose landmarker), and nothing else:
// no picture is kept or sent, and the room's light is not used. The eyes turn towards the faces, one eye for each; the arms of the flesh follow the arms of the people (web/mimic.js).
// A fake camera (the mouse for the face and an arm, keys 1 2 3 for how many people) lets it be tried with no camera.
import { store, notify } from '../store.js';
import { peopleFromPose, gazesFromFaces, fakePeople } from '@yas/mimic.js';

let video = null, stream = null, running = false, landmarker = null, poser = null, lastFace = 0, lastPose = 0, fakeCleanup = null;

async function loadLandmarker() {
  try {
    const { FaceLandmarker, PoseLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
    const base = store.opts.mediapipeBase, files = await FilesetResolver.forVisionTasks(base + '/wasm');
    const make = (delegate) => FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: base + '/face_landmarker.task', delegate }, runningMode: 'VIDEO', numFaces: 4 });
    try { landmarker = await make('GPU'); } catch { landmarker = await make('CPU'); }   // the GPU delegate where there is one, else the CPU
    store.cam.model = 'ready';
    // the pose model is a second file; without it the faces still work and the arms rest
    try {
      const mkPose = (delegate) => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: base + '/pose_landmarker_lite.task', delegate }, runningMode: 'VIDEO', numPoses: 3 });
      try { poser = await mkPose('GPU'); } catch { poser = await mkPose('CPU'); }
      store.cam.pose = 'ready';
    } catch (e) { poser = null; store.cam.pose = 'missing'; store.cam.status = 'pose model not loaded: the arms stay at rest (' + String(e.message || e).slice(0, 60) + ')'; }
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
  c.faces = faces.length; c.list = gazesFromFaces(faces);
  // raw frame: a person on the audience's left is on the image's right; the eye should look to the screen's left, so x is mirrored; y up is up
  if (faces.length) { const f = faces.reduce((a, b) => (b.size > a.size ? b : a)); c.size = f.size; const gx = -(f.x - 0.5) * 2, gy = -(f.y - 0.5) * 2; c.gaze.x += (gx - c.gaze.x) * 0.35; c.gaze.y += (gy - c.gaze.y) * 0.35; }
  else { c.gaze.x *= 0.96; c.gaze.y *= 0.96; c.size = 0; }
  // the arms, a little less often than the faces
  if (poser && now - lastPose > 90) {
    lastPose = now;
    try { const pr = poser.detectForVideo(video, now); c.people = peopleFromPose(pr.landmarks || [], { aspect: (video.videoWidth || 4) / (video.videoHeight || 3) }); } catch { c.people = []; }
  }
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
  stopCamera(); const c = store.cam; c.mode = 'fake'; c.status = 'a fake camera: the mouse is a face and an arm; keys 1 2 3 are how many people'; c.model = 'none'; c.pose = 'none'; c.fakeN = c.fakeN || 1;
  let mouse = { x: 0.5, y: 0.5 }, inside = true;
  const apply = () => {
    const n = inside ? c.fakeN : 0; c.faces = n; c.size = n ? 0.3 : 0; c.people = fakePeople(n, mouse);
    c.list = Array.from({ length: n }, (_, i) => ({ gx: ((i + 1) / (n + 1) - 0.5) * 2 + (mouse.x - 0.5) * 0.3, gy: -(mouse.y - 0.5) * 2, size: 0.3 })).sort((a, b) => a.gx - b.gx);
  };
  const onMove = (e) => { inside = true; mouse = { x: e.clientX / innerWidth, y: e.clientY / innerHeight }; c.gaze.x += (-(mouse.x - 0.5) * 2 - c.gaze.x) * 0.5; c.gaze.y += (-(mouse.y - 0.5) * 2 - c.gaze.y) * 0.5; apply(); };
  const onLeave = () => { inside = false; apply(); };
  const onKey = (e) => { if (e.key === '1' || e.key === '2' || e.key === '3') { c.fakeN = Number(e.key); apply(); } };
  addEventListener('mousemove', onMove); addEventListener('keydown', onKey); document.addEventListener('mouseleave', onLeave);
  fakeCleanup = () => { removeEventListener('mousemove', onMove); removeEventListener('keydown', onKey); document.removeEventListener('mouseleave', onLeave); };
  apply(); notify();
}

export function stopCamera() {
  running = false; if (fakeCleanup) { fakeCleanup(); fakeCleanup = null; }
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  video = null; if (landmarker) { try { landmarker.close(); } catch { /* gone */ } landmarker = null; } if (poser) { try { poser.close(); } catch { /* gone */ } poser = null; }
  const c = store.cam; c.mode = 'off'; c.faces = 0; c.list = []; c.people = []; c.pose = 'none'; c.gaze.x = 0; c.gaze.y = 0; c.size = 0; notify();
}
