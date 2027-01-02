// Fairmount Park's stretch of the Schuylkill, rowed downstream past Boathouse Row. At the end the
// boat turns: the map is rotated half a turn and rowed back, so the course never runs out.
import { blend, clamp01, fbm, hex, lerp, noise, smooth } from './maths.js';
import { LINE } from './schuylkill-data.js';

const STEP = 20, LENGTH = (LINE.length - 1) * STEP;
const beyond = (a, b) => [2 * a[0] - b[0], 2 * a[1] - b[1]];
const at = (i) => LINE[i] ?? (i < 0 ? beyond(LINE[0], LINE[1]) : beyond(LINE.at(-1), LINE.at(-2)));

const headings = LINE.map((_, i) => { const a = at(i - 1), b = at(i + 1); return Math.atan2(-(b[0] - a[0]), b[1] - a[1]); });
for (let i = 1; i < headings.length; i++) headings[i] -= Math.round((headings[i] - headings[i - 1]) / (2 * Math.PI)) * 2 * Math.PI;

// How far each bank's land can spread before it would run into another part of the river.
const spread = LINE.map(([x, y], i) => [-1, 1].map((side) => {
  const nx = Math.cos(headings[i]) * side, ny = Math.sin(headings[i]) * side;
  let u = 60;
  for (; u < 900; u += 30) { const px = x + nx * u, py = y + ny * u; if (LINE.some(([a, b]) => Math.hypot(a - px, b - py) < u * 0.93)) break; }
  return u - 30;
}));

const catmull = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
const sample = (list, f, pick) => { const i = Math.min(LINE.length - 2, Math.floor(f / STEP)); return lerp(pick(list[i]), pick(list[i + 1]), f / STEP - i); };
function basePoint(f) {
  const i = Math.min(LINE.length - 2, Math.floor(f / STEP)), t = f / STEP - i;
  return [0, 1].map((k) => catmull(at(i - 1)[k], at(i)[k], at(i + 1)[k], at(i + 2)[k], t));
}
const [first, last] = [LINE[0], LINE.at(-1)];

// Which leg q is on, whether it is a return leg, and the matching place on the map.
function locate(q) {
  const leg = Math.floor(q / LENGTH), back = leg % 2 !== 0, along = q - leg * LENGTH;
  return { leg, back, f: back ? LENGTH - along : along, turn: back ? -1 : 1 };
}
// Where the map's own origin sits in the world on this leg.
function origin({ leg, back }) {
  const east = leg * (last[0] - first[0]), north = leg * (last[1] - first[1]);
  return back ? [east + last[0], north + last[1]] : [east - first[0], north - first[1]];
}

// Numbers, places and footprints are from the map; colours and details are only in their spirit.
export const BOATHOUSES = [ // number, along, width, depth, across, walls, trim, roof, shape
  ['15', 5554, 23, 18, -53, 0x8a6a4c, 0xe9dfc8, 0x54463c, 'lighthouse'],
  ['14', 5614, 15, 21, -52, 0xd9c48f, 0xf3ead3, 0x6b4a3d, 'gable'],
  ['13', 5645, 18, 26, -55, 0x9b8f80, 0xd9cdb8, 0x7a3f34, 'turret'],
  ['12', 5669, 22, 27, -58, 0xa8503f, 0xf0e6d2, 0x4a4f55, 'hip'],
  ['11', 5698, 31, 29, -59, 0x8f8f8a, 0xe6ddca, 0x5d3a34, 'cross'],
  ['10', 5727, 15, 30, -62, 0xa4553f, 0xefe3cb, 0x4d4a48, 'gable'],
  ['9', 5742, 15, 26, -63, 0x8c877d, 0xe9dec6, 0x5c4038, 'turret'],
  ['7-8', 5780, 27, 25, -67, 0xb98a5a, 0xf2e8d4, 0x65433a, 'cross'],
  ['6', 5821, 18, 28, -73, 0xd3a860, 0xf4ebd7, 0x8f4b35, 'hip'],
  ['5', 5848, 16, 22, -73, 0xcfc3a8, 0x6b4a36, 0x5a4a42, 'gable'],
  ['4', 5866, 15, 23, -75, 0x9f4d3c, 0xf0e5cf, 0x46494d, 'turret'],
  ['2-3', 5896, 25, 20, -78, 0xa95a42, 0xf1e7d2, 0x4f4d4a, 'cross'],
  ['1', 5948, 42, 36, -78, 0xa35842, 0xe8dcc6, 0x5b5f60, 'hall'],
];
const ROW = [5520, 5985];
const MUSEUM = { f: 6377, u: -237 };

