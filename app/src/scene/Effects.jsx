import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { bloomState } from './materials.js';

// bloom, then the output (tone mapping and colour space); the default render of the canvas is replaced by this one (priority 1)
export default function Effects() {
  const { gl, scene, camera, size } = useThree();
  const { composer, bloom } = useMemo(() => {
    const composer = new EffectComposer(gl); composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(size.width, size.height), 0.3, 0.6, 0.55); composer.addPass(bloom); composer.addPass(new OutputPass());
    return { composer, bloom };
  }, [gl, scene, camera]);
  useEffect(() => { composer.setPixelRatio(gl.getPixelRatio()); composer.setSize(size.width, size.height); }, [composer, size, gl]);
  useFrame(() => { bloom.strength = bloomState.strength; composer.render(); }, 1);
  return null;
}
