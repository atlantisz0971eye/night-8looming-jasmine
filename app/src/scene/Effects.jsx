import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { bloomState, lite } from './materials.js';

// bloom, then the output (tone mapping and colour space); the default render of the canvas is replaced by this one (priority 1).
// The composer draws into its own targets, and the canvas's antialiasing does not reach them, so they are made multisampled here (4 samples, 2 on a phone).
// A slow device steps its pixel ratio down (never back up, so that it does not flutter): the mean of 45 frames above 30 ms takes a quarter off.
export default function Effects() {
  const { gl, scene, camera, size } = useThree(), setDpr = useThree((s) => s.setDpr), dpr = useThree((s) => s.viewport.dpr), acc = useRef({ n: 0, t: 0 });
  const { composer, bloom } = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(size.width, size.height, { type: THREE.HalfFloatType, samples: lite ? 2 : 4 });
    const composer = new EffectComposer(gl, target); composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(size.width, size.height), 0.3, 0.6, 0.55); composer.addPass(bloom); composer.addPass(new OutputPass());
    return { composer, bloom };
  }, [gl, scene, camera]);
  useEffect(() => { composer.setPixelRatio(gl.getPixelRatio()); composer.setSize(size.width, size.height); }, [composer, size, gl, dpr]);
  useFrame((state, dt) => {
    bloom.strength = bloomState.strength; composer.render();
    const a = acc.current; if (dt > 0.5 || state.clock.elapsedTime < 6) return;   // not while it is still starting up a.n++; a.t += dt;
    if (a.n >= 45) { if (a.t / a.n > 0.03 && dpr > 1) setDpr(Math.max(1, dpr * 0.75)); a.n = 0; a.t = 0; }
  }, 1);
  return null;
}
