import React, { useMemo, useEffect, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { layoutBuilding } from '@yas/body.js';
import { store, subscribe } from '../store.js';
import { fleshMaterial, HEIGHT } from './materials.js';

// her concept graph as a building made of flesh: rooms (instanced) and corridors (one merged geometry)
function buildBody(g) {
  const group = new THREE.Group(); if (!g || !g.nodes.length) return group;
  const lay = layoutBuilding(g.nodes, { height: HEIGHT }), byLay = new Map(lay.map((l) => [l.id, l])), byId = new Map(g.nodes.map((n) => [n.id, n])), n = g.nodes.length;
  const geo = new THREE.IcosahedronGeometry(1, 3), aS = new Float32Array(n), aSeed = new Float32Array(n), aBorn = new Float32Array(n);
  const rooms = new THREE.InstancedMesh(geo, fleshMaterial, n), m4 = new THREE.Matrix4();
  g.nodes.forEach((nd, i) => { const l = lay[i]; m4.compose(new THREE.Vector3(l.x, l.y, l.z), new THREE.Quaternion(), new THREE.Vector3(l.size, l.size * 0.85, l.size)); rooms.setMatrixAt(i, m4); aS[i] = nd.S; aSeed[i] = (nd.id * 0.6180339) % 1; aBorn[i] = nd.t; });
  geo.setAttribute('aS', new THREE.InstancedBufferAttribute(aS, 1)); geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aSeed, 1)); geo.setAttribute('aBorn', new THREE.InstancedBufferAttribute(aBorn, 1));
  rooms.frustumCulled = false; group.add(rooms);
  const P = [], N = [], I = [], S = [], SD = [], B = [], ends = []; let off = 0;
  for (const e of g.edges) {
    const a = e[0], b = e[1], A = byLay.get(a), Bn = byLay.get(b), na = byId.get(a), nb = byId.get(b); if (!A || !Bn) continue;
    const pa = new THREE.Vector3(A.x, A.y, A.z), pb = new THREE.Vector3(Bn.x, Bn.y, Bn.z), len = pa.distanceTo(pb), mid = pa.clone().add(pb).multiplyScalar(0.5);
    mid.add(new THREE.Vector3(mid.x, 0, mid.z).normalize().multiplyScalar(0.12 * len)); mid.y -= 0.18 * len;
    const sMin = Math.min(na.S, nb.S), tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([pa, mid, pb]), 10, 0.05 + 0.2 * sMin, 6, false);
    const pos = tube.attributes.position, nor = tube.attributes.normal, seed = ((a * 7 + b * 13) * 0.6180339) % 1, born = Math.max(na.t, nb.t);
    for (let i = 0; i < pos.count; i++) { P.push(pos.getX(i), pos.getY(i), pos.getZ(i)); N.push(nor.getX(i), nor.getY(i), nor.getZ(i)); S.push(sMin); SD.push(seed); B.push(born); }
    for (const i of tube.index.array) I.push(i + off); off += pos.count; ends.push([pa, pb, sMin, born]); tube.dispose();
  }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); cg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  cg.setAttribute('aS', new THREE.Float32BufferAttribute(S, 1)); cg.setAttribute('aSeed', new THREE.Float32BufferAttribute(SD, 1)); cg.setAttribute('aBorn', new THREE.Float32BufferAttribute(B, 1)); cg.setIndex(I);
  const cor = new THREE.Mesh(cg, fleshMaterial); cor.frustumCulled = false; group.add(cor); group.userData.ends = ends;
  return group;
}

export default function Body() {
  const version = useSyncExternalStore(subscribe, () => store.version);
  const group = useMemo(() => buildBody(store.graph), [version]);
  useEffect(() => { store.edgeEnds = group.userData.ends || []; return () => group.traverse((o) => o.geometry && o.geometry.dispose()); }, [group]);
  return <primitive object={group} />;
}
