#!/usr/bin/env node
// Offline test of api/world.js with stubbed sources. Run: node scripts/test_world.js
const assert = require('assert');
const world = require('../api/world');

const day = (y, m, d, h = 0, mi = 0) => Date.UTC(y, m - 1, d, h, mi);

// ---- the moon: known full and new moons, good to a day ----
for (const [label, ms, phase] of [
  ['full moon 2025-10-07', day(2025, 10, 7, 3, 47), 'full moon'],
  ['full moon 2024-10-17', day(2024, 10, 17, 11, 26), 'full moon'],
  ['new moon 2025-10-21', day(2025, 10, 21, 12, 25), 'new moon'],
]) assert.strictEqual(world.moonAt(ms).phase, phase, label);
assert.strictEqual(world.moonAt(day(2025, 10, 6, 12)).phase, 'full moon', 'sixteen hours before: still called full, the band is about a day either side');
const gibbous = world.moonAt(day(2025, 10, 5, 12));
assert.strictEqual(gibbous.phase, 'waxing gibbous');
assert(gibbous.illumination_pct > 90 && gibbous.days_to_full <= 2);
assert(world.moonAt(day(2025, 10, 14, 12)).phase === 'last quarter' || world.moonAt(day(2025, 10, 14, 12)).phase === 'waning gibbous', 'a week after full');

// ---- season and turning points ----
assert.strictEqual(world.seasonAt(51.5, 10, 18).season, 'autumn');
assert.strictEqual(world.seasonAt(-33, 10, 18).season, 'spring', 'seasons flip in the south');
assert.deepStrictEqual(world.seasonAt(51.5, 12, 1).next_turning_point, { name: 'the winter solstice', in_days: 20 });
assert.strictEqual(world.seasonAt(-33, 12, 1).next_turning_point.name, 'the summer solstice');
assert.strictEqual(world.seasonAt(51.5, 12, 30).next_turning_point.name, 'the spring equinox', 'wraps into the next year');

// ---- the light ----
const rise = day(2026, 10, 18, 7, 30);
const set = day(2026, 10, 18, 18, 1);
const light = (h, m) => world.lightAt(day(2026, 10, 18, h, m), rise, set);
assert.strictEqual(light(3, 0).phase, 'night');
assert.strictEqual(light(7, 0).phase, 'first light');
assert.strictEqual(light(7, 45).phase, 'early light');
assert.strictEqual(light(12, 0).phase, 'full daylight');
assert.strictEqual(light(17, 30).phase, 'golden hour');
assert.strictEqual(light(18, 20).phase, 'dusk');
assert.strictEqual(light(20, 0).phase, 'night');
assert.strictEqual(light(17, 30).minutes_to_sunset, 31);
assert.strictEqual(light(18, 21).minutes_since_sunset, 20);
assert.strictEqual(light(3, 0).minutes_to_sunrise, 270);

// ---- rain coming and going ----
const hourly = (wet) => ({
  time: wet.map((_, i) => `2026-10-18T${String(i).padStart(2, '0')}:00`),
  precipitation: wet.map((w) => (w ? 0.8 : 0)),
  precipitation_probability: wet.map((w) => (w ? 80 : 5)),
});
const dryNow = world.nextHours(hourly([0, 0, 0, 0, 1, 1, 0, 0]), day(2026, 10, 18, 1, 10));
assert.strictEqual(dryNow.rain_from, '04:00');
assert(/rain expected from about 04:00/.test(dryNow.outlook));
const wetNow = world.nextHours(hourly([1, 1, 1, 0, 0, 0, 0, 0]), day(2026, 10, 18, 1, 10));
assert.strictEqual(wetNow.rain_until, '03:00');
assert(/ease by about 03:00/.test(wetNow.outlook));
assert.strictEqual(world.nextHours(hourly([0, 0, 0, 0, 0, 0, 0, 0]), day(2026, 10, 18, 1, 10)).outlook, 'dry for the next few hours');

