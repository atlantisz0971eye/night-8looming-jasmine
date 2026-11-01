import React, { useEffect } from 'react';
import BodyApp from './BodyApp.jsx';
import { store } from './store.js';
import { daemonView, orientPoll } from './bridge.js';
import { startFake } from './camera/camera.js';

// on its own: the body of the mind that runs in the background (?live=http://127.0.0.1:8766, the default)
export default function App() {
  useEffect(() => {
    const q = new URLSearchParams(location.search), base = q.get('live') || 'http://127.0.0.1:8766', d = daemonView(base);
    store.getView = d.getView; store.orbit = true; store.orient.flip = q.get('gyroflip') === '1';
    const stopOrient = q.get('gyro') === '0' ? () => {} : orientPoll(base);
    if (q.get('fakecam')) startFake();
    return () => { d.stop(); stopOrient(); };
  }, []);
  return <div className="yasmine-body"><BodyApp /></div>;
}
