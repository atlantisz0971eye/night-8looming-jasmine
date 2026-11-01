import React, { useEffect, useState } from 'react';
import { LEGEND } from '@yas/grammar.js';
import { store } from '../store.js';
import { startCamera, startFake, stopCamera, setFeed, setFakeLight } from '../camera/camera.js';

const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '-');
export default function Overlay() {
  const [, force] = useState(0), [legend, setLegend] = useState(true);
  useEffect(() => { const t = setInterval(() => force((v) => v + 1), 200); const k = (e) => { if (e.key === 'l' || e.key === 'L') setLegend((v) => !v); }; addEventListener('keydown', k); return () => { clearInterval(t); removeEventListener('keydown', k); }; }, []);
  const s = store.state, c = store.cam, live = store.mode === 'live', rep = store.replay;
  const read = !s ? (store.liveError || 'loading...') : [
    live ? `window ${s.n}  ·  ${store.live && store.live.place ? store.live.place : ''}` : `window ${Math.round(s.n)}  ·  ${(s.n * 10 / 3600).toFixed(1)} h of her time`,
    `energy ${f2(s.energy)}  hunger ${f2(s.hunger)}  frustration ${f2(s.frus)}`, `mood ${f2(s.moodP)}  arousal ${f2(s.A)}  buff ${f2(s.buff)}`].join('\n');
  return (
    <>
      <div className="hud" id="title">YASMINE · BODY</div>
      <div className="hud" id="read">{read}</div>
      {legend && <div className="hud" id="legend">
        <b>HOW TO READ IT</b><br />{LEGEND.map(([n, q, d]) => <span key={n}><b>{n}</b> = {q}: {d}<br /></span>)}<br />
        <b>behind</b>: the garden of dots, her concepts as glyphs and their associations as dotted lines.<br />
        <b>the building</b>: a room is a concept (bigger = stronger), a corridor an association, the floors the order of birth, new tissue glows.<br />
        <b>the audience</b>: the eye turns towards the nearest face, the pupil closes in a bright room; with the switch on, the room's light and movement are given to her as her sense.<br />
        <i>chosen, not found:</i> the tower, the breath, the thinning, the pulses (a recall sends one along a corridor picked at random), the eye's gaze and pupil.
      </div>}
      <div className="hud" id="cam">
        {c.mode !== 'off' && <div><span className="dot" />{c.mode === 'fake' ? 'FAKE CAMERA' : 'CAMERA ON'}: only numbers are used, no picture is kept or sent</div>}
        {c.mode !== 'off' && <div>faces {c.faces}  ·  light {f2(c.light)} (vs usual {f2(c.lightRel)})  ·  movement {f2(c.motion)}{c.model === 'ready' ? '' : c.mode === 'camera' ? '  ·  face model ' + c.model : ''}</div>}
        {c.feed && <div>giving her the room: {c.sent} windows sent</div>}
        {c.status && <div>{c.status}</div>}
      </div>
      <div className="hud" id="bar">
        {!live && <><button onClick={() => { store.playing = !store.playing; }}>{store.playing ? 'pause' : 'play'}</button>
          <select defaultValue="120" onChange={(e) => { store.speed = Number(e.target.value); }}><option value="40">x1 slow</option><option value="120">x3</option><option value="400">x10</option></select>
          <input className="grow" type="range" min="0" max={rep ? rep.meta.windows : 1} value={Math.round(store.n)} onChange={(e) => { store.n = Number(e.target.value); }} /></>}
        {live && <span className="grow" style={{ color: 'var(--dim)' }}>live: {store.liveUrl}</span>}
        <button className={c.mode === 'camera' ? 'on' : ''} onClick={() => (c.mode === 'camera' ? stopCamera() : startCamera())}>camera</button>
        <button className={c.mode === 'fake' ? 'on' : ''} onClick={() => (c.mode === 'fake' ? stopCamera() : startFake())}>fake camera</button>
        {c.mode === 'fake' && <input type="range" min="0" max="1" step="0.01" value={c.light} onChange={(e) => setFakeLight(Number(e.target.value))} title="the light of the room" />}
        {live && <button className={c.feed ? 'on' : ''} disabled={c.mode === 'off'} onClick={() => setFeed(!c.feed)}>give her the room</button>}
        <button onClick={() => setLegend((v) => !v)}>legend (L)</button>
      </div>
    </>
  );
}