// ---- words ----
assert.strictEqual(world.windWords(0), 'no wind');
assert.strictEqual(world.windWords(15), 'a breeze');
assert.strictEqual(world.windWords(60), 'a gale');
assert.strictEqual(world.airWords(15), 'very clean');
assert.strictEqual(world.airWords(null), null);

// ---- history is filtered, observances too ----
const hist = world.safeHistory([
  { year: 1968, text: 'Bob Beamon set a long jump world record at the Olympics.' },
  { year: 1900, text: 'A bomb attack killed twelve people.' },
  { year: 1700, text: 'The war began.' },
  { year: 1960, text: 'A trumpeter recorded an album in one afternoon.' },
  { year: 1999, text: 'x'.repeat(300) },
]);
assert.deepStrictEqual(hist.map((h) => h.year), [1968, 1960], 'deaths, attacks, war and very long ones are left out');
const obs = world.observances(
  [{ text: 'Alaska Day (Alaska, United States)' }, { text: 'Christian feast day:\nLuke the Evangelist' }, { text: 'World Menopause Day' }, { text: 'Chulalongkorn Day (Thailand)' }, { text: 'Heroes Day (United Kingdom)' }],
  'United Kingdom'
);
assert.deepStrictEqual(obs, ['World Menopause Day', 'Heroes Day'], 'feast days and other countries are left out');

// ---- public holidays ----
const list = [
  { date: '2026-10-19', localName: 'A Monday', name: 'A Monday', global: true },
  { date: '2026-10-20', localName: 'Tomorrow Day', name: 'Tomorrow Day', global: true },
  { date: '2026-10-25', localName: 'Scottish Thing', name: 'Scottish Thing', global: false },
  { date: '2026-12-25', localName: 'Christmas Day', name: 'Christmas Day', global: true },
  { date: '2026-12-28', localName: 'Boxing Day', name: "St. Stephen's Day", global: true },
  { date: '2027-05-01', localName: 'Far', name: 'Far', global: true },
];
const h = world.holidayInfo(list, day(2026, 10, 19));
assert.deepStrictEqual(h.today, ['A Monday']);
assert.deepStrictEqual(h.tomorrow, ['Tomorrow Day']);
assert.deepStrictEqual(h.upcoming.map((x) => x.name), ['Christmas Day', 'Boxing Day'], 'upcoming within 90 days, nearest first');
assert(!h.upcoming.some((x) => x.name === 'Scottish Thing'), 'region-only holidays are left out');
assert(!h.upcoming.some((x) => x.name === 'Far'));

// ---- gathering, with stubbed sources ----
const forecastBody = {
  timezone: 'Europe/London',
  current: { time: '2026-10-18T00:45', temperature_2m: 9.5, apparent_temperature: 6.2, relative_humidity_2m: 75, precipitation: 0, weather_code: 0, cloud_cover: 7, wind_speed_10m: 14.8, wind_direction_10m: 358, wind_gusts_10m: 31.7, is_day: 0, visibility: 25340 },
  hourly: { time: Array.from({ length: 24 }, (_, i) => `2026-10-18T${String(i).padStart(2, '0')}:00`), precipitation: Array.from({ length: 24 }, (_, i) => (i >= 4 && i <= 6 ? 1 : 0)), precipitation_probability: Array.from({ length: 24 }, (_, i) => (i >= 4 && i <= 6 ? 80 : 0)) },
  daily: { sunrise: ['2026-10-18T07:30'], sunset: ['2026-10-18T18:01'], uv_index_max: [1.4], weather_code: [61], temperature_2m_max: [14.2], temperature_2m_min: [8] },
};
const urls = [];
function stub(failing = []) {
  urls.length = 0;
  global.fetch = async (u) => {
    const url = String(u);
    urls.push(url);
    const host = new URL(url).host;
    if (failing.includes(host)) return { ok: false, status: 503 };
    const body = {
      'api.open-meteo.com': forecastBody,
      'air-quality-api.open-meteo.com': { current: { european_aqi: 25, pm2_5: 6.1 } },
      'nominatim.openstreetmap.org': { address: { suburb: 'Park Royal', city_district: 'London Borough of Ealing', city: 'Greater London', country: 'United Kingdom', country_code: 'gb' } },
      'date.nager.at': [{ date: '2026-12-25', localName: 'Christmas Day', name: 'Christmas Day', global: true }],
      'api.wikimedia.org': url.includes('holidays') ? { holidays: [{ text: 'World Menopause Day' }] } : { selected: [{ year: 1968, text: 'Bob Beamon set a long jump world record.' }] },
    }[host];
    return { ok: true, status: 200, json: async () => body };
  };
}

