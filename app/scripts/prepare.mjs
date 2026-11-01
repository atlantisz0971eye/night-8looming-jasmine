// npm run data   copies the replay of a finished run into public/ (made by ../scripts/export_body_replay.mjs)
// npm run models copies MediaPipe's WASM out of node_modules and downloads the face model (about 4 MB) into public/mediapipe, so that the page runs with no network
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const what = process.argv[2];
if (what === 'data') {
  const src = path.join(root, '..', 'web', 'replay', 'body.json'), dst = path.join(root, 'public', 'replay', 'body.json');
  if (!fs.existsSync(src)) { console.error('no ' + src + ': run  node scripts/export_body_replay.mjs  in the project root'); process.exit(1); }
  fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); console.log('copied the replay (' + (fs.statSync(dst).size / 1024).toFixed(0) + ' KB)');
} else if (what === 'models') {
  const wasm = path.join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm'), out = path.join(root, 'public', 'mediapipe');
  fs.mkdirSync(path.join(out, 'wasm'), { recursive: true });
  for (const f of fs.readdirSync(wasm)) fs.copyFileSync(path.join(wasm, f), path.join(out, 'wasm', f));
  console.log('copied MediaPipe WASM (' + fs.readdirSync(path.join(out, 'wasm')).length + ' files)');
  const model = path.join(out, 'face_landmarker.task');
  if (fs.existsSync(model)) console.log('the face model is there (' + (fs.statSync(model).size / 1e6).toFixed(1) + ' MB)');
  else { console.log('downloading ' + MODEL_URL); const r = await fetch(MODEL_URL); if (!r.ok) { console.error('download failed: ' + r.status); process.exit(1); } fs.writeFileSync(model, Buffer.from(await r.arrayBuffer())); console.log('the face model: ' + (fs.statSync(model).size / 1e6).toFixed(1) + ' MB'); }
} else { console.error('usage: node scripts/prepare.mjs data|models'); process.exit(1); }
