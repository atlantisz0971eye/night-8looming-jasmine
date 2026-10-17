// GET /api/nearby?lat=..&lon=..[&radius=120][&google=1]
// Open data by default (OpenStreetMap, Wikipedia). Google Places reviews only when the caller
// is unlocked, a key is configured and google=1 is passed. Google content is never stored or cached.
const { json, hasAccess, distanceM, timedFetch, UA } = require('./_util');

const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const WIKI = 'https://en.wikipedia.org/w/api.php';

function kindOf(tags) {
  return (
    tags.amenity || tags.shop || tags.tourism || tags.leisure || tags.historic || tags.building || 'place'
  ).replace(/_/g, ' ');
}

function osmFacts(tags) {
  const facts = [];
  if (tags.cuisine) facts.push(`cuisine: ${tags.cuisine.replace(/;/g, ', ')}`);
  if (tags.opening_hours) facts.push(`opening hours: ${tags.opening_hours}`);
  if (tags.start_date) facts.push(`dated: ${tags.start_date}`);
  if (tags.religion) facts.push(`religion: ${tags.religion}${tags.denomination ? ' / ' + tags.denomination : ''}`);
  if (tags.description) facts.push(`description: ${tags.description}`);
  if (tags.operator) facts.push(`operator: ${tags.operator}`);
  return facts;
}

async function overpass(lat, lon, radius) {
  const q = `[out:json][timeout:8];(
    nwr(around:${radius},${lat},${lon})[name][amenity];
    nwr(around:${radius},${lat},${lon})[name][shop];
    nwr(around:${radius},${lat},${lon})[name][tourism];
    nwr(around:${radius},${lat},${lon})[name][leisure];
    nwr(around:${radius},${lat},${lon})[name][historic];
  );out center tags 30;`;
  // The public Overpass servers are often overloaded, so ask several and take the first good answer.
  const data = await Promise.any(
    OVERPASS.map(async (endpoint) => {
      const r = await timedFetch(
        endpoint,
        {
          method: 'POST',
          headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded' },
          body: 'data=' + encodeURIComponent(q),
        },
        7000
      );
      if (!r.ok) throw new Error('overpass ' + r.status);
      return r.json();
    })
  ).catch(() => {
    throw new Error('overpass unavailable');
  });
  return (data.elements || [])
    .map((el) => {
      const c = el.center || { lat: el.lat, lon: el.lon };
      if (!el.tags || c.lat === undefined) return null;
      return {
        source: 'osm',
        name: el.tags.name,
        kind: kindOf(el.tags),
        distance_m: Math.round(distanceM(lat, lon, c.lat, c.lon)),
        facts: osmFacts(el.tags),
        reviews: [],
      };
    })
    .filter(Boolean);
}

async function wikipedia(lat, lon, radius) {
  const g = new URL(WIKI);
  g.search = new URLSearchParams({
    action: 'query', list: 'geosearch', gscoord: `${lat}|${lon}`, gsradius: String(Math.min(radius * 2, 400)),
    gslimit: '4', format: 'json',
  });
  const r = await timedFetch(g, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error('wikipedia ' + r.status);
  const hits = (await r.json()).query.geosearch;
  if (!hits.length) return [];
  const e = new URL(WIKI);
  e.search = new URLSearchParams({
    action: 'query', prop: 'extracts', exintro: '1', explaintext: '1', exchars: '450', format: 'json',
    pageids: hits.map((h) => h.pageid).join('|'),
  });
  const er = await timedFetch(e, { headers: { 'user-agent': UA } });
  const pages = er.ok ? (await er.json()).query.pages : {};
  return hits.map((h) => ({
    source: 'wikipedia',
    name: h.title,
    kind: 'landmark',
    distance_m: Math.round(h.dist),
    facts: pages[h.pageid] && pages[h.pageid].extract ? [pages[h.pageid].extract.replace(/\s+/g, ' ').trim()] : [],
    reviews: [],
  }));
}

async function googlePlaces(lat, lon, radius) {
  const r = await timedFetch('https://places.googleapis.com/v1/places:searchNearby', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': process.env.GOOGLE_PLACES_API_KEY,
      'x-goog-fieldmask':
        'places.displayName,places.primaryType,places.rating,places.location,places.reviews.rating,places.reviews.text',
    },
    body: JSON.stringify({
      maxResultCount: 5,
      rankPreference: 'DISTANCE',
      locationRestriction: { circle: { center: { latitude: lat, longitude: lon }, radius } },
    }),
  });
  if (!r.ok) throw new Error('google ' + r.status);
  const data = await r.json();
  return (data.places || []).map((p) => ({
    source: 'google',
    name: p.displayName && p.displayName.text,
    kind: (p.primaryType || 'place').replace(/_/g, ' '),
    distance_m: p.location ? Math.round(distanceM(lat, lon, p.location.latitude, p.location.longitude)) : null,
    facts: p.rating ? [`rating: ${p.rating} out of 5`] : [],
    // text only: no author names, trimmed
    reviews: (p.reviews || [])
      .filter((v) => v.text && v.text.text)
      .slice(0, 3)
      .map((v) => ({ rating: v.rating, text: v.text.text.replace(/\s+/g, ' ').trim().slice(0, 280) })),
  }));
}

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const lat = Number(url.searchParams.get('lat'));
  const lon = Number(url.searchParams.get('lon'));
  const radius = Math.min(Math.max(Number(url.searchParams.get('radius')) || 120, 30), 250);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return json(res, 400, { error: 'lat and lon required' });
  }
  const wantGoogle = url.searchParams.get('google') === '1' && hasAccess(req) && process.env.GOOGLE_PLACES_API_KEY;
  const jobs = [overpass(lat, lon, radius), wikipedia(lat, lon, radius)];
  if (wantGoogle) jobs.push(googlePlaces(lat, lon, radius));
  const settled = await Promise.allSettled(jobs);
  const errors = settled.filter((s) => s.status === 'rejected').map((s) => String(s.reason && s.reason.message));
  const places = settled
    .filter((s) => s.status === 'fulfilled')
    .flatMap((s) => s.value)
    .filter((p) => p.name)
    .sort((a, b) => (a.distance_m ?? 1e9) - (b.distance_m ?? 1e9))
    .slice(0, 12);
  json(res, 200, { lat, lon, radius, google: Boolean(wantGoogle), places, errors });
};
