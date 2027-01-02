import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lerp, random } from './maths.js';

export const paint = (geometry, color) => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
};
export const at = (g, x, y, z) => g.translate(x, y, z);
export const flat = (extra) => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...extra });

export function cabin() {
  const roof = new THREE.CylinderGeometry(0.01, 3.4, 2.1, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 1.25);
  const body = mergeGeometries([
    paint(at(new THREE.BoxGeometry(4, 2.6, 5), 0, 1.3, 0), 0x9c4634),
    paint(at(roof, 0, 3.6, 0), 0x3b4148),
    paint(at(new THREE.BoxGeometry(0.6, 1.6, 0.6), 1, 4.1, -1), 0x8a8279),
    paint(at(new THREE.BoxGeometry(2.2, 0.16, 9), 0, 0.02, 6.5), 0x8f745a)]);
  const panes = mergeGeometries([[-1.1], [1.1]].map(([x]) => at(new THREE.BoxGeometry(0.8, 0.9, 0.08), x, 1.5, 2.5).toNonIndexed()));
  return [body, panes];
}

function footbridge(width) {
  const parts = [];
  for (let i = 0; i < 16; i++) {
    const x0 = lerp(-width, width, i / 16), x1 = lerp(-width, width, (i + 1) / 16);
    const y = (x) => 5.2 + 3.2 * (1 - (x / width) ** 2);
    const g = new THREE.BoxGeometry(Math.hypot(x1 - x0, y(x1) - y(x0)) + 0.1, 0.5, 3.6).rotateZ(Math.atan2(y(x1) - y(x0), x1 - x0));
    parts.push(paint(at(g, (x0 + x1) / 2, (y(x0) + y(x1)) / 2, 0), 0xa59a8b));
    for (const z of [-1.7, 1.7]) parts.push(paint(at(new THREE.BoxGeometry(0.16, 1.1, 0.16), x0, y(x0) + 0.75, z), 0x7b7167));
  }
  for (const x of [-width * 0.62, width * 0.62]) parts.push(paint(at(new THREE.BoxGeometry(1.8, 11, 4), x, 1, 0), 0x948a7d));
  return mergeGeometries(parts);
}


const box = (w, h, d, x, y, z, color) => paint(at(new THREE.BoxGeometry(w, h, d), x, y, z), color);
// A beam of square section from a to b.
function beam(a, b, size, color) {
  const d = new THREE.Vector3().subVectors(b, a), g = new THREE.BoxGeometry(size, size, d.length() + size);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()));
  return paint(at(g, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), color);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function extrude(points, depth, color) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return paint(at(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), 0, 0, -depth / 2), color);
}

// Spans from the left bank to the right. The navigation opening is centred on the two racing lanes.
function bridge({ style, deck, width, span, color, pier }, left, right) {
  const from = -left - 14, to = right + 14, parts = [], piers = [], centre = 3.2;
  for (let n = Math.ceil((from - centre) / span - 0.5); centre + (n + 0.5) * span < to; n++) piers.push(centre + (n + 0.5) * span);
  const wet = piers.filter((x) => x > from + 5 && x < to - 5), ends = [from, ...wet, to];
  parts.push(box(to - from, 1.3, width, (from + to) / 2, deck, 0, color));
  for (const z of [-width / 2, width / 2]) parts.push(box(to - from, 1, 0.3, (from + to) / 2, deck + 1.1, z, color));
  for (const x of [from, to]) parts.push(box(7, deck + 3, width + 2, x, deck / 2 - 1.2, 0, pier));
  if (style === 'arch') {
    const half = 2.2, spring = deck * 0.38, top = deck - 1.6, outline = [[from, deck], [from, -2]];
    ends.slice(1).forEach((x1, i) => {
      const a = ends[i] + half, b = x1 - half;
      outline.push([a, -2], [a, spring]);
      for (let t = 1; t < 14; t++) { const k = (t / 14) * Math.PI; outline.push([(a + b) / 2 - Math.cos(k) * (b - a) / 2, spring + Math.sin(k) * (top - spring)]); }
      outline.push([b, spring], [b, -2]);
    });
    outline.push([to, -2], [to, deck]);
    parts.push(extrude(outline, width, color));
    return mergeGeometries(parts);
  }
  for (const x of wet) parts.push(box(2.6, style === 'steel' ? deck * 0.5 + 2 : deck + 1, width + 1, x, style === 'steel' ? deck * 0.25 - 1 : deck / 2 - 1, 0, pier));
  ends.slice(1).forEach((x1, i) => {
    const x0 = ends[i], steps = 10, X = (t) => lerp(x0, x1, t / steps);
    for (const z of [-width / 2 + 0.6, width / 2 - 0.6]) for (let t = 0; t < steps; t++) {
      if (style === 'steel') { // arched trusses below the road
        const Y = (n) => deck * 0.5 + Math.sin((n / steps) * Math.PI) * (deck * 0.5 - 1.6);
        parts.push(beam(V(X(t), Y(t), z), V(X(t + 1), Y(t + 1), z), 0.55, color), beam(V(X(t), Y(t), z), V(X(t), deck, z), 0.28, color), beam(V(X(t), deck - 0.6, z), V(X(t + 1), Y(t + 1), z), 0.22, color));
      } else if (style === 'truss') { // trusses standing above it
        const up = deck + 6.5;
        parts.push(beam(V(X(t), up, z), V(X(t + 1), up, z), 0.45, color), beam(V(X(t), deck, z), V(X(t), up, z), 0.3, color), beam(V(X(t), t % 2 ? up : deck, z), V(X(t + 1), t % 2 ? deck : up, z), 0.3, color));
      }
    }
  });
  return mergeGeometries(parts);
}