const LANDMARKS = [
  { kind: 'bridge', f: 119, style: 'truss', deck: 11, width: 9, span: 52, color: 0x59756c, pier: 0xa39a8b },
  { kind: 'bridge', f: 1876, style: 'steel', deck: 17, width: 14, span: 46, color: 0x6f8a80, pier: 0xa89e8d },
  { kind: 'island', f: 2882, u: 36 },
  { kind: 'bridge', f: 3255, style: 'arch', deck: 15, width: 9, span: 30, color: 0xcbc4b4, pier: 0xcbc4b4 },
  { kind: 'bridge', f: 4727, style: 'arch', deck: 23, width: 15, span: 27, color: 0xa08c76, pier: 0xa08c76 },
  { kind: 'bridge', f: 4842, style: 'beam', deck: 17, width: 24, span: 42, color: 0x66757c, pier: 0xa59c90 },
  ...BOATHOUSES.map(([number, f, width, depth, u, walls, trim, roof, shape]) => ({ kind: 'boathouse', f, u, number, width, depth, walls, trim, roof, shape })),
  { kind: 'waterworks', f: 6235, u: -68 },
  { kind: 'museum', ...MUSEUM },
  { kind: 'bridge', f: 6448, style: 'beam', deck: 12, width: 22, span: 36, color: 0x7d8486, pier: 0xa59c90 },
];

// Name, metres east and north on the map, footprint and height in metres.
const TOWERS = [
  ['Comcast Technology Center', 2090, -3329, 42, 341, 0], ['Comcast Center', 2260, -3373, 44, 297, 0],
  ['One Liberty Place', 2311, -3606, 44, 288, 70], ['Two Liberty Place', 2329, -3717, 42, 258, 45],
  ['City Hall', 2687, -3595, 26, 167, 60], ['Cira Centre', 1134, -3051, 40, 133, 0], ['FMC Tower', 981, -3661, 40, 222, 0],
];

const PLACES = [[0, 'Falls Bridge'], [1650, 'Strawberry Mansion'], [3050, 'Columbia Bridge'], [4560, 'Girard Avenue'], [5430, 'Boathouse Row'], [6080, 'Fairmount Water Works']];

const day = {
  shore: hex(0xa59a72), ground: hex(0x86a35c), high: hex(0x62854b), rock: hex(0x847e76),
  leafA: hex(0x55893f), leafB: hex(0x93b04e), trees: [0.05, 0.92, 0, 0.03], density: 90,
  ramp: 130, amp: 30, mountain: 0, terrace: 0, snow: 0,
  top: hex(0x4689c6), horizon: hex(0xd6e4e4), sun: hex(0xfff0d2), azimuth: 225, elevation: 38, light: 2.6, ambient: 1.5,
  water: hex(0x26494a), fog: 0.0013, stars: 0, aurora: 0, night: 0, cloud: 0.5,
};
const golden = { ...day, top: hex(0x4f78b0), horizon: hex(0xf3cfa0), sun: hex(0xffc680), azimuth: 252, elevation: 14, light: 2.8, ambient: 1.35, water: hex(0x2b4650), night: 0.15 };
const dusk = { ...day, amp: 22, top: hex(0x27468c), horizon: hex(0xe6ae96), sun: hex(0xffbf9a), azimuth: 264, elevation: 7, light: 1.8, ambient: 1.4, water: hex(0x1c3a50), fog: 0.001, stars: 0.3, night: 1, cloud: 0.6 };
const LIGHT = [[0, day], [3400, day], [4800, golden], [5480, dusk], [LENGTH, dusk]];

