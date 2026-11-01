// Her view when the body runs on its own: the background mind, polled. (Inside the Quiet Garden page the page's own view is used.)
import { store } from './store.js';

export function daemonView(base) {
  base = base.replace(/\/$/, ''); let view = null, err = '';
  const poll = async () => {
    try {
      const s = await (await fetch(base + '/state')).json(), g = s.graph;
      view = { n: s.n, nodes: g.nodes.map((n) => ({ ...n, pos: { x: n.x, y: n.y } })), edges: g.edges.map(([a, b, age]) => ({ a, b, age })), maxAge: g.maxAge, winner: s.winner, last: s.last, stats: s.stats, rows: [], placeName: s.placeName };
      err = '';
    } catch (e) { err = 'no mind at ' + base; }
    store.error = err;
  };
  poll(); const t = setInterval(poll, 1000);
  return { getView: () => view, stop: () => clearInterval(t) };
}

// a phone's orientation, relayed by the mind (POST /orient from the phone page, GET /orient here)
export function orientPoll(base, hz = 20) {
  base = base.replace(/\/$/, '');
  const t = setInterval(async () => {
    try {
      const r = await (await fetch(base + '/orient')).json(), o = store.orient;
      if (r && r.seq !== undefined && o.seq !== r.seq) { if (o.seq !== undefined) o.a0 = null; o.seq = r.seq; }   // the phone's RECENTRE
      if (r && Number.isFinite(r.alpha) && Date.now() - r.at < 3000) { o.alpha = r.alpha; o.beta = r.beta; o.gamma = r.gamma; o.at = performance.now(); o.active = true; o.status = 'phone connected'; }
      else if (o.active && performance.now() - o.at > 3000) { o.active = false; o.a0 = null; o.status = 'phone idle'; }
    } catch { /* the next one */ }
  }, 1000 / hz);
  return () => clearInterval(t);
}
