// GET /api/world?lat=..&lon=..   what the world around the listener is like right now.
// Weather and the light (Open-Meteo), the air (Open-Meteo), the moon (worked out here), the season, public holidays
// (Nager.Date), observances and what happened on this day (Wikipedia), and the place's name (OpenStreetMap
// Nominatim). All free, no keys. Coordinates are rounded to about a kilometre before anything is asked of anyone,
// and the answer is cached, so the listener is never pinned down more finely than a neighbourhood.
const { json, timedFetch, UA } = require('./_util');

const SOURCE_TIMEOUT_MS = 6000;

// ---- small caches, shared by requests on the same warm instance ----
const caches = new Map();
function cached(name, key, ttlMs, make) {
  const store = caches.get(name) || caches.set(name, new Map()).get(name);
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  const value = make();
  store.set(key, { at: Date.now(), value });
  value.catch(() => store.delete(key)); // do not remember a failure
  return value;
}

const round2 = (x) => Math.round(x * 100) / 100;
const get = async (url, headers = {}) => {
  const r = await timedFetch(url, { headers: { 'user-agent': UA, ...headers } }, SOURCE_TIMEOUT_MS);
  if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
  return r.json();
};

// ---- local time: Open-Meteo gives local times without an offset ("2026-10-18T00:45"), so they are read as plain numbers ----
const parseLocal = (s) => {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(String(s));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : NaN;
};
const hhmm = (ms) => new Date(ms).toISOString().slice(11, 16);
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// ---- words for numbers ----
const WMO = {
  0: 'clear sky', 1: 'mostly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'freezing fog',
  51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle', 56: 'freezing drizzle', 57: 'freezing drizzle',
  61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'freezing rain',
  71: 'light snow', 73: 'snow', 75: 'heavy snow', 77: 'snow grains', 80: 'light showers', 81: 'showers', 82: 'heavy showers',
  85: 'snow showers', 86: 'heavy snow showers', 95: 'thunderstorm', 96: 'thunderstorm with hail', 99: 'thunderstorm with hail',
};
const wetCode = (c) => (c >= 51 && c <= 67) || (c >= 71 && c <= 77) || (c >= 80 && c <= 99);

function windWords(kmh) {
  if (kmh < 2) return 'no wind';
  if (kmh < 12) return 'a light breeze';
  if (kmh < 20) return 'a breeze';
  if (kmh < 29) return 'a fresh wind';
  if (kmh < 50) return 'a strong wind';
  return 'a gale';
}
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const from = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

function airWords(eaqi) {
  if (eaqi == null) return null;
  if (eaqi <= 20) return 'very clean';
  if (eaqi <= 40) return 'clean';
  if (eaqi <= 60) return 'fair';
  if (eaqi <= 80) return 'a bit heavy';
  if (eaqi <= 100) return 'poor';
  return 'bad';
}

// ---- the moon, worked out from the date (good to about a day) ----
const SYNODIC = 29.530588853;
const NEW_MOON_2000 = Date.UTC(2000, 0, 6, 18, 14); // a known new moon
function moonAt(ms) {
  const days = (ms - NEW_MOON_2000) / 86400000;
  const f = (((days / SYNODIC) % 1) + 1) % 1;
  const name =
    f < 0.03 || f >= 0.97 ? 'new moon' : f < 0.22 ? 'waxing crescent' : f < 0.28 ? 'first quarter' : f < 0.47 ? 'waxing gibbous' :
    f < 0.53 ? 'full moon' : f < 0.72 ? 'waning gibbous' : f < 0.78 ? 'last quarter' : 'waning crescent';
  const illumination = Math.round(((1 - Math.cos(2 * Math.PI * f)) / 2) * 100);
  const untilFull = (((0.5 - f) % 1) + 1) % 1 * SYNODIC;
  const untilNew = (((1 - f) % 1) + 1) % 1 * SYNODIC;
  return { phase: name, illumination_pct: illumination, days_to_full: Math.round(untilFull), days_to_new: Math.round(untilNew) };
}

