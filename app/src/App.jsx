import React, { useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { loadReplay, startLive } from './data.js';
import { startFake } from './camera/camera.js';
import Clock from './scene/Clock.jsx';
import Background from './scene/Background.jsx';
import Body from './scene/Body.jsx';
import Eye from './scene/Eye.jsx';
import Pulses from './scene/Pulses.jsx';
import Effects from './scene/Effects.jsx';
import Grain from './ui/Grain.jsx';
import Overlay from './ui/Overlay.jsx';
import { HEIGHT } from './scene/materials.js';

export default function App() {
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get('live')) startLive(q.get('live')); else loadReplay(q.get('replay') || './replay/body.json');
    if (q.get('fakecam')) startFake();
  }, []);
  return (
    <>
      <Canvas camera={{ position: [24, 13, 28], fov: 48, near: 0.1, far: 200 }} gl={{ antialias: true, powerPreference: 'high-performance' }} dpr={[1, 2]} onCreated={({ gl }) => { gl.toneMappingExposure = 1.1; }}>
        <Clock /><Background /><Body /><Eye /><Pulses />
        <OrbitControls makeDefault target={[0, HEIGHT * 0.6, 0]} autoRotate autoRotateSpeed={0.35} enableDamping minDistance={6} maxDistance={60} />
        <Effects />
      </Canvas>
      <Grain /><Overlay />
    </>
  );
}