// Built facing +z, towards the river. Returns solid parts, lit windows, and the strings of lights.
function boathouse({ width: w, depth: d, walls, trim, roof, shape }, bank) {
  const solid = [], panes = [], lights = [], f = d / 2, hall = shape === 'hall', low = 4, eaves = hall ? 7 : 7.6, rise = hall ? 2.6 : Math.min(6, w * 0.3);
  const light = (a, b) => lights.push(beam(a, b, 0.2, 0xffffff));
  const pane = (x, y, z, pw, ph) => { panes.push(at(new THREE.BoxGeometry(pw, ph, 0.1), x, y, z).toNonIndexed()); solid.push(box(pw + 0.4, ph + 0.4, 0.06, x, y, z - 0.02, trim)); };
  solid.push(box(w, low, d, 0, low / 2 + 0.6, 0, shape === 'gable' ? walls : 0x9a9284), box(w, eaves - low, d, 0, (eaves + low) / 2 + 0.6, 0, walls), box(w + 0.6, 0.3, d + 0.6, 0, low + 0.6, 0, trim));
  const E = eaves + 0.6, over = 0.7;
  // A pitched roof with its gable end facing the river, x0 to x1.
  const gable = (x0, x1, depth, z, height) => {
    const m = (x0 + x1) / 2, g = extrude([[x0, E], [x1, E], [m, E + height]], depth, walls), front = z + depth / 2;
    solid.push(at(g, 0, 0, z));
    for (const [a, b] of [[x0, m], [x1, m]]) {
      const out = Math.sign(a - b) * over, p = [[a + out, E - 0.45], [b, E + height + 0.1], [b, E + height + 0.55], [a + out, E + 0.1]];
      solid.push(at(extrude(a < b ? p : p.reverse(), depth + 1.4, roof), 0, 0, z));
      light(V(a + out, E, front + 0.85), V(b, E + height + 0.5, front + 0.85));
    }
    solid.push(box(1.1, 1.5, 0.1, m, E + height * 0.38, front + 0.03, trim)); panes.push(at(new THREE.BoxGeometry(0.8, 1.2, 0.1), m, E + height * 0.38, front + 0.07).toNonIndexed());
  };
  const hip = (height) => {
    const g = new THREE.CylinderGeometry(w * 0.16, w / 2 + over, height, 4, 1).rotateY(Math.PI / 4).scale(Math.SQRT2, 1, (Math.SQRT2 * (d + 1.4)) / (w + 1.4));
    solid.push(paint(at(g, 0, E + height / 2, 0), roof));
    const t = w * 0.16, tz = (t * (d + 1.4)) / (w + 1.4);
    for (const s of [-1, 1]) light(V(s * (w / 2 + over), E, f + over), V(s * t, E + height, tz));
    light(V(-t, E + height, tz), V(t, E + height, tz));
  };
  if (shape === 'gable') gable(-w / 2, w / 2, d, 0, rise + 1.5);
  else if (shape === 'cross') { hip(rise); gable(-w / 2, -w * 0.08, d * 0.5, f - d * 0.25 + 0.3, rise + 0.8); gable(w * 0.14, w / 2, d * 0.5, f - d * 0.25 + 0.3, rise); }
  else if (shape === 'turret' || shape === 'lighthouse') gable(-w / 2, w * (shape === 'turret' ? 0.24 : 0.5), d, 0, rise + 1);
  else hip(rise);
  if (shape === 'turret') {
    const x = w / 2 - 2.3, z = f - 1.6;
    solid.push(paint(at(new THREE.CylinderGeometry(2.5, 2.5, E + 2.5, 10), x, E / 2 + 1.2, z), walls), paint(at(new THREE.ConeGeometry(3.1, 5.2, 10), x, E + 5, z), roof));
    for (const s of [-1, 1]) light(V(x + s * 2.9, E + 2.5, z + 0.9), V(x, E + 7.6, z));
    pane(x, 6.9, z + 2.5, 1, 1.6);
  }
  if (shape === 'lighthouse') { // Turtle Rock Light, at the upstream corner
    const x = -w / 2 - 2.2, z = f - 2;
    solid.push(paint(at(new THREE.CylinderGeometry(1.5, 2, 9, 8), x, 4.8, z), 0xe9e2d0), paint(at(new THREE.CylinderGeometry(2, 2, 0.3, 8), x, 9.4, z), 0x3d4448), paint(at(new THREE.ConeGeometry(1.5, 1.6, 8), x, 12.2, z), 0x3d4448));
    panes.push(at(new THREE.CylinderGeometry(0.95, 0.95, 1.8, 8), x, 10.5, z).toNonIndexed());
  }
  for (const s of [-1, 1]) { light(V(s * w / 2, 0.8, f + 0.15), V(s * w / 2, E, f + 0.15)); light(V(s * (w / 2 + over), E, f + 0.5), V(s * (w / 2 + over), E, -f)); }
  light(V(-w / 2, E, f + 0.4), V(w / 2, E, f + 0.4)); light(V(-w / 2, low + 0.8, f + 0.45), V(w / 2, low + 0.8, f + 0.45));
  const bays = Math.max(2, Math.round(w / 5.5));
  for (let i = 0; i < bays; i++) {
    const x = ((i + 0.5) / bays - 0.5) * w * 0.94, bw = (w / bays) * 0.66;
    solid.push(box(bw + 0.5, 3.1, 0.12, x, 2.2, f + 0.04, trim), box(bw, 2.8, 0.14, x, 2.05, f + 0.08, i % 2 ? 0x2b3a44 : 0x5a2f2a));
    pane(x, 6.4, f + 0.08, bw * 0.55, 1.7);
  }
  solid.push(box(w * 0.9, 0.18, 1.9, 0, low + 0.7, f + 0.95, trim), box(w * 0.9, 0.1, 0.1, 0, low + 1.7, f + 1.85, trim));
  for (let i = 0; i <= 8; i++) solid.push(box(0.1, 1, 0.1, (i / 8 - 0.5) * w * 0.9, low + 1.2, f + 1.85, trim));
  // Apron and floating dock.
  const edge = f + Math.max(1, bank);
  solid.push(box(w * 0.8, 0.5, edge + 3 - f, 0, 0.75, (f + edge + 3) / 2, 0xa9a193), box(w * 0.85, 0.45, 5, 0, 0.16, edge + 5, 0xb39a78));
  return [solid, panes, lights].map((list) => mergeGeometries(list));
}

