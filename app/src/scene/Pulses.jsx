import React, { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { pulsesFor } from '@yas/body.js';
import { store } from '../store.js';

// a recall sends a point of light along a corridor (chosen at random among the strong ones that exist: the data do not say which concept was recalled)
const NP = 48;
export default function Pulses() {
  const { geo, pos, list } = useMemo(() => { const pos = new Float32Array(NP * 3).fill(-999), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); return { geo, pos, list: [] }; }, []);
  useFrame((_, dt) => {
    const s = store.state; if (!s) return; const ends = store.edgeEnds || [];
    const k = pulsesFor(store.lastRecalls, s.recalls); store.lastRecalls = s.recalls;
    for (let i = 0; i < k && list.length < NP && ends.length; i++) { let e = null; for (let t = 0; t < 6; t++) { const c = ends[(Math.random() * ends.length) | 0]; if (c[3] <= store.progress && (!e || c[2] > e[2])) e = c; } if (e) list.push({ e, t: 0, v: 0.5 + Math.random() * 0.8 }); }
    pos.fill(-999);
    for (let i = list.length - 1; i >= 0; i--) { const p = list[i]; p.t += Math.min(0.1, dt) * p.v; if (p.t >= 1) { list.splice(i, 1); continue; } const [a, b] = p.e; pos[i * 3] = a.x + (b.x - a.x) * p.t; pos[i * 3 + 1] = a.y + (b.y - a.y) * p.t - Math.sin(p.t * Math.PI) * 0.2; pos[i * 3 + 2] = a.z + (b.z - a.z) * p.t; }
    geo.attributes.position.needsUpdate = true;
  });
  return <points geometry={geo} frustumCulled={false}><pointsMaterial color={0xffe9b0} size={0.28} sizeAttenuation transparent blending={THREE.AdditiveBlending} depthWrite={false} /></points>;
}
