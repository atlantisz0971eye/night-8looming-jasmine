import { useFrame } from '@react-three/fiber';
import { store } from '../store.js';
import { tick } from '../data.js';
import { U, EU, bloomState } from './materials.js';

// every frame: her state into the flesh's and the eye's uniforms (the audience's face adds a little warmth; the room's light is not used)
export default function Clock() {
  useFrame((_, dt0) => {
    const dt = Math.min(0.1, dt0); U.uTime.value += dt; tick(dt);
    const p = store.params; if (!p) return;
    const att = store.attention;
    U.uTint.value.set(...p.tint); U.uGlow.value = 0.2 + 0.5 * p.light + 0.8 * p.bloom + 0.25 * att;
    U.uFog.value = 0.012 + 0.02 * p.edges; U.uTremor.value = p.tremor; U.uThin.value = p.thin; U.uBreath.value = p.breath; U.uBreathDepth.value = p.breathDepth;
    const k = 1 - Math.exp(-dt * 3); EU.uPupil.value += (p.pupil - EU.uPupil.value) * k; EU.uLid.value += (p.lid - EU.uLid.value) * k * 0.6;
    bloomState.strength = 0.18 + 0.7 * p.bloom + 0.12 * p.light + 0.1 * att;
  });
  return null;
}
