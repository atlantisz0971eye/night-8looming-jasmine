import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { store } from '../store.js';
import { eyeMaterial, HEIGHT } from './materials.js';

// the eye on top of the tower: it rides the top as the tower grows, faces the viewer, and turns towards the nearest face the camera sees
const right = new THREE.Vector3(), up = new THREE.Vector3(), dir = new THREE.Vector3(), tgt = new THREE.Vector3();
export default function Eye() {
  const ref = useRef();
  useFrame(({ camera }) => {
    const m = ref.current; if (!m) return;
    m.position.y += ((store.mode === 'replay' ? HEIGHT * store.progress : HEIGHT) + 2.8 - m.position.y) * 0.05;
    const g = store.cam.gaze; right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
    dir.copy(camera.position).sub(m.position).normalize().addScaledVector(right, g.x * 0.6).addScaledVector(up, g.y * 0.45).normalize();
    m.lookAt(tgt.copy(m.position).add(dir));
  });
  return <mesh ref={ref} position={[0, HEIGHT + 2.8, 0]} material={eyeMaterial}><sphereGeometry args={[1.7, 64, 48]} /></mesh>;
}
