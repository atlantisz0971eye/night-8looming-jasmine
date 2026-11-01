// The trail map: MapLibre drawing OpenStreetMap vector tiles (served free by OpenFreeMap) in black, red and green.
// No keys, no accounts. Data: © OpenStreetMap contributors (ODbL), tiles by OpenFreeMap / OpenMapTiles.

import { CLASS_WEIGHT } from './heat.js';

const TILES = 'https://tiles.openfreemap.org/planet';
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

const C = {
  ground: '#040807',
  wood: '#0a2a1c',
  park: '#0d3a26',
  water: '#02130d',
  waterLine: '#1b6b45',
  buildingFill: '#140d0e',
  buildingEdge: '#4a1218',
  major: '#e0121f',
  mid: '#b3101c',
  minor: '#6b0b13',
  rail: '#efe6d2',
  cream: '#efe6d2',
  neon: '#3dff8f',
  black: '#050606',
};

const byClass = (...cls) => ['in', ['get', 'class'], ['literal', cls]];

// POI classes worth drawing, in three groups. Anything else (gates, bins, bollards, parking, ATMs, offices...) is hidden.
const LANDMARK = ['railway', 'museum', 'castle', 'monument', 'theatre', 'cinema', 'library', 'place_of_worship', 'art_gallery', 'town_hall', 'information', 'cemetery', 'garden', 'zoo', 'attraction', 'stadium', 'lodging'];
const FOOD = ['restaurant', 'cafe', 'bar', 'beer', 'pub', 'fast_food', 'ice_cream', 'bakery'];
const SHOP = ['shop', 'grocery', 'clothing_store', 'butcher', 'alcohol_shop', 'bicycle', 'music', 'bookstore', 'florist', 'record'];
const ALL_POI = [...LANDMARK, ...FOOD, ...SHOP];
const poiFilter = (list) => ['in', ['get', 'class'], ['literal', list]];

