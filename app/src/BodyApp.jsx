import React from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import Clock from './scene/Clock.jsx';
import Background from './scene/Background.jsx';
import LiveBody from './scene/LiveBody.jsx';
import Eye from './scene/Eye.jsx';
import Pulses from './scene/Pulses.jsx';
import Rig from './scene/Rig.jsx';
import Effects from './scene/Effects.jsx';
import Grain from './ui/Grain.jsx';
import Overlay from './ui/Overlay.jsx';
import { HEIGHT, lite } from './scene/materials.js';

// the whole body: the scene, the static of frustration over it, and the controls. `compact`: inside the Quiet Garden page.
export default function BodyApp({ compact = false, orbitDom }) {
  return (
    <>
      <Canvas style={{ position: 'absolute', inset: 0 }} camera={{ position: [24, 13, 28], fov: 48, near: 0.1, far: 200 }} gl={{ antialias: true, powerPreference: 'high-performance' }} dpr={lite ? [1, 1.5] : [1, 2]} onCreated={({ gl }) => { gl.toneMappingExposure = 1.1; }}>
        <Clock /><Background /><LiveBody /><Eye /><Pulses />
        <OrbitControls makeDefault domElement={orbitDom} target={[0, HEIGHT * 0.6, 0]} autoRotate autoRotateSpeed={0.3} enableDamping minDistance={6} maxDistance={70} />
        <Rig /><Effects />
      </Canvas>
      <Grain /><Overlay compact={compact} />
    </>
  );
}
