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

function lineBounds(line) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [lon, lat] of line.geometry.coordinates) {
    w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat);
  }
  return [[w, s], [e, n]];
}

const empty = { type: 'FeatureCollection', features: [] };

export function createTrailMap({ container, line, stops, onStopTap }) {
  if (!window.maplibregl) throw new Error('MapLibre did not load');
  const gl = window.maplibregl;
  const [[w, s], [e, n]] = lineBounds(line);
  const pad = 0.025;
  const limits = [[w - pad, s - pad * 0.7], [e + pad, n + pad * 0.7]];
  const map = new gl.Map({
    container,
    style: {
      version: 8,
      glyphs: GLYPHS,
      sources: { omt: { type: 'vector', url: TILES } },
      layers: baseLayers(),
    },
    bounds: [[w, s], [e, n]],
    fitBoundsOptions: { padding: 36 },
    maxBounds: limits,
    minZoom: 11.5,
    maxZoom: 18,
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    fadeDuration: 0,
  });
  map.touchZoomRotate.disableRotation();
  // start with the attribution folded; the full credits are in the page footer
  map.on('load', () => {
    const a = container.querySelector ? container.querySelector('.maplibregl-ctrl-attrib') : document.querySelector('#' + container + ' .maplibregl-ctrl-attrib');
    if (a) {
      a.classList.remove('maplibregl-compact-show');
      a.removeAttribute('open');
    }
  });
  map.addControl(
    new gl.AttributionControl({ compact: true, customAttribution: 'OSM contributors (ODbL)' }),
    'bottom-right'
  );

  let heatOn = false;
  map.on('load', () => {
    map.addSource('line', { type: 'geojson', data: line });
    map.addLayer({
      id: 'route-glow', type: 'line', source: 'line',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': C.neon, 'line-opacity': 0.3, 'line-blur': 8, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 6, 17, 18] },
    });
    map.addLayer({
      id: 'route-casing', type: 'line', source: 'line',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': C.black, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 5, 17, 11] },
    });
    map.addLayer({
      id: 'route', type: 'line', source: 'line',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': C.neon, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 2.4, 17, 6] },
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

  // numbered stops and "you", as HTML markers so they can pulse with CSS
  const stopEls = new Map();
  stops.forEach((st, i) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = st.optional ? 'stop-pin optional' : 'stop-pin';
    el.textContent = String(i + 1);
    el.setAttribute('aria-label', `Stop ${i + 1}: ${st.name}`);
    el.onclick = () => onStopTap && onStopTap(st);
    new gl.Marker({ element: el }).setLngLat([st.lon, st.lat]).addTo(map);
    stopEls.set(st.id, el);
  });
  const meEl = document.createElement('div');
  meEl.className = 'me-dot';
  const me = new gl.Marker({ element: meEl });
  let meOn = false;

  return {
    map,
    setMe(pos) {
      me.setLngLat([pos.lon, pos.lat]);
      if (!meOn) {
        me.addTo(map);
        meOn = true;
      }
    },
    setStopStates({ near, played }) {
      for (const [id, el] of stopEls) {
        el.classList.toggle('near', near.has(id));
        el.classList.toggle('played', played.has(id));
      }
    },
    flyToMe(pos, zoom = 16.2) {
      map.easeTo({ center: [pos.lon, pos.lat], zoom: Math.max(map.getZoom(), zoom), duration: 700 });
    },
    fitRoute() {
      map.fitBounds([[w, s], [e, n]], { padding: 36, duration: 700 });
    },
    // fly mode lets the map go anywhere, so a test position can be put outside the trail
    setBounded(on) {
      map.setMaxBounds(on ? limits : null);
      map.setMinZoom(on ? 11.5 : 9);
    },
    setHeatVisible(on) {
      heatOn = on;
      if (map.getLayer('heat')) map.setLayoutProperty('heat', 'visibility', on ? 'visible' : 'none');
    },
    setFlyCursor(on) {
      map.getCanvas().style.cursor = on ? 'crosshair' : '';
    },
    resize: () => map.resize(),
  };
}