// Layers follow the OpenMapTiles schema that OpenFreeMap serves.
function baseLayers() {
  return [
    { id: 'bg', type: 'background', paint: { 'background-color': C.ground } },
    {
      id: 'landuse', type: 'fill', source: 'omt', 'source-layer': 'landuse',
      filter: byClass('residential', 'suburb', 'neighbourhood'),
      paint: { 'fill-color': '#08100d', 'fill-opacity': 0.9 },
    },
    {
      id: 'landcover', type: 'fill', source: 'omt', 'source-layer': 'landcover',
      filter: byClass('wood', 'grass', 'farmland'),
      paint: { 'fill-color': C.wood, 'fill-opacity': 0.75 },
    },
    {
      id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park',
      paint: { 'fill-color': C.park, 'fill-opacity': 0.85 },
    },
    {
      id: 'park-edge', type: 'line', source: 'omt', 'source-layer': 'park', minzoom: 14,
      paint: { 'line-color': C.waterLine, 'line-width': 1, 'line-opacity': 0.6 },
    },
    { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': C.water } },
    {
      id: 'water-edge', type: 'line', source: 'omt', 'source-layer': 'water',
      paint: { 'line-color': C.waterLine, 'line-width': 1, 'line-opacity': 0.8 },
    },
    {
      id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway',
      paint: { 'line-color': C.waterLine, 'line-width': 1.2 },
    },
    {
      id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14.5,
      paint: { 'fill-color': C.buildingFill, 'fill-outline-color': C.buildingEdge },
    },
    // roads: glow first, then the line itself
    {
      id: 'road-glow', type: 'line', source: 'omt', 'source-layer': 'transportation',
      filter: byClass('motorway', 'trunk', 'primary', 'secondary'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': C.major, 'line-opacity': 0.22, 'line-blur': 6,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 4, 16, 14],
      },
    },
    {
      id: 'road-minor', type: 'line', source: 'omt', 'source-layer': 'transportation',
      filter: byClass('minor', 'service', 'track', 'tertiary'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['match', ['get', 'class'], 'tertiary', C.mid, C.minor],
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.6, 16, ['match', ['get', 'class'], 'tertiary', 5, 3]],
      },
    },
    {
      id: 'road-major', type: 'line', source: 'omt', 'source-layer': 'transportation',
      filter: byClass('motorway', 'trunk', 'primary', 'secondary'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['match', ['get', 'class'], 'secondary', C.mid, C.major],
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.4, 16, ['match', ['get', 'class'], 'secondary', 6, 9]],
      },
    },
    {
      id: 'path', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 14,
      filter: byClass('path', 'pedestrian'),
      paint: { 'line-color': C.cream, 'line-opacity': 0.35, 'line-width': 1, 'line-dasharray': [2, 2] },
    },
    {
      id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation',
      filter: byClass('rail', 'transit'),
      paint: { 'line-color': C.rail, 'line-opacity': 0.5, 'line-width': 1.4, 'line-dasharray': [3, 2] },
    },
    {
      id: 'road-names', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 14.5,
      layout: {
        'symbol-placement': 'line',
        'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 14.5, 9, 17, 12],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.12,
      },
      paint: { 'text-color': C.cream, 'text-halo-color': C.black, 'text-halo-width': 1.6 },
    },
    // the world seen from far out: borders, countries, cities
    {
      id: 'borders', type: 'line', source: 'omt', 'source-layer': 'boundary', maxzoom: 9,
      filter: ['==', ['get', 'admin_level'], 2],
      paint: { 'line-color': C.major, 'line-opacity': 0.7, 'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.6, 8, 1.6] },
    },
    {
      id: 'country-names', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 1, maxzoom: 7,
      filter: byClass('country'),
      layout: {
        'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 1, 9, 6, 20],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.2,
      },
      paint: { 'text-color': C.cream, 'text-halo-color': C.black, 'text-halo-width': 1.6, 'text-opacity': 0.8 },
    },
    {
      id: 'city-names', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 4, maxzoom: 11,
      filter: byClass('city'),
      layout: {
        'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']],
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10, 10, 16],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.15,
      },
      paint: { 'text-color': C.neon, 'text-halo-color': C.black, 'text-halo-width': 1.8, 'text-opacity': 0.85 },
    },
    {
      id: 'place-names', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 11, maxzoom: 16,
      filter: byClass('suburb', 'neighbourhood', 'quarter', 'town', 'village'),
      layout: {
        'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']],
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11, 12, 15, 18],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.25,
      },
      paint: { 'text-color': C.neon, 'text-halo-color': C.black, 'text-halo-width': 2, 'text-opacity': 0.85 },
    },

    // landmarks and places from the tiles' POI layer, with the noise (gates, bins, bike racks, bollards) left out
    {
      id: 'poi-dot', type: 'circle', source: 'omt', 'source-layer': 'poi', minzoom: 14,
      filter: ['all', ['has', 'name'], poiFilter(ALL_POI)],
      paint: {
        'circle-color': ['case', poiFilter(LANDMARK), C.neon, poiFilter(FOOD), C.major, C.cream],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, ['case', poiFilter(LANDMARK), 3.5, 2], 17, ['case', poiFilter(LANDMARK), 7, 4.5]],
        'circle-stroke-color': C.black,
        'circle-stroke-width': 1.5,
        'circle-opacity': ['case', poiFilter(LANDMARK), 1, 0.85],
      },
    },
    {
      id: 'poi-label', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 14,
      filter: ['all', ['has', 'name'], poiFilter(ALL_POI), ['any', poiFilter(LANDMARK), ['>=', ['zoom'], 16]]],
      layout: {
        'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10, 17, 12],
        'text-offset': [0, 0.9],
        'text-anchor': 'top',
        'text-max-width': 8,
        'text-optional': true,
        'symbol-sort-key': ['get', 'rank'],
      },
      paint: {
        'text-color': ['case', poiFilter(LANDMARK), C.neon, poiFilter(FOOD), '#ff6b73', C.cream],
        'text-halo-color': C.black,
        'text-halo-width': 1.8,
      },
    },
  ];
}

// Where the map opens before it knows where you are: west London, between Acton and White City.
const DEFAULT_VIEW = { center: [-0.2446, 51.5102], zoom: 13.4 };

