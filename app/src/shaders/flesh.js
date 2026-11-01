import * as THREE from 'three';
import { NOISE } from './common.js';

// The flesh: rooms (instanced) and corridors share this material. Vertex: breathing, tremor, the thinning of hunger, the growing of a newborn room.
// Fragment: a bumped surface, red scattering and a little light through thin walls, veins with the blood pulsing along them, a wet sheen that dries and
// greys with hunger, the room's reflection, and the mind's own glow from within, tinted by mood.
export const uniforms = () => ({ uTime: { value: 0 }, uProgress: { value: 1 }, uTint: { value: new THREE.Vector3(0.24, 1, 0.56) }, uGlow: { value: 0.6 }, uFog: { value: 0.03 }, uTremor: { value: 0 }, uThin: { value: 0 }, uBreath: { value: 0.15 }, uBreathDepth: { value: 0.02 }, uSun: { value: new THREE.Vector3(0.4, 0.8, 0.5) } });

export const vertexShader = /* glsl */ `${NOISE}
  uniform float uTime, uProgress, uTremor, uBreath, uBreathDepth, uThin;
  attribute float aS, aSeed, aBorn;
  varying vec3 vN, vWP; varying float vS, vSeed, vGrow, vBirth;
  void main(){
    vec3 p = position;
    float grow = smoothstep(aBorn, aBorn + 0.012, uProgress);
    vBirth = grow > 0.0 ? 1.0 - smoothstep(aBorn, aBorn + 0.035, uProgress) : 0.0;
    float d = vnoise(p * 1.3 + aSeed * 13.0 + uTime * 0.22);
    p += normal * (d - 0.5) * 0.3;
    p += normal * uTremor * 0.05 * sin(uTime * 38.0 + aSeed * 40.0 + p.y * 9.0);
    p *= 1.0 + uBreathDepth * sin(uTime * 6.2832 * uBreath + aSeed * 6.28);
    #ifdef USE_INSTANCING
      p *= (1.0 - 0.35 * uThin) * grow;
      mat4 im = instanceMatrix;
    #else
      p -= normal * (0.05 + 0.18 * aS) * 0.5 * uThin;
      mat4 im = mat4(1.0);
    #endif
    vec4 wp = modelMatrix * im * vec4(p, 1.0);
    vWP = wp.xyz; vN = normalize(mat3(modelMatrix) * mat3(im) * normal); vS = aS; vSeed = aSeed; vGrow = grow;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

export const fragmentShader = /* glsl */ `${NOISE}
  uniform vec3 uTint, uSun; uniform float uGlow, uFog, uTime, uThin, uBreath;
  varying vec3 vN, vWP; varying float vS, vSeed, vGrow, vBirth;
  void main(){
    if (vGrow < 0.02) discard;
    vec3 N0 = normalize(vN), V = normalize(cameraPosition - vWP), L = normalize(uSun);
    // the surface: a height from noise, turned into a normal by its screen-space derivatives
    float h = fbm(vWP * 2.2 + vSeed * 5.0) * 0.6 + vnoise(vWP * 14.0) * 0.12;
    vec3 dpdx = dFdx(vWP), dpdy = dFdy(vWP); float dhx = dFdx(h), dhy = dFdy(h);
    vec3 r1 = cross(dpdy, N0), r2 = cross(N0, dpdx); float det = dot(dpdx, r1);
    vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
    vec3 N = normalize(abs(det) * N0 - grad * 0.35 * (1.0 - 0.6 * uThin) + 1e-6 * N0);
    // colour: flesh, tinted by mood, greyed and dried by hunger
    float tone = fbm(vWP * 0.7 + vSeed);
    vec3 albedo = mix(vec3(0.55, 0.14, 0.11), vec3(0.78, 0.34, 0.26), tone);
    albedo = mix(albedo, albedo * (uTint * 1.4 + 0.25), 0.38);
    albedo = mix(albedo, vec3(dot(albedo, vec3(0.3, 0.59, 0.11))) * vec3(0.9, 0.85, 0.8), 0.6 * uThin);
    // veins, and the blood pulsing along them
    vec3 q = vWP * 2.8 + vSeed * 7.0; q += 0.5 * vec3(vnoise(q * 1.7), vnoise(q * 1.7 + 5.0), vnoise(q * 1.7 + 9.0));
    float vein = smoothstep(0.80, 0.97, 1.0 - abs(vnoise(q) * 2.0 - 1.0));
    float pulse = 0.5 + 0.5 * sin(uTime * (2.0 + 4.0 * uBreath) - dot(vWP, vec3(0.7, 1.0, 0.4)) * 1.8 + vSeed * 6.28);
    albedo = mix(albedo, mix(vec3(0.18, 0.02, 0.05), vec3(0.55, 0.04, 0.07), pulse * (1.0 - 0.7 * uThin)), vein * 0.85);
    // light: wrapped diffuse with red scatter, and a little through thin walls
    float wrap = clamp((dot(N, L) + 0.5) / 1.5, 0.0, 1.0);
    vec3 col = albedo * (0.10 + 0.9 * pow(wrap, 1.4)) * mix(vec3(1.0), vec3(1.15, 0.7, 0.6), 1.0 - wrap);
    col += vec3(0.9, 0.22, 0.14) * pow(clamp(dot(V, -L), 0.0, 1.0), 3.0) * (1.0 - (0.35 + 0.65 * vS) * 0.5) * 0.6;
    // wet sheen, which dries with hunger, and the room's reflection
    float wet = 1.0 - 0.85 * uThin;
    vec3 H = normalize(L + V); float nh = clamp(dot(N, H), 0.0, 1.0);
    col += (pow(nh, 90.0) * 0.9 + pow(nh, 14.0) * 0.12) * wet * vec3(1.0, 0.9, 0.85);
    float fres = 0.04 + 0.96 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
    col += envColor(reflect(-V, N)) * (fres * 1.2 + 0.03) * wet;
    // the mind's glow from within, and new tissue
    col += uTint * (pow(1.0 - clamp(dot(N0, V), 0.0, 1.0), 2.4) * 0.5 + 0.04) * uGlow * (0.3 + 0.5 * vS);
    col += vec3(1.0, 0.82, 0.5) * vBirth * 0.55;
    float dist = length(cameraPosition - vWP);
    col = mix(col, vec3(0.012, 0.02, 0.018), 1.0 - exp(-uFog * uFog * dist * dist));
    gl_FragColor = vec4(col, 1.0);
  }`;
