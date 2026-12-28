// The river's shape and scenery, as plain maths. z runs along the river (-z is downstream);
// q = -z. s is distance along the centreline in metres, which is what the rower covers.
export const REGION_LENGTH = 700;
const BLEND = 170;

export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
export const lerp = (a, b, t) => a + (b - a) * t;

const hash = (x, y) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
export function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(x - ix), fy = smooth(y - iy);
  return lerp(lerp(hash(ix, iy), hash(ix + 1, iy), fx), lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), fx), fy);
}
export const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1 + 9, y * 2.1) * 0.29 + noise(x * 4.3, y * 4.3 + 5) * 0.16;
export function random(seed) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const centre = (q) => 38 * Math.sin(q / 210) + 22 * Math.sin(q / 97 + 1.3);
export const slope = (q) => (38 / 210) * Math.cos(q / 210) + (22 / 97) * Math.cos(q / 97 + 1.3);
export const halfWidth = (q) => 19 + 7 * noise(q / 120, 3.7);

const table = [0]; // q at each whole metre of s
export function sToQ(s) {
  const i = Math.floor(s);
  while (table.length < i + 2) { const q = table.at(-1); table.push(q + 1 / Math.hypot(1, slope(q))); }
  return lerp(table[i], table[i + 1], s - i);
}
export function qToS(q) {
  while (table.at(-1) < q) sToQ(table.length + 200);
  let lo = 0, hi = table.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (table[m] <= q) lo = m; else hi = m; }
  return lo + (q - table[lo]) / (table[hi] - table[lo]);
}
// World position for a point s metres along and u metres to the right of the centreline.
export function place(s, u = 0) {
  const q = sToQ(s), m = slope(q), n = Math.hypot(1, m);
  return { x: centre(q) + u / n, z: -q + (u * m) / n, heading: -Math.atan(m), q };
}

const hex = (h) => [(h >> 16) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255].map((c) => c ** 2.2);
// trees: conifer, broadleaf, cactus, rock (relative weights). sun: azimuth, elevation in degrees.
export const REGIONS = [
  { name: 'Willow Reach', shore: hex(0xb9b57c), ground: hex(0x8fa865), high: hex(0x718f5c), rock: hex(0x8d8f86),
    leafA: hex(0x5f9a45), leafB: hex(0x9dbb52), trees: [0.12, 0.8, 0, 0.08], density: 95,
    ramp: 130, amp: 26, mountain: 70, terrace: 0, snow: 0,
    top: hex(0x3f86c4), horizon: hex(0xd3e6e6), sun: hex(0xfff0cf), azimuth: 38, elevation: 34, light: 2.6, ambient: 1.5,
    water: hex(0x1b4a4c), fog: 0.0016, stars: 0, aurora: 0, cloud: 0.55 },
  { name: 'Pinefall Fjord', shore: hex(0x7d8580), ground: hex(0x4c7357), high: hex(0x3d6152), rock: hex(0x7b858c),
    leafA: hex(0x2b5f4a), leafB: hex(0x42765a), trees: [0.86, 0.04, 0, 0.1], density: 150,
    ramp: 85, amp: 85, mountain: 270, terrace: 0, snow: 0.55,
    top: hex(0x5b8fae), horizon: hex(0xc4d8dc), sun: hex(0xf4f3e6), azimuth: -42, elevation: 32, light: 2.6, ambient: 2.3,
    water: hex(0x12404a), fog: 0.0024, stars: 0, aurora: 0, cloud: 0.8 },
  { name: 'Ember Valley', shore: hex(0xb49a6a), ground: hex(0xa98b48), high: hex(0x8f6d3d), rock: hex(0x857468),
    leafA: hex(0xd0662b), leafB: hex(0xe3a63a), trees: [0.14, 0.78, 0, 0.08], density: 125,
    ramp: 120, amp: 44, mountain: 120, terrace: 0, snow: 0,
    top: hex(0x5276a8), horizon: hex(0xf6c58d), sun: hex(0xffb765), azimuth: 24, elevation: 11, light: 2.9, ambient: 1.2,
    water: hex(0x2a3f48), fog: 0.0018, stars: 0, aurora: 0, cloud: 0.5 },
  { name: 'Redwall Canyon', shore: hex(0xd9b083), ground: hex(0xc98a58), high: hex(0xb65f3b), rock: hex(0x9c4a30),
    leafA: hex(0x5c7f4a), leafB: hex(0x7d9556), trees: [0, 0.08, 0.4, 0.52], density: 48,
    ramp: 42, amp: 78, mountain: 70, terrace: 1, snow: 0,
    top: hex(0x3d7fc0), horizon: hex(0xf3d9bd), sun: hex(0xffe3b5), azimuth: -30, elevation: 40, light: 3.0, ambient: 1.4,
    water: hex(0x1f5450), fog: 0.0013, stars: 0, aurora: 0, cloud: 0.25 },
  { name: 'Northlight', shore: hex(0xa9bccb), ground: hex(0xdfe9f0), high: hex(0xeaf1f6), rock: hex(0x66788a),
    leafA: hex(0x54808a), leafB: hex(0x8fb2bb), trees: [0.88, 0, 0, 0.12], density: 85,
    ramp: 110, amp: 60, mountain: 210, terrace: 0, snow: 1,
    top: hex(0x0b1838), horizon: hex(0x3c6285), sun: hex(0xb9d2ff), azimuth: 30, elevation: 24, light: 1.5, ambient: 1.3,
    water: hex(0x0a2438), fog: 0.0015, stars: 1, aurora: 1, cloud: 0.15 },
];
const region = (i) => REGIONS[((i % REGIONS.length) + REGIONS.length) % REGIONS.length];
export const regionStart = (index) => qToS((REGIONS.length + index) * REGION_LENGTH + 30);
export const regionIndexAt = (q) => Math.floor(q / REGION_LENGTH);
export const regionNameAt = (q) => region(regionIndexAt(q)).name;

const mix = (a, b, t) => Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], t)) : typeof a === 'number' ? lerp(a, b, t) : a;
export function sceneryAt(q) {
  const i = regionIndexAt(q), t = smooth((q - i * REGION_LENGTH - (REGION_LENGTH - BLEND)) / BLEND);
  const a = region(i), b = region(i + 1);
  if (t === 0) return a;
  return Object.fromEntries(Object.keys(a).map((k) => [k, mix(a[k], b[k], t)]));
}

// Ground height u metres across from the centreline, for scenery r = sceneryAt(q).
export function height(q, u, r) {
  const d = Math.abs(u) - halfWidth(q);
  if (d < 0) return -0.15 - 2.6 * smooth(-d / 8);
  const x = centre(q) + u;
  const near = 1.3 * smooth(d / 9) + 0.8 * smooth(d / 14) * noise(x / 13, q / 13);
  let hill = smooth((d - 5) / r.ramp) * r.amp * (0.2 + 1.1 * fbm(x / 150 + 40, q / 150));
  if (r.terrace > 0) { const step = 11, k = hill / step, f = Math.floor(k); hill = lerp(hill, (f + smooth((k - f - 0.55) / 0.4)) * step, r.terrace); }
  const peak = fbm(x / 260 + 11, q / 260);
  return near + hill + smooth((d - 130) / 480) * r.mountain * Math.max(0, peak * 1.7 - 0.25);
}
