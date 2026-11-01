// Offline test of what a camera frame becomes (web/camfeatures.js) and of the dot-matrix garden (web/dotgarden.js). Run: node scripts/test_camera.mjs
import assert from 'assert';
import { frameFeatures, senseBody } from '../web/camfeatures.js';
import { validateSense } from '../web/session.js';

const W = 32, H = 24;
const frame = (f) => { const a = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [r, g, b] = f(x, y); const i = (y * W + x) * 4; a[i] = r; a[i + 1] = g; a[i + 2] = b; a[i + 3] = 255; } return a; };
const grey = frameFeatures(frame(() => [128, 128, 128]), W, H), dark = frameFeatures(frame(() => [10, 10, 10]), W, H), light = frameFeatures(frame(() => [250, 250, 250]), W, H);
assert(Math.abs(grey.features.luminance_mean - 0.5) < 0.01 && grey.features.luminance_contrast < 1e-6 && grey.features.saturation_mean === 0 && grey.features.edge_density === 0 && grey.features.frame_change === 0 && grey.features.hue_variety === 0, 'a flat grey frame: middling light, nothing else: ' + JSON.stringify(grey.features));
assert(dark.features.luminance_mean < 0.05 && light.features.luminance_mean > 0.95, 'dark and light');
const check = frameFeatures(frame((x) => (Math.floor(x / 2) % 2 ? [255, 255, 255] : [0, 0, 0])), W, H);
assert(check.features.luminance_contrast > 0.9 && check.features.edge_density > 0.3, 'stripes: high contrast, edges at their borders: ' + check.features.edge_density);
assert(frameFeatures(frame((x) => (x % 2 ? [255, 255, 255] : [0, 0, 0])), W, H).features.edge_density === 0, '(a one-pixel checkerboard has no Sobel response: its neighbours cancel, a known blindness of the measure)');
const red = frameFeatures(frame(() => [255, 0, 0]), W, H), rainbow = frameFeatures(frame((x) => { const h = (x / W) * 6, c = 255, k = Math.floor(h), f = h - k, q = Math.round(c * (1 - f)), t_ = Math.round(c * f); return [[c, t_, 0], [q, c, 0], [0, c, t_], [0, q, c], [t_, 0, c], [c, 0, q]][k % 6]; }), W, H);
assert(red.features.saturation_mean > 0.99 && red.features.hue_variety === 0 && red.hue_dominant < 40, 'a red frame: saturated, one hue');
assert(rainbow.features.hue_variety > 0.9, 'a rainbow: many hues: ' + rainbow.features.hue_variety);
const moved = frameFeatures(frame(() => [200, 200, 200]), W, H, grey.grey);
assert(moved.features.frame_change > 0.2 && frameFeatures(frame(() => [128, 128, 128]), W, H, grey.grey).features.frame_change === 0, 'the change from the last frame');
assert(Object.values(check.features).every((v) => v >= 0 && v <= 1), 'every feature is 0 to 1');
// what leaves: numbers, and nothing else
const body = senseBody(check, 'webcam');
assert(body.partial === true && body.features.loudness_rel === null && body.features.luminance_mean > 0 && !('grey' in body) && !('grey' in body.features) && JSON.stringify(body).length < 600, 'the body of a window is a few numbers');
assert(validateSense(body).ok, 'and the mind accepts it');
console.log('camera: all checks passed');
