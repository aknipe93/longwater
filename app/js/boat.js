import * as THREE from 'three';
import { clamp01, lerp, smooth } from './course.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const PIVOT = { x: 0.8, y: 0.44, z: 0.1 }, INBOARD = 0.86, OUTBOARD = 1.95;

function hullGeometry() {
  // Loft a round-bottomed shell: bow at -z, stern at +z.
  const rings = 40, around = 12, pos = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const t = (i / rings) * 2 - 1, taper = Math.max(0.012, 1 - Math.abs(t) ** 2.4), z = t * 4.1;
    for (let j = 0; j < around; j++) {
      const a = (j / around) * Math.PI * 2, y = Math.sin(a);
      pos.push(Math.cos(a) * 0.17 * taper, y < 0 ? y * 0.13 * Math.sqrt(taper) + 0.05 : y * 0.09 * Math.sqrt(taper) + 0.05, z);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < around; j++) {
    const a = i * around + j, b = i * around + (j + 1) % around, c = a + around, d = b + around;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// Moves the crew through the stroke. x: 0 = catch, 1 = finish.
export class StrokeAnimator {
  x = 0; driving = false; active = false;
  #from = 0; #t = 0; #duration = 0.8;
  onCatch = null; onFinish = null;

  update(dt, { strokeState, rate, driveTime, recoveryTime, rowing }) {
    const driving = strokeState === 2;
    if (driving !== this.driving && (driving || strokeState >= 3 || !rowing)) {
      const cycle = rate > 0 ? 60 / rate : 2.6;
      this.driving = driving; this.#from = this.x; this.#t = 0; this.active = true;
      // The monitor reports last stroke's timings, which is the best guess for this one.
      this.#duration = driving ? clampTo(driveTime || cycle * 0.35, 0.4, 1.4) : clampTo(recoveryTime || cycle * 0.62, 0.7, 4);
      if (driving) this.onCatch?.(); else this.onFinish?.();
    }
    if (!this.active) return;
    this.#t += dt;
    const p = clamp01(this.#t / this.#duration);
    this.x = this.driving ? lerp(this.#from, 1, Math.sin(p * Math.PI / 2) * 0.45 + smooth(p) * 0.55) : lerp(this.#from, 0, smooth(p));
  }
}
const clampTo = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class Boat extends THREE.Group {
  #limbs = []; #blade = 0;

  constructor({ hull = 0xf4f1e8, accent = 0xff6a2b, shirt = 0xff6a2b, ghost = false } = {}) {
    super();
    const material = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...(ghost ? { transparent: true, opacity: 0.5, depthWrite: true } : {}), ...extra });
    const add = (geometry, mat, parent = this) => { const m = new THREE.Mesh(geometry, mat); parent.add(m); return m; };
    const mHull = material(hull, { roughness: 0.25 }), mAccent = material(accent), mDark = material(0x23313a), mMetal = material(0xaeb9bd, { metalness: 0.4 });
    const skin = material(0xb87a56, { roughness: 0.7 }), cloth = material(shirt, { roughness: 0.8 }), shorts = material(0x1f2d3a, { roughness: 0.8 });
    this.ghost = ghost;

    add(hullGeometry(), mHull);
    for (const z of [-3.1, 3.1]) add(new THREE.BoxGeometry(0.2, 0.012, 0.9), mAccent).position.set(0, 0.125, z);
    add(new THREE.SphereGeometry(0.05, 10, 8), mAccent).position.set(0, 0.06, -4.1);
    const well = add(new THREE.BoxGeometry(0.3, 0.05, 1.9), mDark); well.position.set(0, 0.135, 0.05);
    for (const x of [-0.09, 0.09]) add(new THREE.BoxGeometry(0.02, 0.03, 1), mMetal).position.set(x, 0.17, -0.1);
    const stretcher = add(new THREE.BoxGeometry(0.28, 0.26, 0.03), mDark); stretcher.position.set(0, 0.24, 0.56); stretcher.rotation.x = 0.7;
    this.seat = add(new THREE.BoxGeometry(0.28, 0.04, 0.22), mDark);

    const rod = (a, b, r, mat, parent) => {
      const m = add(new THREE.CylinderGeometry(r, r, 1, 7), mat, parent);
      stretch(m, a, b); return m;
    };
    this.oars = [1, -1].map((side) => {
      for (const z of [-0.35, 0.45]) rod(V(side * 0.14, 0.13, z), V(side * PIVOT.x, PIVOT.y - 0.03, PIVOT.z), 0.014, mMetal);
      const oar = new THREE.Group();
      oar.position.set(side * PIVOT.x, PIVOT.y, PIVOT.z); oar.rotation.order = 'YZX';
      this.add(oar);
      const shaft = add(new THREE.CylinderGeometry(0.02, 0.024, INBOARD + OUTBOARD - 0.4, 8).rotateZ(Math.PI / 2), mDark, oar);
      shaft.position.x = side * ((OUTBOARD - 0.4 - INBOARD) / 2);
      add(new THREE.CylinderGeometry(0.027, 0.027, 0.16, 8).rotateZ(Math.PI / 2), mAccent, oar).position.x = side * -(INBOARD - 0.08);
      add(new THREE.BoxGeometry(0.46, 0.2, 0.018), mHull, oar).position.x = side * (OUTBOARD - 0.23);
      add(new THREE.BoxGeometry(0.12, 0.202, 0.022), mAccent, oar).position.x = side * (OUTBOARD - 0.1);
      return { side, group: oar };
    });

    const limb = (r, mat) => { const m = add(new THREE.CapsuleGeometry(r, 1, 3, 9), mat); m.userData.radius = r; this.#limbs.push(m); return m; };
    this.torso = add(new THREE.CapsuleGeometry(0.145, 0.34, 4, 12).scale(1.15, 1, 0.78), cloth);
    this.hips = add(new THREE.SphereGeometry(0.15, 12, 9).scale(1.15, 0.8, 1), shorts);
    this.neck = limb(0.05, skin);
    this.head = new THREE.Group(); this.add(this.head);
    add(new THREE.SphereGeometry(0.105, 14, 12).scale(0.88, 1.12, 1), skin, this.head);
    add(new THREE.SphereGeometry(0.113, 14, 8, 0, 6.3, 0, 1.45).scale(0.92, 1, 1.02), mAccent, this.head).position.y = 0.02;
    add(new THREE.BoxGeometry(0.15, 0.015, 0.1), mAccent, this.head).position.set(0, 0.045, 0.13);
    this.sides = [1, -1].map((side) => ({
      side, thigh: limb(0.072, shorts), shin: limb(0.05, skin), upper: limb(0.046, cloth), fore: limb(0.037, skin),
      hand: add(new THREE.SphereGeometry(0.045, 8, 6), skin), foot: add(new THREE.BoxGeometry(0.09, 0.09, 0.24), mAccent),
    }));

    if (!ghost) {
      this.wake = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms: { strength: { value: 0 }, time: { value: 0 } },
        vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: `varying vec2 v; uniform float strength, time;
          void main(){ float back = 1.0 - v.y; float x = abs(v.x-.5)*2.; float arm = back*.85+.03;
            float line = smoothstep(.07+.08*back, 0., abs(x-arm)); float mid = smoothstep(.10+.12*back,0.,x)*.55;
            float ripple = .65+.35*sin(back*70.-time*9.+x*8.);
            gl_FragColor = vec4(vec3(.93,.98,1.), (line*ripple+mid)*pow(1.-back,1.6)*smoothstep(0.,.05,back)*strength); }`,
      }));
      this.wake.scale.set(5, 1, 15); this.wake.position.set(0, 0.025, 9.5); this.wake.renderOrder = 2;
      this.add(this.wake);
    }
    this.pose(0, false, 0);
  }

  // Returns world positions of both blades, for puddles.
  bladePositions() {
    return this.oars.map(({ side, group }) => group.localToWorld(V(side * (OUTBOARD - 0.23), 0, 0)));
  }

  pose(x, driving, dt) {
    const legs = smooth(x / 0.68), back = smooth((x - 0.28) / 0.55), arms = smooth((x - 0.6) / 0.4);
    // The blade drops in quickly at the catch and lifts cleanly at the finish.
    this.#blade += ((driving && x < 0.97 ? 1 : 0) - this.#blade) * Math.min(1, dt * 14);
    const wet = this.#blade, sweep = lerp(0.98, -0.56, x), dip = lerp(0.115, 0.25, wet);
    this.seat.position.set(0, 0.2, lerp(0.14, -0.42, legs));
    const hip = V(0, 0.33, this.seat.position.z), lean = lerp(0.5, -0.42, back), spine = V(0, Math.cos(lean), Math.sin(lean));
    const chest = hip.clone().addScaledVector(spine, 0.5);
    this.hips.position.copy(hip);
    this.torso.position.copy(hip).addScaledVector(spine, 0.28); this.torso.rotation.x = lean;
    const headAt = chest.clone().addScaledVector(V(0, Math.cos(lean * 0.4), Math.sin(lean * 0.4)), 0.25);
    this.head.position.copy(headAt); this.head.rotation.x = lean * 0.15;
    stretch(this.neck, chest.clone().addScaledVector(spine, -0.02), headAt);

    for (const { side, group } of this.oars) group.rotation.set((1 - wet) * 1.35, side * sweep, -side * dip);
    for (const s of this.sides) {
      const { side } = s, out = Math.cos(sweep) * Math.cos(dip);
      const hand = V(side * (PIVOT.x - INBOARD * out), PIVOT.y + INBOARD * Math.sin(dip), PIVOT.z + INBOARD * Math.sin(sweep) * Math.cos(dip));
      hand.x = side * Math.max(0.05, side * hand.x + 0.06);
      const shoulder = chest.clone().add(V(side * 0.18, -0.03, 0)), foot = V(side * 0.08, 0.27, 0.5), hipJoint = hip.clone().add(V(side * 0.09, 0, 0));
      const knee = joint(hipJoint, foot, 0.46, 0.46, V(side * 0.15, 1, 0)), elbow = joint(shoulder, hand, 0.31, 0.3, V(side * (0.5 + arms * 0.5), -0.7, -0.3));
      stretch(s.thigh, hipJoint, knee); stretch(s.shin, knee, foot);
      stretch(s.upper, shoulder, elbow); stretch(s.fore, elbow, hand);
      s.hand.position.copy(hand); s.foot.position.copy(foot).add(V(0, -0.01, 0.03)); s.foot.rotation.x = -0.8;
    }
  }
}