export const schuylkill = {
  name: 'Schuylkill River, Philadelphia', credit: 'River and building map data © OpenStreetMap contributors.', cabins: false, road: true, length: LENGTH,
  starts: [['Boathouse Row', 5340], ['Girard Avenue', 4640], ['Columbia Bridge', 3180], ['Strawberry Mansion', 1800], ['Falls Bridge', 40]].map(([name, s]) => ({ name, s })),
  toQ: (s) => s,
  point(q, u) {
    const leg = locate(q), [east, north] = basePoint(leg.f), [ox, oy] = origin(leg), h = this.heading(q);
    return { x: ox + leg.turn * east + u * Math.cos(h), z: -(oy + leg.turn * north) - u * Math.sin(h) };
  },
  heading: (q) => sample(headings, locate(q).f, (v) => v),
  bank(q, side) { const { f, turn } = locate(q); return sample(LINE, f, (p) => p[side * turn < 0 ? 2 : 3]); },
  reach(q, side) { const { f, turn } = locate(q); return sample(spread, f, (p) => p[side * turn < 0 ? 0 : 1]); },
  isClear(q, u) {
    const { f, turn } = locate(q), side = u * turn, d = Math.abs(u) - this.bank(q, Math.sign(u));
    if (d > 30 && d < 46) return true; // the river drives
    if (side < 0 && f > ROW[0] && f < ROW[1]) return d < 46;
    return side < 0 && f > 6130 && f < 6500 && Math.abs(u) < 340;
  },
  nameAt: (q) => PLACES.findLast(([from]) => locate(q).f >= from)[1],
  scenery(q) {
    const { f } = locate(q), i = Math.max(1, LIGHT.findIndex(([at]) => f <= at)), [a, from] = LIGHT[i - 1], [b, to] = LIGHT[i];
    const r = { ...blend(from, to, smooth((f - a) / (b - a))) };
    // The map turns half round at each end, so the sun swings with it.
    const end = Math.round(q / LENGTH);
    r.azimuth += 180 * (end - 1 + smooth((q - end * LENGTH + 200) / 400));
    return r;
  },
  height(q, u, r) {
    const d = Math.abs(u) - this.bank(q, Math.sign(u) || 1);
    if (d < 0) return -0.15 - 2.6 * smooth(-d / 8);
    const { f, turn } = locate(q), { x, z } = this.point(q, u), built = u * turn < 0 ? smooth((f - ROW[0] + 60) / 60) * smooth((ROW[1] + 60 - f) / 60) : 0;
    const near = 1.1 * smooth(d / 5) + 0.9 * smooth(d / 14) * noise(x / 13, z / 13) * (1 - built);
    const hill = smooth((d - 46) / r.ramp) * r.amp * (0.25 + 1.1 * fbm(x / 150 + 40, z / 150));
    const mound = 15 * smooth((165 - Math.hypot(f - MUSEUM.f, u * turn - MUSEUM.u)) / 70);
    return near + Math.max(hill, mound);
  },
  features(from, to) {
    const found = [];
    for (let leg = Math.floor(from / LENGTH); leg <= Math.floor(to / LENGTH); leg++) for (const item of LANDMARKS) {
      const back = leg % 2 !== 0, q = leg * LENGTH + (back ? LENGTH - item.f : item.f);
      if (q >= from && q < to) found.push({ ...item, q, u: (item.u ?? 0) * (back ? -1 : 1) });
    }
    return found;
  },
  // Center City stays where it is on the map, and fades out around the turn.
  skyline(q) {
    const leg = locate(q), [ox, oy] = origin(leg), [east, north] = basePoint(leg.f);
    const away = Math.hypot(2400 - east, -3500 - north);
    return { x: ox, z: -oy, turn: leg.back ? Math.PI : 0, opacity: clamp01((LENGTH - leg.f) / 260) * smooth((3100 - away) / 700), towers: TOWERS };
  },
};
