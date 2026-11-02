// The body page: her concept graph as a building made of flesh, breathing with her state. Replay (a finished run, ?replay=replay/body.json) or live
// (?live=http://127.0.0.1:8766, the background mind). Data and channels are in web/body.js and web/grammar.js; this file only draws.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { stateAt, layoutBuilding, bodyParams, pulsesFor } from './body.js';
import { LEGEND } from './grammar.js';

const q = new URLSearchParams(location.search), LIVE = q.get('live'), HEIGHT = 16;
const $ = (id) => document.getElementById(id);
const canvas = $('gl'), grain = $('grain'), g2 = grain.getContext('2d');

// ---- renderer, scene
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x030605);
const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 200); camera.position.set(24, 13, 28);
const controls = new OrbitControls(camera, canvas); controls.target.set(0, HEIGHT * 0.6, 0); controls.enableDamping = true; controls.autoRotate = true; controls.autoRotateSpeed = 0.35; controls.minDistance = 6; controls.maxDistance = 60;
const composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.3, 0.6, 0.55); composer.addPass(bloom); composer.addPass(new OutputPass());
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); grain.width = w; grain.height = h; }
addEventListener('resize', resize); resize();

// ---- the flesh
const U = { uTime: { value: 0 }, uProgress: { value: 1 }, uTint: { value: new THREE.Vector3(0.24, 1, 0.56) }, uGlow: { value: 0.6 }, uFog: { value: 0.03 }, uTremor: { value: 0 }, uThin: { value: 0 }, uBreath: { value: 0.15 }, uBreathDepth: { value: 0.02 }, uSun: { value: new THREE.Vector3(0.4, 0.8, 0.5) } };
const NOISE = `
float hash31(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash31(i),hash31(i+vec3(1,0,0)),f.x),mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
const fleshMat = new THREE.ShaderMaterial({
  uniforms: U,
  vertexShader: `${NOISE}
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
    }`,
  fragmentShader: `${NOISE}
    uniform vec3 uTint, uSun; uniform float uGlow, uFog;
    varying vec3 vN, vWP; varying float vS, vSeed, vGrow, vBirth;
    void main(){
      if (vGrow < 0.02) discard;
      vec3 N = normalize(vN), V = normalize(cameraPosition - vWP);
      float ndv = clamp(dot(N, V), 0.0, 1.0);
      vec3 base = mix(vec3(0.40, 0.09, 0.08), vec3(0.66, 0.24, 0.17), vnoise(vWP * 0.9 + vSeed));
      base = mix(base, base * (uTint * 1.5 + 0.15), 0.4);
      float vn = 1.0 - abs(vnoise(vWP * 3.3 + vSeed * 7.0) * 2.0 - 1.0);
      vec3 col = mix(base, vec3(0.26, 0.02, 0.05), smoothstep(0.82, 0.98, vn) * 0.85);
      float diff = clamp(dot(N, normalize(uSun)) * 0.5 + 0.5, 0.0, 1.0);
      col *= 0.16 + 0.62 * diff;
      vec3 H = normalize(normalize(uSun) + V);
      col += pow(clamp(dot(N, H), 0.0, 1.0), 38.0) * 0.32 * vec3(1.0, 0.86, 0.8);
      col += uTint * (pow(1.0 - ndv, 2.2) * 0.55 + 0.05) * uGlow * (0.3 + 0.5 * vS);
      col += vec3(1.0, 0.85, 0.55) * vBirth * 0.55;
      float dist = length(cameraPosition - vWP);
      col = mix(col, vec3(0.012, 0.024, 0.02), 1.0 - exp(-uFog * uFog * dist * dist));
      gl_FragColor = vec4(col, 1.0);
    }`,
});

// ---- the eye
const EU = { uPupil: { value: 0.5 }, uLid: { value: 1 }, uTime: U.uTime, uTint: U.uTint, uGlow: U.uGlow };
const eyeMat = new THREE.ShaderMaterial({
  uniforms: EU,
  vertexShader: `varying vec3 vO, vN, vWP; void main(){ vO = position; vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
  fragmentShader: `${NOISE}
    uniform float uPupil, uLid, uTime, uGlow; uniform vec3 uTint; varying vec3 vO, vN, vWP;
    void main(){
      vec3 o = normalize(vO); float rho = length(o.xy), ang = atan(o.y, o.x);
      vec3 col = mix(vec3(0.78, 0.62, 0.58), vec3(0.6, 0.35, 0.33), vnoise(o * 5.0));
      col = mix(col, vec3(0.5, 0.05, 0.08), smoothstep(0.85, 0.98, 1.0 - abs(vnoise(o * 9.0) * 2.0 - 1.0)) * 0.5);
      float front = step(0.0, o.z), irisR = 0.44, pupilR = irisR * uPupil;
      float fibre = vnoise(vec3(ang * 7.0, rho * 22.0, uTime * 0.05));
      vec3 iris = mix(uTint * 0.55, vec3(0.05, 0.3, 0.22), fibre) * (0.7 + 0.8 * smoothstep(irisR, pupilR, rho));
      col = mix(col, iris, front * smoothstep(irisR, irisR - 0.02, rho));
      col = mix(col, vec3(0.0), front * smoothstep(pupilR, pupilR - 0.015, rho));
      vec3 N = normalize(vN), V = normalize(cameraPosition - vWP);
      col *= 0.35 + 0.8 * clamp(dot(N, normalize(vec3(0.4, 0.8, 0.5))) * 0.5 + 0.5, 0.0, 1.0);
      col += pow(clamp(dot(N, normalize(normalize(vec3(0.4, 0.8, 0.5)) + V)), 0.0, 1.0), 90.0) * 1.2;
      float line = mix(-0.05, 0.95, uLid);
      float lid = smoothstep(line, line + 0.04, abs(o.y - 0.0) * (o.y > 0.0 ? 1.0 : 1.25));
      col = mix(col, vec3(0.34, 0.06, 0.06) * (0.6 + 0.5 * vnoise(o * 4.0)), lid);
      col += uTint * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * uGlow * 0.35;
      gl_FragColor = vec4(col, 1.0);
    }`,
});
const eye = new THREE.Mesh(new THREE.SphereGeometry(1.7, 64, 48), eyeMat); eye.position.set(0, HEIGHT + 2.8, 0); scene.add(eye);
const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshBasicMaterial({ color: 0x0b0404 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.6; scene.add(ground);

// ---- the building: rooms (instanced) and corridors (one merged geometry), built from the graph
let rooms = null, corridors = null, edgeEnds = [], graph = null, layoutById = new Map(), nameOfRoom = [];
function build(g) {
  graph = g; for (const m of [rooms, corridors]) if (m) { scene.remove(m); m.geometry.dispose(); }
  const lay = layoutBuilding(g.nodes, { height: HEIGHT }); layoutById = new Map(lay.map((l) => [l.id, l]));
  const geo = new THREE.IcosahedronGeometry(1, 3), n = g.nodes.length;
  const aS = new Float32Array(n), aSeed = new Float32Array(n), aBorn = new Float32Array(n);
  rooms = new THREE.InstancedMesh(geo, fleshMat, n); const m4 = new THREE.Matrix4(); nameOfRoom = [];
  g.nodes.forEach((nd, i) => { const l = lay[i]; m4.compose(new THREE.Vector3(l.x, l.y, l.z), new THREE.Quaternion(), new THREE.Vector3(l.size, l.size * 0.85, l.size)); rooms.setMatrixAt(i, m4); aS[i] = nd.S; aSeed[i] = (nd.id * 0.6180339) % 1; aBorn[i] = nd.t; nameOfRoom.push(nd.label || ''); });
  geo.setAttribute('aS', new THREE.InstancedBufferAttribute(aS, 1)); geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aSeed, 1)); geo.setAttribute('aBorn', new THREE.InstancedBufferAttribute(aBorn, 1));
  rooms.frustumCulled = false; scene.add(rooms);
  // corridors
  const P = [], N = [], I = [], S = [], SD = [], B = []; let off = 0; edgeEnds = []; const byId = new Map(g.nodes.map((nd) => [nd.id, nd]));
  for (const [a, b] of g.edges) {
    const A = layoutById.get(a), Bn = layoutById.get(b), na = byId.get(a), nb = byId.get(b); if (!A || !Bn) continue;
    const pa = new THREE.Vector3(A.x, A.y, A.z), pb = new THREE.Vector3(Bn.x, Bn.y, Bn.z), len = pa.distanceTo(pb), mid = pa.clone().add(pb).multiplyScalar(0.5);
    const out = new THREE.Vector3(mid.x, 0, mid.z).normalize().multiplyScalar(0.12 * len); mid.add(out); mid.y -= 0.18 * len;
    const sMin = Math.min(na.S, nb.S), tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([pa, mid, pb]), 10, 0.05 + 0.2 * sMin, 6, false);
    const pos = tube.attributes.position, nor = tube.attributes.normal, seed = ((a * 7 + b * 13) * 0.6180339) % 1, born = Math.max(na.t, nb.t);
    for (let i = 0; i < pos.count; i++) { P.push(pos.getX(i), pos.getY(i), pos.getZ(i)); N.push(nor.getX(i), nor.getY(i), nor.getZ(i)); S.push(sMin); SD.push(seed); B.push(born); }
    for (const i of tube.index.array) I.push(i + off); off += pos.count; edgeEnds.push([pa, pb, sMin, born]); tube.dispose();
  }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); cg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  cg.setAttribute('aS', new THREE.Float32BufferAttribute(S, 1)); cg.setAttribute('aSeed', new THREE.Float32BufferAttribute(SD, 1)); cg.setAttribute('aBorn', new THREE.Float32BufferAttribute(B, 1)); cg.setIndex(I);
  corridors = new THREE.Mesh(cg, fleshMat); corridors.frustumCulled = false; scene.add(corridors);
}