(async () => {
  stub();
  const w = await world.gather(51.51, -0.25);
  assert.strictEqual(w.place.area, 'Park Royal');
  assert.strictEqual(w.place.country, 'United Kingdom');
  assert.strictEqual(w.weather.summary, 'clear sky');
  assert.strictEqual(w.weather.temp_c, 10);
  assert.strictEqual(w.weather.feels_like_c, 6);
  assert.strictEqual(w.weather.wind, 'a breeze from the north');
  assert.strictEqual(w.weather.rain_from, '04:00', 'rain coming in a few hours');
  assert.strictEqual(w.weather.outlook, 'rain expected from about 04:00', 'the outlook does not overwrite the description');
  assert.strictEqual(w.weather.today, 'light rain, 8 to 14 degrees');
  assert.strictEqual(w.light.phase, 'night');
  assert.strictEqual(w.light.sunset, '18:01');
  assert.strictEqual(w.air.quality, 'clean');
  assert.strictEqual(w.time.weekday, 'Sunday');
  assert.strictEqual(w.time.date, '18 October 2026');
  assert.strictEqual(w.time.season, 'autumn');
  assert.strictEqual(w.time.local, '2026-10-18 00:45');
  assert(w.moon.phase && w.moon.illumination_pct >= 0);
  assert.deepStrictEqual(w.calendar.upcoming, [{ name: 'Christmas Day', in_days: 68 }]);
  assert.deepStrictEqual(w.calendar.observances, ['World Menopause Day']);
  assert.strictEqual(w.calendar.on_this_day[0].year, 1968);
  assert.deepStrictEqual(w.sources, { weather: true, air: true, place: true, calendar: true, history: true });

  // privacy: what is asked of the other services is the rounded neighbourhood, nothing finer
  const handlerRes = () => { const r = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = JSON.parse(b); } }; return r; };
  stub();
  const res = handlerRes();
  await world({ url: '/api/world?lat=51.50876&lon=-0.26301' }, res);
  assert.strictEqual(res.statusCode, 200);
  assert(urls.every((u) => !/51\.508|0\.263/.test(u)), 'the exact position never leaves our server');
  assert(urls.some((u) => /latitude=51\.51&longitude=-0\.26/.test(u)), 'rounded to two decimals');
  assert(/s-maxage=600/.test(res.headers['cache-control']), 'cached at the edge for a few minutes');

  // a source down: the rest still comes through
  world.clearCaches();
  stub(['api.open-meteo.com', 'api.wikimedia.org']);
  const partial = await world.gather(51.52, -0.3);
  assert.strictEqual(partial.sources.weather, false);
  assert.strictEqual(partial.sources.history, false);
  assert.strictEqual(partial.weather, undefined);
  assert.strictEqual(partial.place.area, 'Park Royal');
  assert.strictEqual(partial.air.quality, 'clean');
  assert.deepStrictEqual(partial.calendar.on_this_day, []);
  assert(partial.time.weekday, 'the date still works from the clock');

  // bad input
  const bad = handlerRes();
  await world({ url: '/api/world?lat=abc&lon=1' }, bad);
  assert.strictEqual(bad.statusCode, 400);
  console.log('world: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
