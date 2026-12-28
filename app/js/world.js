import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Water } from 'three/addons/objects/Water.js';
import { REGION_LENGTH, centre, fbm, halfWidth, height, lerp, noise, place, random, sceneryAt, slope, smooth } from './course.js';

const CHUNK = 100, ROWS = 20, AHEAD = 11, BEHIND = 4;
const SIDE = [0, 9, 15, 18, 20, 22, 24, 26, 29, 33, 38, 45, 54, 65, 80, 100, 125, 155, 195, 250, 330, 440, 600, 820];
const COLUMNS = [...SIDE.slice(1).map((u) => -u).reverse(), ...SIDE];

const paint = (geometry, color) => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
};
const at = (g, x, y, z) => g.translate(x, y, z);
const flat = (extra) => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...extra });

// Leaves are white so the per-instance colour tints them; trunks stay dark enough to read as wood.
const props = {
  conifer: () => mergeGeometries([
    paint(at(new THREE.CylinderGeometry(0.16, 0.24, 1.6, 5), 0, 0.7, 0), 0x6b5140),
    paint(at(new THREE.ConeGeometry(1.75, 3.2, 7), 0, 2.7, 0), 0xc8c8c8),
    paint(at(new THREE.ConeGeometry(1.35, 2.8, 7), 0.05, 4.5, 0), 0xe4e4e4),
    paint(at(new THREE.ConeGeometry(0.85, 2.5, 7), 0, 6.3, 0), 0xffffff)]),
  broadleaf: () => mergeGeometries([
    paint(at(new THREE.CylinderGeometry(0.18, 0.3, 2.8, 5), 0, 1.3, 0), 0x7a6250),
    paint(at(new THREE.IcosahedronGeometry(1.8, 1).scale(1, 0.9, 1), 0, 3.9, 0), 0xe0e0e0),
    paint(at(new THREE.IcosahedronGeometry(1.25, 1), 1.05, 4.6, 0.35), 0xffffff),
    paint(at(new THREE.IcosahedronGeometry(1.15, 1), -0.95, 4.9, -0.4), 0xf4f4f4)]),
  cactus: () => mergeGeometries([
    paint(at(new THREE.CapsuleGeometry(0.3, 3, 2, 7), 0, 1.7, 0), 0xffffff),
    paint(at(new THREE.CapsuleGeometry(0.2, 1, 2, 6), 0.75, 2.4, 0), 0xf0f0f0),
    paint(at(new THREE.CapsuleGeometry(0.17, 0.5, 2, 6).rotateZ(Math.PI / 2), 0.4, 1.9, 0), 0xe0e0e0),
    paint(at(new THREE.CapsuleGeometry(0.18, 0.8, 2, 6), -0.65, 1.9, 0), 0xf0f0f0),
    paint(at(new THREE.CapsuleGeometry(0.16, 0.4, 2, 6).rotateZ(Math.PI / 2), -0.35, 1.5, 0), 0xe0e0e0)]),
  rock: () => paint(new THREE.IcosahedronGeometry(1, 1).scale(1.3, 0.75, 1), 0xffffff),
  reeds: () => mergeGeometries(Array.from({ length: 7 }, (_, i) =>
    paint(at(new THREE.ConeGeometry(0.05, 1.3 + (i % 3) * 0.35, 3).rotateX(((i % 4) - 1.5) * 0.09), Math.cos(i * 2.4) * 0.4, 0.6, Math.sin(i * 2.4) * 0.4), 0xffffff))),
};
const KINDS = ['conifer', 'broadleaf', 'cactus', 'rock'];

function cabin() {
  const roof = new THREE.CylinderGeometry(0.01, 3.4, 2.1, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 1.25);
  const body = mergeGeometries([
    paint(at(new THREE.BoxGeometry(4, 2.6, 5), 0, 1.3, 0), 0x9c4634),
    paint(at(roof, 0, 3.6, 0), 0x3b4148),
    paint(at(new THREE.BoxGeometry(0.6, 1.6, 0.6), 1, 4.1, -1), 0x8a8279),
    paint(at(new THREE.BoxGeometry(2.2, 0.16, 9), 0, 0.02, 6.5), 0x8f745a)]);
  const panes = mergeGeometries([[-1.1], [1.1]].map(([x]) => at(new THREE.BoxGeometry(0.8, 0.9, 0.08), x, 1.5, 2.5).toNonIndexed()));
  return [body, panes];
}

