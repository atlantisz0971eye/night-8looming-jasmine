import { useFrame, useThree } from '@react-three/fiber';
import { store } from '../store.js';
import { tick } from '../data.js';
import { U, EU, bloomState } from './materials.js';

// every frame: her state into the flesh's and the eye's uniforms
export default function Clock() {
  const gl = useThree((s) => s.gl);
  useFrame((_, dt0) => {
    const dt = Math.min(0.1, dt0); U.uTime.value += dt; tick(dt);
    const p = store.params; if (!p) return;
    const c = store.cam, active = c.mode !== 'off', att = store.attention;
    U.uProgress.value = store.mode === 'replay' ? store.progress : 1;
    U.uTint.value.set(...p.tint); U.uGlow.value = 0.2 + 0.5 * p.light + 0.8 * p.bloom + 0.25 * att;
    U.uFog.value = 0.012 + 0.02 * p.edges; U.uTremor.value = p.tremor > 0.5 ? (p.tremor - 0.5) * 2 * (0.4 + 0.6 * p.static) : 0.15 * p.static;
    U.uThin.value = p.thin; U.uBreath.value = p.breath; U.uBreathDepth.value = p.breathDepth;
    const k = 1 - Math.exp(-dt * 3); EU.uPupil.value += (p.pupil - EU.uPupil.value) * k; EU.uLid.value += (p.lid - EU.uLid.value) * k * 0.6;
    bloomState.strength = 0.18 + 0.7 * p.bloom + 0.12 * p.light + 0.1 * att;
    gl.toneMappingExposure = 1.1 * (active ? 0.75 + 0.5 * c.light : 1);   // the room's light lights the body
  });
  return null;
}