// ---- pulses along the corridors when she recalls (which corridor is chosen, not found: the id of the recalled concept is not in the data)
const NP = 48, pulsePos = new Float32Array(NP * 3).fill(-999), pulses = [];
const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pulsePos, 3));
const points = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffe9b0, size: 0.28, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); points.frustumCulled = false; scene.add(points);
function spawnPulses(k, progress) { for (let i = 0; i < k && pulses.length < NP && edgeEnds.length; i++) { let e = null; for (let tries = 0; tries < 6; tries++) { const c = edgeEnds[(Math.random() * edgeEnds.length) | 0]; if (c[3] <= progress && (!e || c[2] > e[2])) e = c; } if (e) pulses.push({ e, t: 0, v: 0.5 + Math.random() * 0.8 }); } }
function stepPulses(dt) { pulsePos.fill(-999); pulses.forEach((p, i) => { p.t += dt * p.v; if (p.t >= 1) { pulses.splice(i, 1); return; } const [a, b] = p.e; pulsePos[i * 3] = a.x + (b.x - a.x) * p.t; pulsePos[i * 3 + 1] = a.y + (b.y - a.y) * p.t - Math.sin(p.t * Math.PI) * 0.2; pulsePos[i * 3 + 2] = a.z + (b.z - a.z) * p.t; }); pg.attributes.position.needsUpdate = true; }

