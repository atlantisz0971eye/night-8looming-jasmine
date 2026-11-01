// A camera frame read as the six visual features of the sensor protocol (docs/esp_protocol.md), each 0 to 1, worked out the way the ESP is to work them
// out, so that a laptop camera and the eye-brooch live in the same space. Pure: it takes pixels (RGBA, as a canvas gives them) and the grey of the last
// frame. Only these numbers ever leave the page: no frame is kept or sent.
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// rgba: Uint8ClampedArray of w x h x 4; prevGrey: the grey (0..1) of the last frame, or null
export function frameFeatures(rgba, w, h, prevGrey = null) {
  const n = w * h, grey = new Float32Array(n), hist = new Float64Array(16);
  let sum = 0, sat = 0, histN = 0;
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4] / 255, g = rgba[i * 4 + 1] / 255, b = rgba[i * 4 + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    const y = 0.299 * r + 0.587 * g + 0.114 * b; grey[i] = y; sum += y;
    const s = mx === 0 ? 0 : d / mx; sat += s;
    if (s > 0.1 && mx > 0.1) {   // hue only where there is colour to speak of
      let hue = d === 0 ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      hist[Math.min(15, Math.floor((hue / 6) * 16))]++; histN++;
    }
  }
  const mean = sum / n; let v2 = 0; for (let i = 0; i < n; i++) v2 += (grey[i] - mean) ** 2;
  let ent = 0; if (histN > 0) for (const c of hist) if (c > 0) { const p = c / histN; ent -= p * Math.log(p); }
  let edges = 0, cnt = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, gx = -grey[i - w - 1] - 2 * grey[i - 1] - grey[i + w - 1] + grey[i - w + 1] + 2 * grey[i + 1] + grey[i + w + 1], gy = -grey[i - w - 1] - 2 * grey[i - w] - grey[i - w + 1] + grey[i + w - 1] + 2 * grey[i + w] + grey[i + w + 1];
    if (Math.hypot(gx, gy) > 0.5) edges++; cnt++;
  }
  let change = 0; if (prevGrey && prevGrey.length === n) { for (let i = 0; i < n; i++) change += Math.abs(grey[i] - prevGrey[i]); change /= n; }
  const top = hist.indexOf(Math.max(...hist));
  return {
    features: { luminance_mean: clamp(mean, 0, 1), luminance_contrast: clamp(Math.sqrt(v2 / n) / 0.5, 0, 1), saturation_mean: clamp(sat / n, 0, 1), hue_variety: histN ? clamp(ent / Math.log(16), 0, 1) : 0,
      edge_density: cnt ? clamp(edges / cnt, 0, 1) : 0, frame_change: clamp(change * 4, 0, 1) },
    hue_dominant: histN ? Math.round(((top + 0.5) / 16) * 360) : 0, grey,
  };
}

// the body of a sensor window for POST /sense: the six visual features, and null for the senses this device does not have (partial: true)
export function senseBody(vis, device = 'webcam', extra = {}) {
  const f = { ...vis.features, loudness_rel: null, centroid_norm: null, flatness: null, onset_norm: null, hue_dominant: vis.hue_dominant };
  return { device, partial: true, features: f, ...extra };
}
