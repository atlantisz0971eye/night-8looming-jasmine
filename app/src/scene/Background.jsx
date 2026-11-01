import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { renderGarden } from '@yas/dotgarden.js';
import { store } from '../store.js';

// the garden of dots (her concepts as glyphs, the associations as dotted lines), drawn behind everything: the thinking behind the body
export default function Background() {
  const scene = useThree((s) => s.scene), size = useThree((s) => s.size), last = useRef(-1);
  const canvas = useMemo(() => document.createElement('canvas'), []);
  const tex = useMemo(() => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; return t; }, [canvas]);
  useEffect(() => { scene.background = tex; scene.backgroundIntensity = 0.65; return () => { scene.background = null; }; }, [scene, tex]);
  useFrame((state) => {
    const t = state.clock.elapsedTime; if (t - last.current < 0.066) return; last.current = t;
    const g = store.graph; if (!g) return;
    const W = 1280, H = Math.max(200, Math.round(W / (size.width / size.height)));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const pr = store.mode === 'replay' ? store.progress : 1, nodes = g.nodes.filter((n) => n.t <= pr), ids = new Set(nodes.map((n) => n.id));
    renderGarden(canvas.getContext('2d'), W, H, { nodes, edges: g.edges.filter((e) => ids.has(e[0]) && ids.has(e[1])).map((e) => ({ a: e[0], b: e[1], age: e[2] || 0 })), maxAge: 40, winner: null }, { pitch: 9, time: t });
    tex.needsUpdate = true;
  });
  return null;
}
