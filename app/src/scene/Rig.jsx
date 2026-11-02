import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { forwardOf, orbitFrom } from '@yas/orient.js';
import { store } from '../store.js';
import { HEIGHT } from './materials.js';

// The camera follows a phone's orientation when there is one: it looks along what the phone points at, so when a person turns, the camera turns.
// (Otherwise the orbit controls, or the slow turning, have it.) The first reading is the front; recentre(true) makes the next one the front.
const target = new THREE.Vector3(0, HEIGHT * 0.6, 0), want = new THREE.Vector3();
export default function Rig() {
  const controls = useThree((s) => s.controls);
  useFrame(({ camera }, dt) => {
    const o = store.orient, live = o.active && performance.now() - o.at < 3000;
    if (controls) controls.enabled = !live && store.orbit !== false;
    if (!live) return;
    if (o.a0 === null) o.a0 = o.alpha;
    const f = forwardOf(o.alpha - o.a0, o.beta, o.gamma), dist = camera.position.distanceTo(target) > 8 ? 36 : 36;
    const ob = orbitFrom(f, [target.x, target.y, target.z], dist, o.flip);
    want.set(...ob.position); camera.position.lerp(want, 1 - Math.exp(-dt * 6)); camera.lookAt(target);
  });
  return null;
}
