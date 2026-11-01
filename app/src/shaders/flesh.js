import * as THREE from 'three';
import { NOISE } from './common.js';

// The flesh: rooms (instanced) and corridors share this material. Vertex: breathing, tremor, the thinning of hunger, the growing of a newborn room.
// Fragment: a bumped surface, red scattering and a little light through thin walls, veins with the blood pulsing along them, a wet sheen that dries and
// greys with hunger, the room's reflection, and the mind's own glow from within, tinted by mood.
export const uniforms = () => ({ uTime: { value: 0 }, uTint: { value: new THREE.Vector3(0.24, 1, 0.56) }, uGlow: { value: 0.6 }, uFog: { value: 0.03 }, uTremor: { value: 0 }, uThin: { value: 0 }, uBreath: { value: 0.15 }, uBreathDepth: { value: 0.02 }, uSun: { value: new THREE.Vector3(0.4, 0.8, 0.5) } });

// Rooms are instanced (a slot each, with its own growth); corridors are instanced too: each is a tube along a curve from one room through a bend to the other, drawn from
// three points, so that a corridor reaches out as it grows and follows its rooms as they move, with no geometry rebuilt.
const COMMON_VARY = `varying vec3 vN, vWP; varying float vS, vSeed, vGrow, vBirth;`;
const WOBBLE = `
  float d = vnoise(p * 1.3 + aSeed * 13.0 + uTime * 0.22);
  p += nrm * (d - 0.5) * 0.3;
  p += nrm * uTremor * 0.025 * sin(uTime * 5.5 + aSeed * 40.0 + p.y * 2.5);          // a slow shiver, not a buzz
  p *= 1.0 + uBreathDepth * sin(uTime * 6.2832 * uBreath + aSeed * 6.28);`;
export const roomVertex = /* glsl */ `${NOISE}
  uniform float uTime, uTremor, uBreath, uBreathDepth, uThin;
  attribute float aS, aSeed, aGrow;
  ${COMMON_VARY}
  void main(){
    vec3 p = position, nrm = normal;
    float grow = aGrow;
    vBirth = (grow > 0.0 && grow < 1.0) ? (1.0 - grow) : 0.0;
    ${WOBBLE}
    p *= (1.0 - 0.35 * uThin) * grow;
    mat4 im = instanceMatrix;
    vec4 wp = modelMatrix * im * vec4(p, 1.0);
    vWP = wp.xyz; vN = normalize(mat3(modelMatrix) * mat3(im) * normal); vS = aS; vSeed = aSeed; vGrow = 1.0;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
export const corridorVertex = /* glsl */ `${NOISE}
  uniform float uTime, uTremor, uBreath, uBreathDepth, uThin;
  attribute vec3 iPA, iPB, iMid; attribute float iRad, iGrow, iS, iSeed;       // per corridor
  ${COMMON_VARY}
  vec3 bez(float t){ float u = 1.0 - t; return u * u * iPA + 2.0 * u * t * iMid + t * t * iPB; }
  vec3 tang(float t){ return 2.0 * (1.0 - t) * (iMid - iPA) + 2.0 * t * (iPB - iMid); }
  void main(){
    float t = position.x, tt = t * iGrow;                                      // how far along it has grown
    vec3 c = bez(tt), T = normalize(tang(tt) + 1e-5), R = abs(T.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 N1 = normalize(cross(T, R)), N2 = cross(T, N1), nrm = N1 * position.y + N2 * position.z;
    float aSeed = iSeed;
    float rad = iRad * (0.45 + 0.55 * smoothstep(0.0, 0.12, t)) * (1.0 - smoothstep(0.82, 1.0, t)) * (1.0 - 0.5 * uThin) * step(0.001, iGrow);
    vec3 p = c + nrm * rad;
    float d = vnoise(p * 1.3 + aSeed * 13.0 + uTime * 0.22); p += nrm * (d - 0.5) * 0.18 * rad * 4.0;
    p += nrm * uTremor * 0.015 * sin(uTime * 5.5 + aSeed * 40.0 + p.y * 2.5);
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWP = wp.xyz; vN = normalize(mat3(modelMatrix) * nrm); vS = iS; vSeed = aSeed; vGrow = 1.0;
    vBirth = (iGrow > 0.0 && iGrow < 1.0) ? (1.0 - iGrow) * smoothstep(0.7, 1.0, t) : 0.0;     // the growing tip glows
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
    // light. Diffuse is wrapped further for red than for green and blue (red light scatters furthest under the skin), which puts a warm band along the terminator.
    float ndl = dot(N, L), ndv = clamp(dot(N, V), 0.0, 1.0);
    vec3 wrap = clamp((vec3(ndl) + vec3(0.7, 0.45, 0.3)) / (1.0 + vec3(0.7, 0.45, 0.3)), 0.0, 1.0);
    vec3 col = albedo * (0.10 + 0.9 * pow(wrap, vec3(1.4))) * mix(vec3(1.0), vec3(1.08, 0.82, 0.76), 1.0 - wrap.g);
    // light through thin tissue: where the path is short (towards the rim) and the light is behind, red gets through and blue does not
    float thick = mix(0.12, 1.0, pow(ndv, 0.7)) * (0.45 + 0.55 * vS) * (1.0 - 0.5 * uThin);
    col += exp(-vec3(1.6, 4.5, 7.0) * thick) * pow(clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0), 2.0) * vec3(0.95, 0.5, 0.4) * 0.5;
    // a cold light from behind her, and the warm bounce of flesh on flesh from below
    vec3 Lr = normalize(vec3(-0.6, 0.35, -0.7)), Lf = normalize(vec3(0.1, -1.0, 0.15));
    vec3 rimCol = mix(vec3(0.16, 0.30, 0.36), uTint * 0.5, 0.25);
    col += rimCol * pow(1.0 - ndv, 3.0) * smoothstep(-0.2, 0.6, dot(N, Lr)) * 0.7;
    col += albedo * vec3(1.0, 0.25, 0.18) * pow(clamp(dot(N, Lf) * 0.5 + 0.5, 0.0, 1.0), 2.0) * 0.18;
    // wet sheen, which dries with hunger, lies unevenly (a film that is thick in one place and thin in another), and the room's reflection
    float film = smoothstep(0.25, 0.75, vnoise(vWP * 3.1 + vSeed * 3.0 + vec3(0.0, uTime * 0.05, 0.0)));
    float wet = (1.0 - 0.85 * uThin) * mix(0.3, 1.0, film);
    vec3 H = normalize(L + V); float nh = clamp(dot(N, H), 0.0, 1.0), nr = clamp(dot(N, normalize(Lr + V)), 0.0, 1.0);
    col += (pow(nh, mix(40.0, 140.0, film)) * 0.9 + pow(nh, 14.0) * 0.12) * wet * vec3(1.0, 0.9, 0.85);
    col += pow(nr, 60.0) * 0.4 * wet * rimCol * 2.0;
    float fres = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
    col += envColor(reflect(-V, N)) * (fres * 1.2 + 0.03) * wet;
    // the mind's glow from within, and new tissue
    col += uTint * (pow(1.0 - clamp(dot(N0, V), 0.0, 1.0), 2.4) * 0.5 + 0.04) * uGlow * (0.3 + 0.5 * vS);
    col += vec3(1.0, 0.82, 0.5) * vBirth * 0.55;
    float dist = length(cameraPosition - vWP);
    col = mix(col, vec3(0.012, 0.02, 0.018), 1.0 - exp(-uFog * uFog * dist * dist));
    gl_FragColor = vec4(col, 1.0);
  }`;