// ---- the season and the turning points of the year (equinoxes and solstices, good to a day) ----
function seasonAt(lat, month /* 1-12 */, day) {
  const north = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][month - 1];
  const flip = { winter: 'summer', summer: 'winter', spring: 'autumn', autumn: 'spring' };
  const season = lat >= 0 ? north : flip[north];
  const names = lat >= 0
    ? ['the spring equinox', 'the summer solstice', 'the autumn equinox', 'the winter solstice']
    : ['the autumn equinox', 'the winter solstice', 'the spring equinox', 'the summer solstice'];
  const points = [[3, 20, names[0]], [6, 21, names[1]], [9, 22, names[2]], [12, 21, names[3]]];
  const here = Date.UTC(2001, month - 1, day);
  let next = null;
  for (const [m, d, label] of points) {
    let t = Date.UTC(2001, m - 1, d);
    if (t < here) t = Date.UTC(2002, m - 1, d);
    const n = Math.round((t - here) / 86400000);
    if (!next || n < next.in_days) next = { name: label, in_days: n };
  }
  return { season, next_turning_point: next };
}

// ---- the light ----
function lightAt(nowMs, sunriseMs, sunsetMs) {
  const min = (ms) => Math.round(ms / 60000);
  const toSunset = min(sunsetMs - nowMs);
  const sinceSunrise = min(nowMs - sunriseMs);
  let phase;
  if (nowMs < sunriseMs - 45 * 60000) phase = 'night';
  else if (nowMs < sunriseMs) phase = 'first light';
  else if (sinceSunrise < 60) phase = 'early light';
  else if (toSunset > 60) phase = 'full daylight';
  else if (toSunset > 0) phase = 'golden hour';
  else if (toSunset > -45) phase = 'dusk';
  else phase = 'night';
  return {
    phase,
    minutes_to_sunset: toSunset > 0 && toSunset <= 240 ? toSunset : null,
    minutes_since_sunset: toSunset <= 0 && toSunset > -120 ? -toSunset : null,
    minutes_to_sunrise: nowMs < sunriseMs ? min(sunriseMs - nowMs) : null,
  };
}

// ---- rain coming, or going: the next few hours ----
function nextHours(hourly, nowMs, hours = 6) {
  const out = { rain_from: null, rain_until: null, outlook: null };
  const times = hourly.time.map(parseLocal);
  let start = times.findIndex((t) => t >= nowMs - 30 * 60000);
  if (start < 0) return out;
  const isWet = (i) => (hourly.precipitation[i] ?? 0) >= 0.2 || (hourly.precipitation_probability?.[i] ?? 0) >= 60;
  const nowWet = isWet(start);
  for (let i = start + 1; i <= Math.min(start + hours, times.length - 1); i++) {
    if (!nowWet && isWet(i)) {
      out.rain_from = hhmm(times[i]);
      out.outlook = `rain expected from about ${out.rain_from}`;
      break;
    }
    if (nowWet && !isWet(i)) {
      out.rain_until = hhmm(times[i]);
      out.outlook = `the rain should ease by about ${out.rain_until}`;
      break;
    }
  }
  if (!out.outlook) out.outlook = nowWet ? 'rain for the next few hours' : 'dry for the next few hours';
  return out;
}

// ---- history lines: leave out anything about deaths, attacks and the like ----
const SENSITIVE = /\b(kill|killed|killing|died|dies|death|dead|murder|massacre|assassinat|execut|attack|bomb|terror|hostage|suicide|shot|shoot|genocide|war|battle|invasion|invaded|crash|disaster|epidemic|plague|famine|riot|protest|abuse|rape|torture|slave)/i;
function safeHistory(events, limit = 4) {
  const out = [];
  for (const e of events || []) {
    const text = String(e.text || '').replace(/\s+/g, ' ').trim();
    if (!text || SENSITIVE.test(text) || text.length > 220) continue;
    out.push({ year: e.year, text });
    if (out.length >= limit) break;
  }
  return out;
}

