// GET /api/grumbles?lat=..&lon=..   what the city's machinery is grumbling about near here, right now.
// Real and live: lines that are not running as they should, and roadworks, from TfL's open data (London only).
// Nothing is invented and nothing about people: delays, signal failures, temporary lights. Powered by TfL Open Data.
// The position is rounded to about 100 m, the answers are cached for a few minutes.
const { json, distanceM, timedFetch, UA } = require('./_util');

const TIMEOUT_MS = 6000;
const TTL_MS = 3 * 60000;

const caches = new Map();
function cached(name, key, make) {
  const store = caches.get(name) || caches.set(name, new Map()).get(name);
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = make();
  store.set(key, { at: Date.now(), value });
  value.catch(() => store.delete(key));
  return value;
}

const get = async (url) => {
  const r = await timedFetch(url, { headers: { 'user-agent': UA } }, TIMEOUT_MS);
  if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
  return r.json();
};

const tidy = (s, n) =>
  String(s || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/&[a-z]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

// "[A3] WANDSWORTH HIGH STREET (SW18 ) (Wandsworth)" -> "Wandsworth High Street"
function prettyPlace(s) {
  const t = tidy(s, 120).replace(/\[[^\]]*\]\s*/g, '').replace(/\s*\([A-Z0-9 ]{2,8}\)\s*/g, ' ').replace(/\s*\([^)]*\)\s*$/g, '').trim();
  return t.toLowerCase().replace(/(^|\s)([a-z])/g, (m, a, b) => a + b.toUpperCase());
}

// lines that serve the stations near here, and any of them that is not running well
async function lineGrumbles(lat, lon) {
  const stops = await cached('stops', `${lat},${lon}`, () =>
    get(`https://api.tfl.gov.uk/StopPoint?lat=${lat}&lon=${lon}&stopTypes=NaptanMetroStation,NaptanRailStation&radius=1500`)
  );
  const lines = new Map();
  for (const s of (stops.stopPoints || []).slice(0, 8)) {
    for (const l of s.lines || []) if (!lines.has(l.id)) lines.set(l.id, { name: l.name, station: s.commonName, distance_m: Math.round(s.distance || 0) });
  }
  const ids = [...lines.keys()].slice(0, 8);
  if (!ids.length) return [];
  const status = await cached('status', ids.join(','), () => get(`https://api.tfl.gov.uk/Line/${ids.join(',')}/Status`));
  const out = [];
  for (const line of status || []) {
    for (const st of line.lineStatuses || []) {
      if (/good service/i.test(st.statusSeverityDescription)) continue;
      const near = lines.get(line.id) || {};
      const text = tidy(st.reason, 220) || `${line.name}: ${st.statusSeverityDescription}`;
      if (text.length < 20) continue;
      out.push({
        kind: 'line',
        text,
        status: st.statusSeverityDescription,
        near: near.station || null,
        distance_m: near.distance_m ?? null,
      });
    }
  }
  return out;
}

// roadworks and closures within reach
async function roadGrumbles(lat, lon, radius = 900) {
  const all = await cached('roads', 'all', () => get('https://api.tfl.gov.uk/Road/all/Disruption?stripContent=true'));
  const out = [];
  for (const d of all || []) {
    const pt = String(d.point || '').match(/-?\d+\.\d+/g);
    if (!pt || pt.length < 2) continue;
    const dist = distanceM(lat, lon, Number(pt[1]), Number(pt[0]));
    if (dist > radius) continue;
    out.push({
      kind: 'roadworks',
      text: tidy(d.currentUpdate, 120) || 'expect delays',
      where: prettyPlace(d.location),
      what: tidy(d.comments, 200),
      severity: d.severity || null,
      until: d.endDateTime ? String(d.endDateTime).slice(0, 10) : null,
      distance_m: Math.round(dist),
    });
  }
  out.sort((a, b) => a.distance_m - b.distance_m);
  return out;
}

async function gather(lat, lon) {
  const [lines, roads] = await Promise.allSettled([lineGrumbles(lat, lon), roadGrumbles(lat, lon)]);
  const grumbles = [
    ...(lines.status === 'fulfilled' ? lines.value : []),
    ...(roads.status === 'fulfilled' ? roads.value.slice(0, 3) : []),
  ].slice(0, 6);
  return { sources: { tfl_lines: lines.status === 'fulfilled', tfl_roads: roads.status === 'fulfilled' }, grumbles, credit: 'Powered by TfL Open Data' };
}

async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  const lat = Number(url.searchParams.get('lat'));
  const lon = Number(url.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return json(res, 400, { error: 'lat and lon required' });
  }
  try {
    const out = await gather(Math.round(lat * 1000) / 1000, Math.round(lon * 1000) / 1000);
    json(res, 200, out, { 'cache-control': 'public, s-maxage=180, stale-while-revalidate=600' });
  } catch (e) {
    json(res, 502, { error: 'grumbles failed: ' + (e && e.message) });
  }
}

module.exports = handler;
Object.assign(module.exports, { gather, prettyPlace, tidy });
