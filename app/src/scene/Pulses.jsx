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
    const s = store.state, m = store.model; if (!s) return;
    const k = pulsesFor(store.lastRecalls, s.recalls); store.lastRecalls = s.recalls;
    for (let i = 0; i < k && list.length < NP && m.maxEdge; i++) { let best = -1; for (let t = 0; t < 8; t++) { const j = (Math.random() * m.maxEdge) | 0; if (m.ea[j] >= 0 && m.egrow[j] > 0.95 && (best < 0 || m.eS[j] > m.eS[best])) best = j; } if (best >= 0) list.push({ j: best, t: 0, v: 0.5 + Math.random() * 0.8 }); }
    pos.fill(-999);
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i], j = p.j, a = m.ea[j], b = m.eb[j]; p.t += Math.min(0.1, dt) * p.v;
      if (p.t >= 1 || a < 0 || b < 0) { list.splice(i, 1); continue; }
      pos[i * 3] = m.rx[a] + (m.rx[b] - m.rx[a]) * p.t; pos[i * 3 + 1] = m.ry[a] + (m.ry[b] - m.ry[a]) * p.t - Math.sin(p.t * Math.PI) * 0.2; pos[i * 3 + 2] = m.rz[a] + (m.rz[b] - m.rz[a]) * p.t;
    }
    geo.attributes.position.needsUpdate = true;
  });
  return <points geometry={geo} frustumCulled={false}><pointsMaterial color={0xffe9b0} size={0.28} sizeAttenuation transparent blending={THREE.AdditiveBlending} depthWrite={false} /></points>;
}