// observances: keep the ones for this country or with no country; drop the long lists of saints' days
function observances(items, countryName, limit = 4) {
  const out = [];
  const country = String(countryName || '').toLowerCase();
  for (const h of items || []) {
    const text = String(h.text || '').replace(/\s+/g, ' ').trim();
    if (!text || /^christian feast day/i.test(text) || /feast day/i.test(text) || text.length > 110) continue;
    const paren = /\(([^)]*)\)\s*$/.exec(text);
    if (paren && !(country && paren[1].toLowerCase().includes(country))) continue;
    out.push(text.replace(/\s*\([^)]*\)\s*$/, ''));
    if (out.length >= limit) break;
  }
  return out;
}

// public holidays: today, tomorrow, and the next few
function holidayInfo(list, localDateMs) {
  const day = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  const names = (h) => (h.localName && h.localName !== h.name ? `${h.localName}` : h.name);
  const mine = (list || []).filter((h) => h.global !== false);
  const today = mine.filter((h) => day(h.date) === localDateMs).map(names);
  const tomorrow = mine.filter((h) => day(h.date) === localDateMs + 86400000).map(names);
  const upcoming = mine
    .map((h) => ({ name: names(h), in_days: Math.round((day(h.date) - localDateMs) / 86400000) }))
    .filter((h) => h.in_days > 1 && h.in_days <= 90)
    .sort((a, b) => a.in_days - b.in_days)
    .slice(0, 3);
  return { today, tomorrow, upcoming };
}

// ---- the sources ----
const forecast = (lat, lon) =>
  cached('forecast', `${lat},${lon}`, 10 * 60000, () =>
    get(
      'https://api.open-meteo.com/v1/forecast?' +
        new URLSearchParams({
          latitude: lat, longitude: lon, timezone: 'auto', forecast_days: '2', wind_speed_unit: 'kmh',
          current: 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day,visibility',
          hourly: 'precipitation,precipitation_probability,weather_code',
          daily: 'sunrise,sunset,uv_index_max,weather_code,temperature_2m_max,temperature_2m_min',
        })
    )
  );
const air = (lat, lon) =>
  cached('air', `${lat},${lon}`, 30 * 60000, () =>
    get(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=european_aqi,pm2_5&timezone=auto`)
  );
const placeName = (lat, lon) =>
  cached('place', `${Math.round(lat * 20)},${Math.round(lon * 20)}`, 24 * 3600000, () =>
    get(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&zoom=14&format=jsonv2&accept-language=en`)
  );
const holidaysFor = (cc, year) =>
  cached('holidays', `${cc}${year}`, 24 * 3600000, () => get(`https://date.nager.at/api/v3/PublicHolidays/${year}/${cc}`));
const onThisDay = (kind, mm, dd) =>
  cached('otd' + kind, `${mm}-${dd}`, 12 * 3600000, () =>
    get(`https://api.wikimedia.org/feed/v1/wikipedia/en/onthisday/${kind}/${mm}/${dd}`)
  );