function stretch(mesh, a, b) {
  const d = b.clone().sub(a), length = Math.max(0.001, d.length()), r = mesh.userData.radius;
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.quaternion.setFromUnitVectors(V(0, 1, 0), d.divideScalar(length));
  mesh.scale.y = r ? (length + r) / (1 + 2 * r) : length;
}
// Two-bone joint position, bent towards `pole`.
function joint(a, b, l1, l2, pole) {
  const d = b.clone().sub(a), dist = Math.min(d.length(), (l1 + l2) * 0.999);
  d.normalize();
  const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const bend = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return a.clone().addScaledVector(d, along).addScaledVector(bend, off);
}

// Rings left on the water where each blade comes out.
export class Puddles {
  #items = []; #next = 0;
  constructor(scene) {
    const geometry = new THREE.RingGeometry(0.55, 0.75, 22).rotateX(-Math.PI / 2);
    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xeaf7f7, transparent: true, opacity: 0, depthWrite: false }));
      mesh.renderOrder = 2; mesh.visible = false; scene.add(mesh);
      this.#items.push({ mesh, age: 9 });
    }
  }
  drop(position) {
    const item = this.#items[this.#next++ % this.#items.length];
    item.age = 0; item.mesh.position.set(position.x, 0.03, position.z);
  }
  update(dt) {
    for (const item of this.#items) {
      item.age += dt; const f = item.age / 4.5;
      item.mesh.visible = f < 1;
      if (f < 1) { item.mesh.material.opacity = 0.5 * (1 - f) ** 2; item.mesh.scale.setScalar(0.35 + f * 1.7); }
    }
  }
}