// ---- data: a replay of a finished run, or the live mind
let replay = null, n = 0, playing = true, lastRecalls = 0, live = null;
async function loadReplay() {
  replay = await (await fetch(q.get('replay') || 'replay/body.json')).json();
  build({ nodes: replay.nodes, edges: replay.edges });
  $('scrub').max = replay.meta.windows; $('read').dataset.src = replay.meta.source;
}
async function pollLive() {
  try {
    const s = await (await fetch(LIVE.replace(/\/$/, '') + '/state')).json(), gn = s.graph.nodes, mx = Math.max(1, ...gn.map((x) => x.born));
    const cx = gn.reduce((t, x) => t + x.x, 0) / gn.length, cy = gn.reduce((t, x) => t + x.y, 0) / gn.length, sc = Math.max(1e-9, ...gn.map((x) => Math.hypot(x.x - cx, x.y - cy)));
    const nodes = gn.map((x) => ({ id: x.id, t: 0, born: x.born, S: x.S, tone: x.tone, label: x.label, x: (x.x - cx) / sc, y: (x.y - cy) / sc }));
    nodes.forEach((x) => { x.t = Math.min(1, x.born / mx); });
    const sig = nodes.length + ':' + s.graph.edges.length;
    if (!graph || graph.sig !== sig) { build({ nodes, edges: s.graph.edges.map((e) => [e[0], e[1]]) }); graph.sig = sig; }
    const l = s.last || {}; live = { n: s.n, energy: l.energy, hunger: l.hunger, frus: l.frus, buff: l.buff, P: l.P, A: l.A, D: l.D, moodP: (l.mood || {}).P, recalls: (s.stats || {}).recalls };
  } catch (e) { $('read').textContent = 'no mind at ' + LIVE + '\n' + e.message; }
}
const speedEl = $('speed'), scrub = $('scrub');
$('play').onclick = () => { playing = !playing; $('play').textContent = playing ? 'pause' : 'play'; };
scrub.oninput = () => { if (replay) n = Number(scrub.value); };
$('legbtn').onclick = () => { $('legend').hidden = !$('legend').hidden; }; addEventListener('keydown', (e) => { if (e.key === 'l' || e.key === 'L') $('legend').hidden = !$('legend').hidden; });
$('legend').innerHTML = '<b>HOW TO READ IT</b><br>' + LEGEND.map(([c, qn, d]) => `<b>${c}</b> = ${qn}: ${d}`).join('<br>') + '<br><br><b>the building</b><br>a room is a concept (bigger = stronger), a corridor an association, the floors the order of birth (the oldest below), the new tissue glows.<br><i>chosen, not found:</i> the tower, the breath, the thinning of the flesh with hunger, the pulses (a recall sends one, along a corridor picked at random).';
if (LIVE) { $('bar').style.display = 'none'; pollLive(); setInterval(pollLive, 1500); } else loadReplay();

