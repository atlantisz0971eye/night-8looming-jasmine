import { NOISE } from './common.js';

// The eye: a sclera with veins, an iris of fibres and a collarette seen through the bulge of the cornea, a pupil that opens with arousal and breathes a little,
// a wet cornea that reflects the room, eyelids with thickness that shadow the eye and a tear line where they meet it.
export const vertexShader = /* glsl */ `varying vec3 vO, vN, vWP; void main(){ vO = position; vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
export const fragmentShader = /* glsl */ `${NOISE}
  uniform float uPupil, uLid, uTime, uGlow; uniform vec3 uTint; varying vec3 vO, vN, vWP;
  void main(){
    vec3 o = normalize(vO), N = normalize(vN), V = normalize(cameraPosition - vWP), L = normalize(vec3(0.4, 0.8, 0.5));
    float rho = length(o.xy), irisR = 0.46, front = step(0.0, o.z);
    float bulge = smoothstep(0.62, 0.0, rho) * front;
    vec2 uv = o.xy * (1.0 - 0.18 * bulge); float r = length(uv), ang = atan(uv.y, uv.x);
    vec3 col = mix(vec3(0.80, 0.72, 0.68), vec3(0.62, 0.40, 0.38), fbm(o * 4.0));
    col = mix(col, vec3(0.62, 0.08, 0.10), smoothstep(0.80, 0.97, 1.0 - abs(vnoise(o * 11.0 + 3.0) * 2.0 - 1.0)) * 0.45 * (0.5 + 0.5 * smoothstep(0.3, 0.9, rho)));
    float pr = irisR * uPupil * (1.0 + 0.04 * sin(uTime * 2.3));
    float fibre = vnoise(vec3(ang * 9.0, r * 26.0, 0.0)) * 0.6 + vnoise(vec3(ang * 21.0, r * 50.0, 1.0)) * 0.4;
    vec3 iris = mix(uTint * 0.5 + vec3(0.02, 0.10, 0.07), vec3(0.08, 0.42, 0.30), fibre);
    iris *= 0.55 + 0.9 * smoothstep(irisR, pr, r);
    iris += smoothstep(0.012, 0.0, abs(r - irisR * 0.55)) * 0.25 * vec3(0.9, 0.8, 0.5);
    iris *= 1.0 - 0.75 * smoothstep(irisR * 0.82, irisR, r);
    col = mix(col, iris, smoothstep(irisR, irisR - 0.015, r) * front);
    col = mix(col, vec3(0.0), front * smoothstep(pr, pr - 0.012, r));
    col *= 0.30 + 0.85 * clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
    vec3 R = reflect(-V, N);
    float f = 0.03 + 0.97 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
    col += envColor(R) * (f * 1.1 + 0.07 * bulge);
    col += pow(clamp(dot(R, normalize(vec3(0.5, 0.7, 0.4))), 0.0, 1.0), 220.0) * 3.0;
    float line = mix(-0.05, 0.95, uLid), d = abs(o.y) * (o.y > 0.0 ? 1.0 : 1.25) - line, lid = smoothstep(0.0, 0.04, d);
    vec3 skin = mix(vec3(0.30, 0.05, 0.05), vec3(0.55, 0.17, 0.13), fbm(o * 3.0)) * (0.6 + 0.5 * clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0));
    col *= 1.0 - 0.7 * smoothstep(0.10, 0.0, d) * step(d, 0.0);
    col = mix(col, skin, lid);
    col += vec3(1.0, 0.9, 0.85) * smoothstep(0.012, 0.0, abs(d + 0.01)) * 0.25 * (1.0 - lid);
    col += uTint * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * uGlow * 0.3;
    gl_FragColor = vec4(col, 1.0);
  }`;
