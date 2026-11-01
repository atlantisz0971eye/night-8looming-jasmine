import * as THREE from 'three';
import * as flesh from '../shaders/flesh.js';
import * as eye from '../shaders/eye.js';

// one flesh and one eye for the whole scene; the clock updates their uniforms every frame
export const U = flesh.uniforms();
export const fleshMaterial = new THREE.ShaderMaterial({ uniforms: U, vertexShader: flesh.vertexShader, fragmentShader: flesh.fragmentShader });
export const EU = { uPupil: { value: 0.5 }, uLid: { value: 1 }, uTime: U.uTime, uTint: U.uTint, uGlow: U.uGlow };
export const eyeMaterial = new THREE.ShaderMaterial({ uniforms: EU, vertexShader: eye.vertexShader, fragmentShader: eye.fragmentShader });
export const bloomState = { strength: 0.2 };
export const HEIGHT = 16;