function bridge(width) {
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

function waterNormals() {
  // Sum of sines with whole-number frequencies, so the texture tiles seamlessly.
  const size = 256, data = new Uint8Array(size * size * 4), rng = random(7), waves = [];
  for (let i = 0; i < 48; i++) {
    const f = 2 + rng() * 22, a = rng() * 6.283;
    waves.push([Math.round(Math.cos(a) * f), Math.round(Math.sin(a) * f), rng() * 6.283, 0.9 / f ** 0.75]);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let dx = 0, dy = 0;
    for (const [kx, ky, p, a] of waves) { const c = Math.cos(((kx * x + ky * y) / size) * 6.283185 + p) * a * 0.16; dx += c * kx * 0.5; dy += c * ky * 0.5; }
    const n = 1 / Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    data.set([(dx * n * 0.5 + 0.5) * 255, (dy * n * 0.5 + 0.5) * 255, (n * 0.5 + 0.5) * 255, 255], i);
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

const skyShader = {
  vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform vec3 top, horizon, sunColor, sunDir; uniform float stars, aurora, cloud, time; varying vec3 vDir;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
    float fbm(vec2 p){ return n(p)*.5 + n(p*2.1+3.)*.27 + n(p*4.3+7.)*.15 + n(p*8.7)*.08; }
    void main(){
      vec3 d = normalize(vDir); float y = max(d.y, 0.0);
      vec3 c = mix(horizon, top, pow(smoothstep(0.0, 0.75, y), 0.62));
      float s = max(dot(d, sunDir), 0.0);
      c += sunColor * (pow(s, 12.0) * 0.16 + pow(s, 90.0) * 0.3);
      c = mix(c, sunColor * 1.7, smoothstep(0.9992, 0.9996, s));
      if (d.y > 0.02) {
        vec2 p = d.xz / (d.y + 0.16);
        float k = smoothstep(0.52, 0.8, fbm(p * 1.3 + time * 0.006)) * cloud * smoothstep(0.03, 0.22, d.y);
        c = mix(c, mix(horizon, sunColor, 0.45) * 1.04, k);
        vec2 f = d.xz / (d.y + 0.4) * 150.0, g = floor(f); float r = h(g);
        c += stars * step(0.9955, r) * smoothstep(0.28, 0.08, length(fract(f) - 0.5)) * (0.35 + 0.65 * h(g + 3.0)) * smoothstep(0.05, 0.3, d.y);
        if (aurora > 0.0) {
          float w = fbm(vec2(p.x * 0.9 + time * 0.02, p.y * 0.25 + 4.0));
          float band = pow(1.0 - abs(w - 0.5) * 2.0, 9.0) * smoothstep(0.08, 0.3, d.y) * smoothstep(0.95, 0.4, d.y);
          float ray = 0.6 + 0.4 * n(vec2(p.x * 14.0 + time * 0.1, p.y));
          c += aurora * band * ray * mix(vec3(0.08, 0.85, 0.5), vec3(0.4, 0.25, 0.8), smoothstep(0.2, 0.7, d.y)) * 0.75;
        }
      }
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export class World {
  #chunks = new Map(); #time = 0; #frame = 0; #reflect;
  halfRateReflections = false;

  constructor(scene) {
    this.scene = scene;
    scene.fog = new THREE.FogExp2(0xffffff, 0.002);
    this.sun = new THREE.DirectionalLight(); this.hemisphere = new THREE.HemisphereLight();
    scene.add(this.sun, this.sun.target, this.hemisphere);

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 20), new THREE.ShaderMaterial({
      ...skyShader, side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunColor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, stars: { value: 0 }, aurora: { value: 0 }, cloud: { value: 0 }, time: { value: 0 } },
    }));
    this.sky.renderOrder = -1; this.sky.frustumCulled = false;
    scene.add(this.sky);

    this.water = new Water(new THREE.PlaneGeometry(3000, 3000), {
      textureWidth: 640, textureHeight: 640, waterNormals: waterNormals(), distortionScale: 0.55, fog: true, clipBias: 0.001,
    });
    this.water.rotation.x = -Math.PI / 2;
    this.water.material.uniforms.size.value = 7;
    this.#reflect = this.water.onBeforeRender;
    this.water.onBeforeRender = (...args) => { if (!this.halfRateReflections || this.#frame % 2) this.#reflect.apply(this.water, args); };
    scene.add(this.water);

    this.geometry = Object.fromEntries(Object.entries(props).map(([k, make]) => [k, make()]));
    this.propMaterial = flat(); this.groundMaterial = flat({ flatShading: false });
    [this.cabinBody, this.cabinPanes] = cabin();
    this.paneMaterial = new THREE.MeshBasicMaterial({ color: 0xffcf7a });

    const wing = new THREE.BufferGeometry();
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.15, 0, 0, 0.2, 0.9, 0, 0.12], 3));
    const birdMaterial = new THREE.MeshBasicMaterial({ color: 0x2d3a40, side: THREE.DoubleSide });
    this.birds = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const bird = new THREE.Group(), l = new THREE.Mesh(wing, birdMaterial), r = new THREE.Mesh(wing, birdMaterial);
      l.scale.x = -1; bird.add(l, r);
      const k = Math.ceil(i / 2); bird.position.set((i % 2 ? -1 : 1) * k * 1.7, (i % 3) * 0.2, k * 1.5);
      this.birds.add(bird);
    }
    scene.add(this.birds);
  }

  #buildChunk(index) {
    const group = new THREE.Group(), q0 = index * CHUNK, rng = random(index * 7919 + 13);
    const positions = [], normals = [], colors = [], indices = [], cols = COLUMNS.length;
    // One extra row at each end lets neighbouring chunks agree on normals, so no seams show.
    const step = CHUNK / ROWS, grid = [];
    for (let row = -1; row <= ROWS + 1; row++) {
      const q = q0 + row * step, r = sceneryAt(q);
      grid.push({ q, r, cx: centre(q), line: COLUMNS.map((u) => height(q, u, r)) });
    }
    for (let row = 0; row <= ROWS; row++) {
      const { q, r, cx, line } = grid[row + 1], hw = halfWidth(q), before = grid[row], after = grid[row + 2];
      COLUMNS.forEach((u, i) => {
        const y = line[i], d = Math.abs(u) - hw, x = cx + u;
        positions.push(x, y, -q);
        const l = Math.max(0, i - 1), m = Math.min(cols - 1, i + 1), across = (line[m] - line[l]) / (COLUMNS[m] - COLUMNS[l]);
        const along = (after.line[i] - before.line[i] - across * (after.cx - before.cx)) / (2 * step), n = Math.hypot(across, 1, along);
        normals.push(-across / n, 1 / n, along / n);
        const j = Math.min(cols - 2, i), steep = Math.abs(line[j + 1] - line[j]) / (COLUMNS[j + 1] - COLUMNS[j]);
        const toHigh = smooth((y - 6) / 45), toRock = smooth((steep - 0.62) / 0.4), shore = 1 - smooth((d - 0.5) / 4);
        const snow = r.snow * smooth((y - lerp(150, 0, smooth((r.snow - 0.5) * 2))) / 40) * (1 - toRock * 0.7);
        const tone = 0.88 + 0.24 * noise(x / 7, q / 7);
        for (let c = 0; c < 3; c++) {
          let v = lerp(lerp(r.ground[c], r.high[c], toHigh), r.rock[c], toRock);
          v = lerp(lerp(v, 0.82, snow), r.shore[c], shore) * tone;
          colors.push(d < -1 ? v * 0.4 : v);
        }
        if (row < ROWS && i < cols - 1) { const a = row * cols + i, b = a + cols; indices.push(a, a + 1, b, b, a + 1, b + 1); }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    g.setIndex(indices);
    group.add(new THREE.Mesh(g, this.groundMaterial));

    const spots = { conifer: [], broadleaf: [], cactus: [], rock: [], reeds: [] };
    const color = (a, b, t, k) => new THREE.Color(lerp(a[0], b[0], t) * k, lerp(a[1], b[1], t) * k, lerp(a[2], b[2], t) * k);
    const count = Math.round(sceneryAt(q0).density);
    for (let i = 0; i < count; i++) {
      const q = q0 + rng() * CHUNK, r = sceneryAt(q), sign = rng() < 0.5 ? -1 : 1;
      const u = sign * (halfWidth(q) + 4 + rng() ** 1.8 * 190), pick = rng(), size = rng(), tint = rng();
      const y = height(q, u, r), steep = Math.abs(height(q, u + 2, r) - y) / 2;
      if (steep > 0.95 || fbm(u / 40 + 80, q / 40) < 0.36) continue;
      let k = 0, total = r.trees[0];
      while (k < 3 && pick > total) total += r.trees[++k];
      const kind = KINDS[k], scale = kind === 'rock' ? 0.4 + size ** 3 * 2.6 : 0.75 + size * 0.95;
      spots[kind].push({ x: centre(q) + u, y: y - 0.15, z: -q, scale, turn: tint * 6.28,
        color: kind === 'rock' ? color(r.rock, r.rock, 0, 0.9 + tint * 0.3) : color(r.leafA, r.leafB, tint, 0.85 + size * 0.35) });
    }
    for (let i = 0; i < 16; i++) {
      const q = q0 + rng() * CHUNK, r = sceneryAt(q), sign = rng() < 0.5 ? -1 : 1, n = rng();
      if (r.snow > 0.8 || r.terrace > 0.5) continue;
      for (let j = 0; j < 4; j++) spots.reeds.push({ x: centre(q + j) + sign * (halfWidth(q + j) - 0.4 + rng()), y: -0.2, z: -q - j, scale: 0.8 + n * 0.6, turn: rng() * 6, color: color(r.leafB, r.shore, 0.4, 0.9) });
    }
    const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (const [kind, list] of Object.entries(spots)) {
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(this.geometry[kind], this.propMaterial, list.length);
      list.forEach((p, i) => {
        mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(p.x, p.y, p.z), turn.setFromAxisAngle(up, p.turn), new THREE.Vector3(p.scale, p.scale, p.scale)));
        mesh.setColorAt(i, p.color);
      });
      mesh.computeBoundingSphere();
      group.add(mesh);
    }

    if (rng() < 0.4) {
      const q = q0 + rng() * CHUNK, r = sceneryAt(q), sign = rng() < 0.5 ? -1 : 1, u = sign * (halfWidth(q) + 7.5);
      const house = new THREE.Group();
      house.add(new THREE.Mesh(this.cabinBody, this.propMaterial), new THREE.Mesh(this.cabinPanes, this.paneMaterial));
      house.position.set(centre(q) + u, Math.max(0.7, height(q, u, r)), -q);
      house.rotation.y = -sign * Math.PI / 2 - Math.atan(slope(q));
      group.add(house);
    }
    // A bridge marks the way into each new region.
    const border = Math.ceil(q0 / REGION_LENGTH) * REGION_LENGTH;
    if (border < q0 + CHUNK) {
      const mesh = new THREE.Mesh(bridge(halfWidth(border) + 9), this.propMaterial);
      mesh.userData.own = true;
      mesh.position.set(centre(border), 0, -border); mesh.rotation.y = -Math.atan(slope(border));
      group.add(mesh);
    }
    this.scene.add(group);
    this.#chunks.set(index, group);
    group.children[0].userData.own = true;
  }

  #removeChunk(index) {
    const group = this.#chunks.get(index);
    this.scene.remove(group);
    group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.userData.own) o.geometry.dispose(); });
    this.#chunks.delete(index);
  }

  update(dt, q, camera) {
    this.#time += dt; this.#frame++;
    const now = Math.floor(q / CHUNK), first = this.#chunks.size === 0;
    for (const i of [...this.#chunks.keys()]) if (i < now - BEHIND || i > now + AHEAD) this.#removeChunk(i);
    let missing = [];
    for (let i = now - BEHIND; i <= now + AHEAD; i++) if (!this.#chunks.has(i)) missing.push(i);
    if (!first && missing.length < 6) missing = missing.slice(0, 1); // one per frame while rowing, to avoid hitches
    missing.forEach((i) => this.#buildChunk(i));

    const r = sceneryAt(q), u = this.sky.material.uniforms;
    const az = r.azimuth * Math.PI / 180, el = r.elevation * Math.PI / 180;
    u.sunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    u.top.value.setRGB(...r.top); u.horizon.value.setRGB(...r.horizon); u.sunColor.value.setRGB(...r.sun);
    u.stars.value = r.stars; u.aurora.value = r.aurora; u.cloud.value = r.cloud; u.time.value = this.#time;
    this.sky.position.copy(camera.position);
    this.scene.fog.color.setRGB(...r.horizon); this.scene.fog.density = r.fog;
    this.sun.color.setRGB(...r.sun); this.sun.intensity = r.light;
    this.sun.target.position.copy(camera.position); this.sun.position.copy(camera.position).addScaledVector(u.sunDir.value, 100);
    this.hemisphere.color.setRGB(...r.horizon.map((v, i) => lerp(v, r.top[i], 0.35)));
    this.hemisphere.groundColor.setRGB(...r.ground.map((v) => v * 0.6)); this.hemisphere.intensity = r.ambient * 1.4;

    const w = this.water.material.uniforms;
    this.water.position.set(camera.position.x, 0, camera.position.z);
    w.time.value = this.#time * 0.35; w.sunDirection.value.copy(u.sunDir.value);
    w.sunColor.value.setRGB(...r.sun.map((v) => v * 0.55)); w.waterColor.value.setRGB(...r.water);

    const loop = (this.#time * 9) % 520, p = place(Math.max(1, this.#birdBase(q) + loop), 14 * Math.sin(this.#time / 9));
    this.birds.position.set(p.x, 21 + 3 * Math.sin(this.#time / 5), p.z); this.birds.rotation.y = p.heading;
    this.birds.visible = r.stars < 0.5;
    this.birds.children.forEach((b, i) => { const a = Math.sin(this.#time * 7 + i) * 0.55; b.children[0].rotation.z = -a; b.children[1].rotation.z = a; });
  }

  #birdStart = 0; #birdLap = -1;
  #birdBase(q) {
    const lap = Math.floor((this.#time * 9) / 520);
    if (lap !== this.#birdLap) { this.#birdLap = lap; this.#birdStart = q - 60; }
    return this.#birdStart;
  }
}
