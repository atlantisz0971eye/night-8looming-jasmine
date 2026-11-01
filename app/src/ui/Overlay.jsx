import React, { useEffect, useState } from 'react';
import { LEGEND } from '@yas/grammar.js';
import { store } from '../store.js';
import { startCamera, startFake, stopCamera } from '../camera/camera.js';
import { startGyro, stopGyro, recentre, gyroSupported } from '../gyro.js';

const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '-');
// the page's controls; `compact` is for when the body sits inside the Quiet Garden page, which has its own text
export default function Overlay({ compact = false }) {
  const [, force] = useState(0), [legend, setLegend] = useState(!compact), [orbit, setOrbit] = useState(store.orbit);
  useEffect(() => { const t = setInterval(() => force((v) => v + 1), 250); const k = (e) => { if (e.key === 'l' || e.key === 'L') setLegend((v) => !v); if (e.key === 'r' || e.key === 'R') store.orient.a0 = null; }; addEventListener('keydown', k); return () => { clearInterval(t); removeEventListener('keydown', k); }; }, []);
  const s = store.state, c = store.cam, o = store.orient, m = store.model.counts();
  const read = !s ? (store.error || 'waiting for her...') : [`window ${s.n}  ·  ${m.rooms} rooms, ${m.edges} corridors`, `energy ${f2(s.energy)}  hunger ${f2(s.hunger)}  frustration ${f2(s.frus)}`, `mood ${f2(s.moodP)}  arousal ${f2(s.A)}  buff ${f2(s.buff)}`].join('\n');
  return (
    <>
      {!compact && <div className="yb-hud yb-title">YASMINE · BODY</div>}
      {!compact && <div className="yb-hud yb-read">{read}</div>}
      {legend && <div className="yb-hud yb-legend">
        <b>HOW TO READ IT</b><br />{LEGEND.map(([n, q, d]) => <span key={n}><b>{n}</b> = {q}: {d}<br /></span>)}<br />
        <b>the building</b>: a room is a concept (bigger = stronger), a corridor an association, the floors the order of birth. A new concept grows; a forgotten one shrinks away.<br />
        <i>chosen, not found:</i> the tower, the breath, the thinning, the pulses (a recall sends one along a corridor picked at random), the human figure she gathers into when she feels well, its arms that follow the people in front of her (one pair more for each person), the eyes that divide with the faces, the phone turning the camera.
      </div>}
      <div className="yb-hud yb-cam">
        {c.mode !== 'off' && <div><span className="dot" />{c.mode === 'fake' ? 'FAKE CAMERA' : 'CAMERA ON'}: only where faces are and where arms point is used; no picture is kept or sent</div>}
        {c.mode !== 'off' && <div>faces {c.faces}  ·  people {c.people.length}{c.model === 'ready' ? '' : c.mode === 'camera' ? '  ·  face model ' + c.model : ''}{c.mode === 'camera' && c.pose !== 'ready' ? '  ·  pose model ' + c.pose : ''}</div>}
        {c.status && <div>{c.status}</div>}
        {o.status && <div>{o.status}{o.active ? '  ·  R to recentre' : ''}</div>}
      </div>
      <div className="yb-hud yb-bar" style={compact ? { right: 'auto', background: 'none' } : undefined}>
        <button className={c.mode === 'camera' ? 'on' : ''} onClick={() => (c.mode === 'camera' ? stopCamera() : startCamera())}>camera</button>
        <button className={c.mode === 'fake' ? 'on' : ''} onClick={() => (c.mode === 'fake' ? stopCamera() : startFake())}>fake camera</button>
        {gyroSupported() && <button className={o.active ? 'on' : ''} onClick={() => (o.active ? stopGyro() : startGyro())}>gyro</button>}
        <button className={orbit ? 'on' : ''} onClick={() => { store.orbit = !store.orbit; setOrbit(store.orbit); }}>orbit</button>
        <button onClick={() => setLegend((v) => !v)}>legend (L)</button>
      </div>
    </>
  );
}