// label and tone: the name on the pin and its colour ('red' for Jasmine on the map page, 'blue' for Yasmine on her own page, so that a visitor can tell them apart)
export function createMap({ container, label = 'JASMINE', tone = 'red' }) {
  if (!window.maplibregl) throw new Error('MapLibre did not load');
  const gl = window.maplibregl;
  const map = new gl.Map({
    container,
    style: {
      version: 8,
      projection: { type: 'globe' }, // zoomed all the way out it is the Earth; zoomed in it is the flat map
      glyphs: GLYPHS,
      sources: { omt: { type: 'vector', url: TILES } },
      layers: baseLayers(),
    },
    center: DEFAULT_VIEW.center,
    zoom: DEFAULT_VIEW.zoom,
    minZoom: 0.6,
    maxZoom: 18,
    // phones draw four times the pixels at 2x for little gain; 1.5 keeps it sharp and much lighter
    pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
    maxTileCacheSize: 40,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    fadeDuration: 0,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new gl.AttributionControl({ compact: true, customAttribution: 'OSM contributors (ODbL)' }), 'bottom-right');
  // start with the attribution folded; the full credits are in the page
  map.on('load', () => {
    const a = document.querySelector('#' + container + ' .maplibregl-ctrl-attrib');
    if (a) {
      a.classList.remove('maplibregl-compact-show');
      a.removeAttribute('open');
    }
  });

  let heatOn = false;
  let pendingTrail = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } };
  map.on('load', () => {
    // where she has been: a faint dotted trail behind her, fading with each new stop
    map.addSource('trail', { type: 'geojson', data: pendingTrail });
    map.addLayer({
      id: 'trail', type: 'line', source: 'trail',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': C.cream, 'line-opacity': 0.55, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.5, 17, 3.5], 'line-dasharray': [0.5, 2.2] },
    });
    // the heat picture: the same weights the voice uses, drawn as a glow. Hidden until asked for.
    map.addLayer(
      {
        id: 'heat', type: 'heatmap', source: 'omt', 'source-layer': 'poi', minzoom: 12,
        filter: ['has', 'name'],
        layout: { visibility: heatOn ? 'visible' : 'none' },
        paint: {
          'heatmap-weight': ['/', ['match', ['get', 'class'], ...Object.entries(CLASS_WEIGHT).flat(), 0], 6],
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 12, 0.7, 17, 1.6],
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 12, 10, 14, 35, 15, 60, 16, 110, 17, 200],
          'heatmap-color': [
            'interpolate', ['linear'], ['heatmap-density'],
            0, 'rgba(5,6,6,0)', 0.15, 'rgba(122,10,18,0.55)', 0.4, 'rgba(224,18,31,0.7)',
            0.7, 'rgba(239,230,210,0.8)', 1, 'rgba(61,255,143,0.9)',
          ],
          'heatmap-opacity': 0.8,
        },
      },
      'poi-dot'
    );
  });

  // the credit is shut to its (i) at the start (a small card has no room for it open); the credits are written out in full in the terminal and the settings
  map.once('load', () => setTimeout(() => { const at = map.getContainer().querySelector('.maplibregl-ctrl-attrib'); if (at) at.classList.remove('maplibregl-compact-show'); }, 400));

  // "you" and "her", as HTML markers so they can pulse with CSS
  const meEl = document.createElement('div');
  meEl.className = 'me-dot';
  const meMarker = new gl.Marker({ element: meEl });
  const voiceEl = document.createElement('div');
  voiceEl.className = 'voice-pin';
  voiceEl.innerHTML = '<span></span>'; voiceEl.firstChild.textContent = label; voiceEl.dataset.tone = tone;
  const voiceMarker = new gl.Marker({ element: voiceEl });
  let handUntil = 0;   // when the map was last moved by a hand
  map.on('dragstart', () => { handUntil = performance.now() + 8000; });
  map.on('zoomstart', (e) => { if (e.originalEvent) handUntil = performance.now() + 8000; });
  const on = { me: false, voice: false };
  const put = (marker, key, pos) => {
    marker.setLngLat([pos.lon, pos.lat]);
    if (!on[key]) {
      marker.addTo(map);
      on[key] = true;
    }
  };

  return {
    map,
    setMe: (pos) => put(meMarker, 'me', pos),
    setNarrator(pos, atPlace) {
      put(voiceMarker, 'voice', pos);
      voiceEl.dataset.state = atPlace ? 'at-place' : 'near';
    },
    // coords: [[lon, lat], ...] oldest first
    setTrail(coords) {
      pendingTrail = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } };
      const src = map.getSource('trail');
      if (src) src.setData(pendingTrail);
    },
    flyTo(pos, zoom = 16) {
      map.easeTo({ center: [pos.lon, pos.lat], zoom: Math.max(map.getZoom(), zoom), duration: 700 });
    },
    // show both of you, with room for the sheet at the bottom
    fit(a, b, bottomPad = 260) {
      const w = Math.min(a.lon, b.lon), e = Math.max(a.lon, b.lon), s = Math.min(a.lat, b.lat), n = Math.max(a.lat, b.lat);
      map.fitBounds([[w, s], [e, n]], { padding: { top: 90, left: 50, right: 50, bottom: bottomPad }, maxZoom: 17, duration: 700 });
    },
    // out to the whole Earth
    world(pos) {
      map.easeTo({ center: pos ? [pos.lon, pos.lat] : map.getCenter(), zoom: 1.2, duration: 1600 });
    },
    // Keep every point on screen, with room for the sheet. Does nothing while they are all in view, so it only moves
    // the map when one is about to leave it (or when `force` is set). Returns true when it moved the map.
    keepInView(points, { bottom = 260, top = 90, side = 50 } = {}, force = false) {
      if (!points.length || (!force && map.isMoving())) return false;
      const c = map.getCanvas();
      const w = c.clientWidth, h = c.clientHeight;
      const inside = points.every((p) => {
        const q = map.project([p.lon, p.lat]);
        // it only counts as leaving when it is past half the padding, while the fit leaves the full padding: so a point
        // the fit placed at the edge of the padding is not "outside" and the map does not keep refitting
        return q.x > side / 2 && q.x < w - side / 2 && q.y > top / 2 && q.y < h - bottom / 2;
      });
      if (inside && !force) return false;
      const lons = points.map((p) => p.lon), lats = points.map((p) => p.lat);
      const bounds = [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]];
      map.fitBounds(bounds, { padding: { top, left: side, right: side, bottom }, maxZoom: points.length > 1 ? 17 : 16.5, duration: 900 });
      return true;
    },
    // Follows her. Every frame the centre moves most of the way to her, without an animation to be overtaken, and the zoom is chosen so that the map shows about ten seconds of her walk on each side
    // of her (mps: how fast she is moving over the ground, in metres a second of the page's time): at a hundred times real speed the map is a wide one. A hand on the map (a drag, a wheel) holds it
    // still for eight seconds. Returns false when it did nothing.
    follow(pos, mps = 0, dt = 0.033) {
      if (!pos || !Number.isFinite(pos.lat) || !Number.isFinite(pos.lon) || performance.now() < handUntil) return false;
      const c = map.getCenter(), k = 1 - Math.exp(-dt * 6), lat = c.lat + (pos.lat - c.lat) * k, lon = c.lng + (pos.lon - c.lng) * k;
      const w = Math.max(120, map.getCanvas().clientWidth), mpp = Math.max(0.02, (Math.max(0, mps) * 10) / (w / 2)), want = Math.min(16.5, Math.max(11.5, Math.log2((156543.03 * Math.cos((lat * Math.PI) / 180)) / mpp)));
      const z = map.getZoom() + (want - map.getZoom()) * (1 - Math.exp(-dt * 1.4));
      map.jumpTo({ center: [lon, lat], zoom: Number.isFinite(z) ? z : want }); return true;
    },
    setHeatVisible(visible) {
      heatOn = visible;
      if (map.getLayer('heat')) map.setLayoutProperty('heat', 'visibility', visible ? 'visible' : 'none');
    },
    setFlyCursor(flying) {
      map.getCanvas().style.cursor = flying ? 'crosshair' : '';
    },
    resize: () => map.resize(),
  };
}
