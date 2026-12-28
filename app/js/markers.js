import * as THREE from 'three';
import { halfWidth, place } from './course.js';
import { formatTime } from './session.js';

function sign(text, color) {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = color; c.fillRect(0, 0, 512, 128);
  c.fillStyle = color === '#ff6a2b' ? '#1c0d05' : '#0c2a33';
  c.font = '600 92px Barlow'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 256, 70);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return map;
}

// Buoy lanes, distance boards and the finish arch for one row.
export class Markers extends THREE.Group {
  #last = null; #buoys; #m = new THREE.Matrix4(); #owned = [];
  static LANES = [-3.4, 3.4, 10.2]; static SPACING = 12.5; static WINDOW = 26;

  constructor(start, goal, hasRival) {
    super();
    this.start = start;
    this.length = goal?.type === 'distance' ? goal.value : Infinity;
    this.lanes = hasRival ? Markers.LANES : Markers.LANES.slice(0, 2);
    const geometry = new THREE.SphereGeometry(0.17, 10, 8), material = new THREE.MeshStandardMaterial({ roughness: 0.4 });
    this.#owned.push(geometry, material);
    this.#buoys = new THREE.InstancedMesh(geometry, material, this.lanes.length * Markers.WINDOW);
    this.#buoys.frustumCulled = false;
    this.add(this.#buoys);

    if (goal?.type === 'distance') {
      const step = goal.value <= 1000 ? 100 : goal.value <= 2000 ? 250 : 500;
      for (let left = step; left < goal.value; left += step) this.#board(goal.value - left, `${left} m to go`);
      this.#arch(goal.value);
    } else {
      for (let d = 500; d <= 20000; d += 500) this.#board(d, `${d.toLocaleString('en')} m`);
    }
  }

  #panel(text, color, w, h) {
    const map = sign(text, color), material = new THREE.MeshBasicMaterial({ map }), geometry = new THREE.PlaneGeometry(w, h);
    this.#owned.push(map, material, geometry);
    return new THREE.Mesh(geometry, material);
  }

  #post(x, h) {
    const geometry = new THREE.CylinderGeometry(0.07, 0.07, h, 6), material = new THREE.MeshLambertMaterial({ color: 0xe9efe9 });
    this.#owned.push(geometry, material);
    const post = new THREE.Mesh(geometry, material); post.position.set(x, h / 2 - 0.5, -0.06);
    return post;
  }

  #group(d) {
    const p = place(this.start + d), g = new THREE.Group();
    g.position.set(p.x, 0, p.z); g.rotation.y = p.heading; this.add(g);
    return [g, halfWidth(p.q)];
  }

  #board(d, text) {
    const [g] = this.#group(d), panel = this.#panel(text, '#f1f6f1', 3.4, 0.85);
    panel.position.set(-7.6, 1.9, 0);
    g.add(panel, this.#post(-9, 2.6), this.#post(-6.2, 2.6));
  }

  #arch(d) {
    const [g] = this.#group(d), w = 18, panel = this.#panel('Finish', '#ff6a2b', 7, 1.75);
    panel.position.set(4.5, 5.6, 0.1);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w * 2, 0.5, 0.3), new THREE.MeshLambertMaterial({ color: 0xf1f6f1 }));
    bar.position.set(4.5, 6.4, -0.1); this.#owned.push(bar.geometry, bar.material);
    g.add(panel, bar);
    for (const x of [4.5 - w, 4.5 + w]) { const post = this.#post(x, 7); post.scale.set(3, 1, 3); g.add(post); }
  }

  update(distance, time) {
    const first = Math.floor(distance / Markers.SPACING) - 5;
    this.#buoys.position.y = Math.sin(time * 1.7) * 0.02;
    if (first === this.#last) return;
    this.#last = first;
    const orange = new THREE.Color(0xff5a1c), white = new THREE.Color(0xf4f7f2);
    let i = 0;
    for (const lane of this.lanes) for (let k = 0; k < Markers.WINDOW; k++) {
      const d = (first + k) * Markers.SPACING, p = place(Math.max(0, this.start + d), lane);
      const shown = d >= 0 && d <= this.length;
      this.#buoys.setMatrixAt(i, this.#m.makeTranslation(p.x, shown ? 0.03 : -50, p.z));
      const nearEnd = d <= 100 || this.length - d <= 250;
      this.#buoys.setColorAt(i++, nearEnd || (first + k) % 8 === 0 ? orange : white);
    }
    this.#buoys.instanceMatrix.needsUpdate = true; this.#buoys.instanceColor.needsUpdate = true;
  }

  dispose() { this.removeFromParent(); this.#buoys.dispose(); this.#owned.forEach((o) => o.dispose()); }
}
export const goalName = (goal) => !goal ? 'Just row' : goal.type === 'distance' ? `${goal.value.toLocaleString('en')} m` : `${formatTime(goal.value).split(':')[0]} min`;