function temple(w, d, h, columns, stone, roof) { // gable end faces +z
  const parts = [box(w * 0.86, h, d * 0.92, 0, h / 2, -d * 0.03, stone), box(w + 1, 1, d + 1, 0, h + 0.4, 0, stone), box(w + 2, 0.8, d + 2, 0, 0, 0, stone)];
  for (let i = 0; i < columns; i++) parts.push(paint(at(new THREE.CylinderGeometry(w * 0.032, w * 0.038, h, 8), ((i + 0.5) / columns - 0.5) * w * 0.97, h / 2, d / 2 - w * 0.04), 0xf0dfb8));
  parts.push(at(extrude([[-w / 2, h + 0.9], [w / 2, h + 0.9], [0, h + 0.9 + w * 0.17]], d, 0xe2c68e), 0, 0, 0));
  for (const s of [-1, 1]) parts.push(extrude(s < 0 ? [[-w / 2 - 1, h + 0.7], [0, h + 1 + w * 0.17], [0, h + 1.7 + w * 0.17], [-w / 2 - 1, h + 1.5]] : [[w / 2 + 1, h + 1.5], [0, h + 1.7 + w * 0.17], [0, h + 1 + w * 0.17], [w / 2 + 1, h + 0.7]], d - 1, roof));
  return parts;
}
function museum() {
  const stone = 0xd8b87e, roof = 0x4e7f86, parts = [...temple(34, 62, 19, 8, stone, roof)];
  for (const s of [-1, 1]) {
    parts.push(box(34, 15, 22, s * 32, 7.5, -12, stone), box(35, 1, 23, s * 32, 15.3, -12, 0xe2c68e));
    for (const g of temple(25, 76, 16, 6, stone, roof)) parts.push(at(g, s * 57, 0, 4));
  }
  parts.push(box(150, 5, 92, 0, -2.6, 0, 0xb5a07a));
  for (let i = 0; i < 8; i++) parts.push(box(60, 0.9, 2.4, 0, -0.5 - i * 0.8, 47 + i * 2.2, 0xc4b08a));
  return mergeGeometries(parts);
}
function waterworks() {
  const white = 0xeee6d3, roof = 0x9aa39a, parts = [box(92, 2.4, 16, 0, 0.4, 0, 0xb7ab95)];
  const add = (x, w, d, h) => { for (const g of temple(w, d, h, 4, white, roof)) parts.push(at(g, x, 1.6, 0)); };
  add(-36, 9, 12, 5); add(-16, 13, 14, 6.5); add(12, 13, 14, 6.5); add(34, 9, 12, 5);
  for (let i = 0; i < 9; i++) parts.push(paint(at(new THREE.CylinderGeometry(0.25, 0.3, 4, 6), -8 + i * 1.6, 3.6, 5), white));
  parts.push(box(14, 0.6, 7, -2, 5.8, 3, roof));
  return mergeGeometries(parts);
}

