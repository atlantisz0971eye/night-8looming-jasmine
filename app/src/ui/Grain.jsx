import React, { useEffect, useRef } from 'react';
import { store } from '../store.js';

// the static of frustration, over the whole screen
export default function Grain() {
  const ref = useRef();
  useEffect(() => {
    const c = ref.current, g = c.getContext('2d'); let raf;
    const resize = () => { c.width = c.clientWidth || innerWidth; c.height = c.clientHeight || innerHeight; }; resize(); addEventListener('resize', resize);
    const draw = () => { raf = requestAnimationFrame(draw); const p = store.params; g.clearRect(0, 0, c.width, c.height); if (!p) return; const dots = Math.round(p.static * 600); for (let i = 0; i < dots; i++) { g.fillStyle = `rgba(200,206,200,${0.15 + Math.random() * 0.45})`; g.fillRect(Math.random() * c.width, Math.random() * c.height, 1 + Math.random() * 2, 1 + Math.random()); } };
    draw(); return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); };
  }, []);
  return <canvas ref={ref} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', mixBlendMode: 'screen' }} />;
}