// ---- the frame
const clock = new THREE.Clock(); const f1 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '-');
function frame() {
  const dt = Math.min(0.1, clock.getDelta()); U.uTime.value += dt;
  let s = null, progress = 1;
  if (replay) { if (playing) { n += dt * Number(speedEl.value); if (n > replay.meta.windows) n = 0; scrub.value = n; } s = stateAt(replay, n); progress = n / replay.meta.windows; } else if (live) s = live;
  if (s) {
    const p = bodyParams(s); U.uProgress.value = replay ? progress : 1;
    U.uTint.value.set(...p.tint); U.uGlow.value = 0.2 + 0.5 * p.light + 0.8 * p.bloom; U.uFog.value = 0.012 + 0.02 * p.edges; U.uTremor.value = p.tremor > 0.5 ? (p.tremor - 0.5) * 2 * (0.4 + 0.6 * p.static) : 0.15 * p.static;
    U.uThin.value = p.thin; U.uBreath.value = p.breath; U.uBreathDepth.value = p.breathDepth;
    const k = 1 - Math.exp(-dt * 3); EU.uPupil.value += (p.pupil - EU.uPupil.value) * k; EU.uLid.value += (p.lid - EU.uLid.value) * k * 0.6;
    bloom.strength = 0.18 + 0.7 * p.bloom + 0.12 * p.light;
    spawnPulses(pulsesFor(lastRecalls, s.recalls), replay ? progress : 1); lastRecalls = s.recalls;
    g2.clearRect(0, 0, grain.width, grain.height); const dots = Math.round(p.static * 700); for (let i = 0; i < dots; i++) { g2.fillStyle = `rgba(200,206,200,${0.15 + Math.random() * 0.45})`; g2.fillRect(Math.random() * grain.width, Math.random() * grain.height, 1 + Math.random() * 2, 1 + Math.random()); }
    $('read').textContent = `window ${Math.round(s.n)}  ·  ${(s.n * 10 / 3600).toFixed(1)} h of her time\nenergy ${f1(s.energy)}  hunger ${f1(s.hunger)}  frustration ${f1(s.frus)}\nmood ${f1(s.moodP)}  arousal ${f1(s.A)}  buff ${f1(s.buff)}`;
  }
  eye.position.y += ((replay ? HEIGHT * progress : HEIGHT) + 2.8 - eye.position.y) * 0.05;   // the eye rides the top of the tower as it grows
  eye.lookAt(camera.position);
  stepPulses(dt); controls.update(); composer.render();
  requestAnimationFrame(frame);
}
window.__yasmine = { U, EU, bloom, camera };   // for looking at the numbers in the console
requestAnimationFrame(frame);