// Everything a course can ask for, placed and turned to face the river.
export function buildLandmark(item, course, materials) {
  const group = new THREE.Group(), heading = course.heading(item.q), side = Math.sign(item.u) || 1;
  const add = (geometry, material) => { const mesh = new THREE.Mesh(geometry, material); mesh.userData.own = true; group.add(mesh); return mesh; };
  const p = course.point(item.q, item.u), bank = course.bank(item.q, side), ground = () => course.height(item.q, item.u, course.scenery(item.q));
  group.position.set(p.x, 0, p.z); group.rotation.y = heading;
  const faceRiver = () => { group.rotation.y = heading - side * Math.PI / 2; };
  if (item.kind === 'footbridge') add(footbridge(bank + 9), materials.solid);
  else if (item.kind === 'bridge') add(bridge(item, course.bank(item.q, -1), course.bank(item.q, 1)), materials.solid);
  else if (item.kind === 'boathouse') {
    faceRiver();
    const [solid, panes, lights] = boathouse(item, Math.abs(item.u) - item.depth / 2 - bank);
    add(solid, materials.solid); add(panes, materials.pane); add(lights, materials.lights);
  } else if (item.kind === 'museum') { faceRiver(); group.position.y = ground() + 2; add(museum(), materials.solid); }
  else if (item.kind === 'waterworks') { faceRiver(); add(waterworks(), materials.solid); }
  else if (item.kind === 'island') {
    const rng = random(5), parts = [paint(new THREE.IcosahedronGeometry(1, 3).scale(13, 2, 112), 0x7f9a55)];
    for (let i = 0; i < 46; i++) { const z = (rng() - 0.5) * 190, k = 1 + rng(), x = (rng() - 0.5) * 15 * Math.sqrt(1 - (z / 112) ** 2); parts.push(paint(at(new THREE.IcosahedronGeometry(1.9 * k, 1), x, 4.2 * k, z), i % 3 ? 0x4f7d3c : 0x6f9a48), box(0.4, 4 * k, 0.4, x, 1.9 * k, z, 0x6b5140)); }
    add(mergeGeometries(parts), materials.solid);
  }
  return group;
}

// Towers on the horizon, drawn as hazy silhouettes with lit windows.
export function buildSkyline(towers) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d'), rng = random(21);
  c.fillStyle = '#8f9bb0'; c.fillRect(0, 0, 128, 128);
  for (let y = 2; y < 128; y += 8) for (let x = 2; x < 128; x += 8) { c.fillStyle = rng() < 0.4 ? '#ffe2a4' : '#76839b'; c.fillRect(x, y, 5, 4); }
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 4;
  const parts = [], add = (x, y, z, w, h, d) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(0.5, w / 90), uv.getY(i) * h / 190);
    parts.push(at(g, x, y + h / 2, z));
  };
  for (const [, east, north, w, height, spire] of towers) {
    add(east, 0, -north, w, height - spire, w);
    if (spire) { add(east, height - spire, -north, w * 0.6, spire * 0.45, w * 0.6); parts.push(at(new THREE.ConeGeometry(w * 0.3, spire * 0.55, 4).toNonIndexed(), east, height - spire * 0.275, -north)); }
  }
  for (let i = 0; i < 46; i++) { const a = rng(), b = rng(); add(1500 + a * 1500, 0, 3150 + b * 800, 28 + rng() * 26, 45 + rng() ** 2 * 130, 28 + rng() * 20); }
  const material = new THREE.MeshBasicMaterial({ map, fog: false, transparent: true });
  return new THREE.Mesh(mergeGeometries(parts), material);
}
