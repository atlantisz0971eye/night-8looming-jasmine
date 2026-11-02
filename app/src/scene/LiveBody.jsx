import React, { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { store } from '../store.js';
import { roomMaterial, corridorMaterial } from './materials.js';

// The building, alive: rooms (instanced) and corridors (instanced curves), their numbers refilled from the body model every frame.
const RAD = 6, SEG = 10;
export default function LiveBody() {
  const { rooms, cor, ra, ca } = useMemo(() => {
    const m = store.model, rc = m.roomCap, ec = m.edgeCap;
    const rg = new THREE.IcosahedronGeometry(1, 3);
    const ra = { S: new THREE.InstancedBufferAttribute(new Float32Array(rc), 1), seed: new THREE.InstancedBufferAttribute(new Float32Array(rc), 1), grow: new THREE.InstancedBufferAttribute(new Float32Array(rc), 1) };
    for (const a of Object.values(ra)) a.setUsage(THREE.DynamicDrawUsage);
    rg.setAttribute('aS', ra.S); rg.setAttribute('aSeed', ra.seed); rg.setAttribute('aGrow', ra.grow);
    const rooms = new THREE.InstancedMesh(rg, roomMaterial, rc); rooms.instanceMatrix.setUsage(THREE.DynamicDrawUsage); rooms.frustumCulled = false; rooms.count = 0;
    // the base tube: x along (0..1), then the unit circle round it
    const pos = [], idx = [];
    for (let i = 0; i <= SEG; i++) for (let j = 0; j < RAD; j++) { const a = (j / RAD) * Math.PI * 2; pos.push(i / SEG, Math.cos(a), Math.sin(a)); }
    for (let i = 0; i < SEG; i++) for (let j = 0; j < RAD; j++) { const a = i * RAD + j, b = i * RAD + ((j + 1) % RAD), c = (i + 1) * RAD + j, d = (i + 1) * RAD + ((j + 1) % RAD); idx.push(a, c, b, b, c, d); }
    const cg = new THREE.InstancedBufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setIndex(idx);
    const mk = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(ec * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    const ca = { pa: mk(3), pb: mk(3), mid: mk(3), rad: mk(1), grow: mk(1), S: mk(1), seed: mk(1) };
    cg.setAttribute('iPA', ca.pa); cg.setAttribute('iPB', ca.pb); cg.setAttribute('iMid', ca.mid); cg.setAttribute('iRad', ca.rad); cg.setAttribute('iGrow', ca.grow); cg.setAttribute('iS', ca.S); cg.setAttribute('iSeed', ca.seed);
    cg.instanceCount = 0; const cor = new THREE.Mesh(cg, corridorMaterial); cor.frustumCulled = false;
    return { rooms, cor, ra, ca };
  }, []);
  useFrame(() => {
    const m = store.model, n = m.maxRoom, mat = rooms.instanceMatrix.array;
    for (let i = 0; i < n; i++) { const o = i * 16, s = m.rsize[i], sy = s * 0.85; mat[o] = s; mat[o + 1] = 0; mat[o + 2] = 0; mat[o + 3] = 0; mat[o + 4] = 0; mat[o + 5] = sy; mat[o + 6] = 0; mat[o + 7] = 0; mat[o + 8] = 0; mat[o + 9] = 0; mat[o + 10] = s; mat[o + 11] = 0; mat[o + 12] = m.rx[i]; mat[o + 13] = m.ry[i]; mat[o + 14] = m.rz[i]; mat[o + 15] = 1; ra.S.array[i] = m.rS[i]; ra.seed.array[i] = m.rseed[i]; ra.grow.array[i] = m.rgrow[i]; }
    rooms.count = n; rooms.instanceMatrix.needsUpdate = true; ra.S.needsUpdate = ra.seed.needsUpdate = ra.grow.needsUpdate = true;
    const e = m.maxEdge;
    for (let j = 0; j < e; j++) {
      const a = m.ea[j], b = m.eb[j];
      if (a < 0 || b < 0) { ca.grow.array[j] = 0; ca.rad.array[j] = 0; continue; }
      const ax = m.rx[a], ay = m.ry[a], az = m.rz[a], bx = m.rx[b], by = m.ry[b], bz = m.rz[b], len = Math.hypot(bx - ax, by - ay, bz - az);
      let mx = (ax + bx) / 2, mz = (az + bz) / 2; const ml = Math.hypot(mx, mz) || 1;
      ca.pa.array[j * 3] = ax; ca.pa.array[j * 3 + 1] = ay; ca.pa.array[j * 3 + 2] = az; ca.pb.array[j * 3] = bx; ca.pb.array[j * 3 + 1] = by; ca.pb.array[j * 3 + 2] = bz;
      ca.mid.array[j * 3] = mx + (mx / ml) * 0.12 * len; ca.mid.array[j * 3 + 1] = (ay + by) / 2 - 0.18 * len; ca.mid.array[j * 3 + 2] = mz + (mz / ml) * 0.12 * len;
      ca.rad.array[j] = (0.05 + 0.2 * m.eS[j]) * (1 - 0.5 * Math.min(1, m.eage[j] / 40)) * (1 - 0.75 * m.h); ca.grow.array[j] = m.egrow[j]; ca.S.array[j] = m.eS[j]; ca.seed.array[j] = m.eseed[j];
    }
    cor.geometry.instanceCount = e; for (const a of Object.values(ca)) a.needsUpdate = true;
  });
  return <><primitive object={rooms} /><primitive object={cor} /></>;
}
