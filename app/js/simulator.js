import { PacketSource, StrokeState } from './pm5.js';

export const paceToWatts = (pace) => pace > 0 ? 2.8 / (pace / 500) ** 3 : 0;

const packet = (size, write) => { const v = new DataView(new ArrayBuffer(size)); write(v); return v; };
const put16 = (v, o, n) => v.setUint16(o, Math.round(n), true);
const put24 = (v, o, n) => { n = Math.round(n); put16(v, o, n & 0xffff); v.setUint8(o + 2, n >> 16); };

// Demo rower. It emits the same raw packets a PM5 sends, so the decoder is always in use.
export class Simulator extends PacketSource {
  name = 'Demo rower';
  pace = 125;
  rate = 24;
  #t = 0; #d = 0; #phase = 0; #strokes = 0; #driving = false; #speed = 0; #timer;

  start(timeScale = 1) {
    let last = performance.now();
    this.#timer = setInterval(() => {
      const now = performance.now();
      let dt = Math.min((now - last) / 1000, 1) * timeScale;
      last = now;
      for (; dt > 0; dt -= 0.1) this.step(Math.min(dt, 0.1));
    }, 100);
    this.setStatus('connected');
  }

  harder(amount) {
    this.pace = Math.min(180, Math.max(85, this.pace - amount * 2));
    this.rate = Math.round(24 + (125 - this.pace) * 0.25);
  }

  step(dt) {
    const cycle = 60 / this.rate;
    const drive = Math.min(0.85, cycle * 0.36);
    this.#speed += (500 / this.pace - this.#speed) * Math.min(1, dt * 0.8);
    this.#t += dt;
    this.#d += this.#speed * dt;
    this.#phase += dt;
    if (this.#phase >= cycle) this.#phase -= cycle;
    const driving = this.#phase < drive;
    const finished = this.#driving && !driving;
    this.#driving = driving;

    this.receive('0031', packet(19, (v) => {
      put24(v, 0, this.#t * 100); put24(v, 3, this.#d * 10);
      v.setUint8(8, 1); v.setUint8(9, 1);
      v.setUint8(10, driving ? StrokeState.DRIVE : StrokeState.RECOVERY); v.setUint8(18, 120);
    }));
    this.receive('0032', packet(17, (v) => {
      put24(v, 0, this.#t * 100); put16(v, 3, this.#speed * 1000); v.setUint8(5, this.rate);
      v.setUint8(6, Math.round(105 + paceToWatts(this.pace) * 0.22));
      put16(v, 7, Math.min(65535, 50000 / Math.max(this.#speed, 0.8)));
      put16(v, 9, Math.min(65535, (this.#t / this.#d) * 50000));
    }));
    this.receive('0033', packet(20, (v) => put16(v, 6, this.#t * 0.2)));
    if (finished) this.#finishStroke(drive, cycle);
  }

  #finishStroke(drive, cycle) {
    this.#strokes++;
    const watts = paceToWatts(500 / this.#speed);
    const peak = 60 + watts * 0.45; // lbf
    this.receive('0035', packet(20, (v) => {
      v.setUint8(6, 138); v.setUint8(7, Math.round(drive * 100)); put16(v, 8, (cycle - drive) * 100);
      put16(v, 10, this.#speed * cycle * 100); put16(v, 12, peak * 10); put16(v, 18, this.#strokes);
    }));
    this.receive('0036', packet(15, (v) => { put16(v, 3, watts); put16(v, 7, this.#strokes); }));
    const curve = Array.from({ length: 34 }, (_, i) => peak * Math.sin(Math.PI * (i / 33) ** 0.8) ** 1.1 * (0.95 + Math.random() * 0.07));
    const chunks = Math.ceil(curve.length / 9);
    for (let c = 0; c < chunks; c++) {
      const part = curve.slice(c * 9, c * 9 + 9);
      this.receive('003D', packet(2 + part.length * 2, (v) => {
        v.setUint8(0, (chunks << 4) | part.length); v.setUint8(1, c);
        part.forEach((n, i) => put16(v, 2 + i * 2, Math.max(0, n)));
      }));
    }
  }

  close() { clearInterval(this.#timer); this.setStatus('disconnected'); }
}