// ---- put it together ----
async function gather(lat, lon) {
  const [fc, aq, place] = await Promise.allSettled([forecast(lat, lon), air(lat, lon), placeName(lat, lon)]);
  const sources = { weather: fc.status === 'fulfilled', air: aq.status === 'fulfilled', place: place.status === 'fulfilled' };
  const world = { sources };

  // where
  const addr = place.status === 'fulfilled' ? place.value.address || {} : {};
  const cc = (addr.country_code || '').toUpperCase();
  world.place = {
    area: addr.suburb || addr.neighbourhood || addr.village || addr.town || addr.city_district || null,
    district: addr.city_district && addr.city_district !== addr.suburb ? addr.city_district : null,
    city: addr.city || addr.town || null,
    country: addr.country || null,
  };

  // when and what the weather is
  let nowMs = Date.now();
  let tz = null;
  if (fc.status === 'fulfilled') {
    const f = fc.value;
    nowMs = parseLocal(f.current.time);
    tz = f.timezone;
    const c = f.current;
    const code = c.weather_code;
    const dry = !wetCode(code) && (c.precipitation ?? 0) < 0.1;
    world.weather = {
      summary: WMO[code] || 'unsettled',
      temp_c: Math.round(c.temperature_2m),
      feels_like_c: Math.round(c.apparent_temperature),
      wind: `${windWords(c.wind_speed_10m)}${c.wind_speed_10m >= 2 ? ' from the ' + from(c.wind_direction_10m) : ''}`,
      gusts_kmh: Math.round(c.wind_gusts_10m),
      humidity_pct: c.relative_humidity_2m,
      cloud_pct: c.cloud_cover,
      visibility_km: c.visibility != null ? Math.round(c.visibility / 1000) : null,
      raining_now: !dry,
      today: `${WMO[f.daily.weather_code[0]] || 'unsettled'}, ${Math.round(f.daily.temperature_2m_min[0])} to ${Math.round(f.daily.temperature_2m_max[0])} degrees`,
      uv_max: f.daily.uv_index_max[0],
      ...nextHours(f.hourly, nowMs),
    };
    world.light = lightAt(nowMs, parseLocal(f.daily.sunrise[0]), parseLocal(f.daily.sunset[0]));
    world.light.sunrise = f.daily.sunrise[0].slice(11);
    world.light.sunset = f.daily.sunset[0].slice(11);
  }
  if (aq.status === 'fulfilled' && aq.value.current) {
    world.air = { quality: airWords(aq.value.current.european_aqi), pm2_5: aq.value.current.pm2_5 };
  }

  // the date, the season, the moon
  const d = new Date(nowMs);
  const month = d.getUTCMonth() + 1;
  const dom = d.getUTCDate();
  world.time = {
    local: new Date(nowMs).toISOString().slice(0, 16).replace('T', ' '),
    weekday: WEEKDAYS[d.getUTCDay()],
    date: `${dom} ${MONTHS[month - 1]} ${d.getUTCFullYear()}`,
    timezone: tz,
    ...seasonAt(lat, month, dom),
  };
  world.moon = moonAt(Date.UTC(d.getUTCFullYear(), month - 1, dom, d.getUTCHours(), d.getUTCMinutes()));

  // important dates
  const mm = String(month).padStart(2, '0');
  const dd = String(dom).padStart(2, '0');
  const dayStart = Date.UTC(d.getUTCFullYear(), month - 1, dom);
  const [hol, obs, hist] = await Promise.allSettled([
    cc ? holidaysFor(cc, d.getUTCFullYear()) : Promise.reject(new Error('no country')),
    onThisDay('holidays', mm, dd).then((r) => r.holidays),
    onThisDay('selected', mm, dd).then((r) => r.selected),
  ]);
  world.calendar = {
    ...(hol.status === 'fulfilled' ? holidayInfo(hol.value, dayStart) : { today: [], tomorrow: [], upcoming: [] }),
    observances: obs.status === 'fulfilled' ? observances(obs.value, world.place.country) : [],
    on_this_day: hist.status === 'fulfilled' ? safeHistory(hist.value) : [],
  };
  sources.calendar = hol.status === 'fulfilled';
  sources.history = hist.status === 'fulfilled';
  return world;
}

async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  const lat = Number(url.searchParams.get('lat'));
  const lon = Number(url.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return json(res, 400, { error: 'lat and lon required' });
  }
  try {
    const world = await gather(round2(lat), round2(lon));
    // this is a neighbourhood's weather: let the edge keep it for ten minutes
    json(res, 200, world, { 'cache-control': 'public, s-maxage=600, stale-while-revalidate=1800' });
  } catch (e) {
    json(res, 502, { error: 'world failed: ' + (e && e.message) });
  }
}

module.exports = handler;
Object.assign(module.exports, { gather, moonAt, seasonAt, lightAt, nextHours, safeHistory, observances, holidayInfo, windWords, airWords, clearCaches: () => caches.clear() });
