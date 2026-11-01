import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { store } from '../store.js';
import { eyeMaterial, HEIGHT } from './materials.js';

// The eyes over her head. There is one when nobody is there, and one more for each face the camera sees: a new eye buds from the nearest, pinching, and when a face goes an eye is taken back
// into its neighbour (web/mimic.js EyeSwarm, which the body model keeps). The eyes float side by side, left to right as the faces are in the mirror, each turned to its own face.
// Also tells the body model where the camera is, so that the figure can face the people.
const MAX = 6, UNIT = 1.75;
const right = new THREE.Vector3(), up = new THREE.Vector3(), dir = new THREE.Vector3(), tgt = new THREE.Vector3(), pos = new THREE.Vector3();
export default function Eye() {
  const refs = useRef([]), gaze = useRef(new Map()), y = useRef(HEIGHT * 0.3 + 2.8);
  useFrame(({ camera, clock }, dt) => {
    const model = store.model; model.viewYaw = Math.atan2(camera.position.x, camera.position.z);
    y.current += ((model.topY || HEIGHT * 0.3) + 2.8 - y.current) * Math.min(1, dt * 2);
    right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
    const t = clock.elapsedTime, eyes = [...model.eyes.eyes].sort((a, b) => a.x - b.x || a.id - b.id), faces = store.cam.list || [], live = eyes.filter((e) => e.state !== 'out');
    refs.current.forEach((m, i) => {
      if (!m) return; const e = eyes[i]; if (!e) { m.visible = false; return; }
      m.visible = e.scale > 0.01;
      const k = Math.max(0, live.indexOf(e)), f = live.length === faces.length ? faces[k] : live.length === 1 && faces.length ? { gx: store.cam.gaze.x, gy: store.cam.gaze.y } : null;
      let g = gaze.current.get(e.id); if (!g) { g = { x: 0, y: 0 }; gaze.current.set(e.id, g); }
      g.x += ((f ? f.gx : 0) - g.x) * Math.min(1, dt * 6); g.y += ((f ? f.gy : 0) - g.y) * Math.min(1, dt * 6);
      // floating: each drifts a little in height and depth, on its own slow time
      pos.set(0, y.current + 0.3 * Math.sin(t * 0.7 + e.id * 1.9), 0).addScaledVector(right, e.x * UNIT).addScaledVector(dir.copy(camera.position).setY(0).normalize(), 0.5 * Math.sin(t * 0.43 + e.id * 2.3));
      m.position.copy(pos);
      dir.copy(camera.position).sub(m.position).normalize().addScaledVector(right, g.x * 0.6).addScaledVector(up, g.y * 0.45).normalize();
      m.lookAt(tgt.copy(m.position).add(dir));
      const s = e.scale * (1 - 0.05 * Math.max(0, live.length - 1));   // the more eyes, the smaller each
      m.scale.set(s * (1 + 0.32 * e.pinch), s * (1 - 0.2 * e.pinch), s);
    });
    for (const id of [...gaze.current.keys()]) if (!eyes.some((e) => e.id === id)) gaze.current.delete(id);
  });
  return <>{Array.from({ length: MAX }, (_, i) => <mesh key={i} ref={(el) => { refs.current[i] = el; }} visible={i === 0} position={[0, HEIGHT * 0.3 + 2.8, 0]} material={eyeMaterial}><sphereGeometry args={[1.7, 64, 48]} /></mesh>)}</>;
}
