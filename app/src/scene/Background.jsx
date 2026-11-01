import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { renderGarden } from '@yas/dotgarden.js';
import { store } from '../store.js';

// The garden of dots behind everything. Embedded in the Quiet Garden page, it is the page's own canvas (the page's own drawing code, with its glyphs, ghosts of dreams,
// rings of surprise and hunger, its pan and zoom) used as the texture; on its own, a plainer drawing of the same dots.
export default function Background() {
  const scene = useThree((s) => s.scene), size = useThree((s) => s.size), last = useRef(-1);
  const own = useMemo(() => document.createElement('canvas'), []);
  const src = store.background || own, tex = useMemo(() => { const t = new THREE.CanvasTexture(src); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; }, [src]);
  useEffect(() => { scene.background = tex; scene.backgroundIntensity = 0.75; return () => { scene.background = null; }; }, [scene, tex]);
  useFrame((state) => {
    const t = state.clock.elapsedTime; if (t - last.current < 0.04) return; last.current = t;
    if (store.background) { if (src.width > 0) tex.needsUpdate = true; return; }
    const v = store.getView && store.getView(); if (!v || !v.nodes.length) return;
    const W = 1280, H = Math.max(200, Math.round(W / (size.width / size.height)));
    if (own.width !== W || own.height !== H) { own.width = W; own.height = H; }
    renderGarden(own.getContext('2d'), W, H, { nodes: v.nodes.map((n) => ({ id: n.id, x: n.pos.x, y: n.pos.y, S: n.S, tone: n.tone, heat: n.heat, w: n.w })), edges: v.edges, maxAge: v.maxAge || 40, winner: v.winner }, { pitch: 9, time: t });
    tex.needsUpdate = true;
  });
  return null;
}
