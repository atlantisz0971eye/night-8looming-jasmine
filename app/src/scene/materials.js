import * as THREE from 'three';
import * as flesh from '../shaders/flesh.js';
import * as eye from '../shaders/eye.js';

// the flesh (a material for the rooms and one for the corridors, one fragment shader and one set of uniforms) and the eye; the clock updates the uniforms every frame
export const U = flesh.uniforms();
export const roomMaterial = new THREE.ShaderMaterial({ uniforms: U, vertexShader: flesh.roomVertex, fragmentShader: flesh.fragmentShader });
export const corridorMaterial = new THREE.ShaderMaterial({ uniforms: U, vertexShader: flesh.corridorVertex, fragmentShader: flesh.fragmentShader });
export const EU = { uPupil: { value: 0.5 }, uLid: { value: 1 }, uTime: U.uTime, uTint: U.uTint, uGlow: U.uGlow };
export const eyeMaterial = new THREE.ShaderMaterial({ uniforms: EU, vertexShader: eye.vertexShader, fragmentShader: eye.fragmentShader });
export const bloomState = { strength: 0.2 };
export const HEIGHT = 16;
// a phone (or any small touch screen) draws with fewer pixels and fewer samples; the shading itself is the same on both
export const lite = typeof window !== 'undefined' && window.matchMedia ? (window.matchMedia('(pointer: coarse)').matches || Math.min(window.screen.width, window.screen.height) < 700) : false;
