// A phone's orientation (DeviceOrientation: alpha, beta, gamma in degrees) as the direction the phone's back camera points, in a world where y is up,
// and that as an orbit round the body: the virtual camera looks along what the phone is pointed at, so that when a person turns, the camera turns.
// Pure. The Euler order and the correction are the ones three.js's old DeviceOrientationControls used.
const D = Math.PI / 180;
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qrot = (q, v) => { const [x, y, z, w] = q, [vx, vy, vz] = v, tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx); return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)]; };
function eulerYXZ(x, y, z) {   // three.js Euler order 'YXZ'
  const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3];
}
// unit vector the back camera of the phone points along, for a phone held in portrait
export function forwardOf(alpha, beta, gamma) {
  let q = eulerYXZ(beta * D, alpha * D, -gamma * D);
  q = qmul(q, [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]);   // the camera looks out of the back of the phone, not out of the top
  return qrot(q, [0, 0, -1]);
}
// the orbit of a camera that looks along `forward` at a target from `dist` away: position = target - dist x forward
export function orbitFrom(forward, target, dist, flip = false) {
  const f = flip ? [-forward[0], forward[1], -forward[2]] : forward;
  return { position: [target[0] - dist * f[0], target[1] - dist * f[1], target[2] - dist * f[2]], azimuth: Math.atan2(f[0], f[2]), elevation: Math.asin(Math.max(-1, Math.min(1, f[1]))) };
}
