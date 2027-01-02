// Pure game logic: no DOM, no 3D. Everything here is covered by tests.

// Position in a recorded row at time t. samples: [[seconds, metres], ...]
export function distanceAt(samples, t) {
  if (!samples.length || t <= 0) return 0;
  let lo = 0, hi = samples.length - 1;
  if (t >= samples[hi][0]) return samples[hi][1];
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (samples[mid][0] <= t) lo = mid; else hi = mid; }
  const [t0, d0] = samples[lo], [t1, d1] = samples[hi];
  return t1 > t0 ? d0 + ((d1 - d0) * Math.max(0, t - t0)) / (t1 - t0) : d1;
}

// One row, measured from wherever the monitor's counters were when it began.
export class Session {
  elapsed = 0; distance = 0; samples = [[0, 0]]; finished = false;
  #offsetT; #offsetD; #lastT; #lastD; #rateSum = 0; #rateTime = 0; #heartSum = 0; #heartTime = 0;

  // goal: null | {type: 'distance', value: metres} | {type: 'time', value: seconds}
  // rival: null | {type: 'pace', pace} | {type: 'best', samples}
  constructor(goal, rival) { this.goal = goal; this.rival = rival; }

  get started() { return this.distance > 0; }
  get averagePace() { return this.distance > 0 ? (this.elapsed / this.distance) * 500 : 0; }
  get averageRate() { return this.#rateTime ? this.#rateSum / this.#rateTime : 0; }
  get averageHeartRate() { return this.#heartTime ? this.#heartSum / this.#heartTime : 0; }
  get progress() {
    if (!this.goal) return 0;
    return Math.min(1, (this.goal.type === 'distance' ? this.distance : this.elapsed) / this.goal.value);
  }

  // Call for each general status packet: elapsed and distance always arrive together there.
  update({ elapsed, distance, rate, heartRate }) {
    if (this.finished) return;
    if (this.#lastT === undefined) {
      this.#offsetT = -elapsed; this.#offsetD = -distance;
    } else if (elapsed < this.#lastT - 0.5 || distance < this.#lastD - 0.5) {
      // The monitor started a new workout or interval: carry on from our own totals.
      this.#offsetT = this.elapsed - elapsed; this.#offsetD = this.distance - distance;
    }
    this.#lastT = elapsed; this.#lastD = distance;

    let t = Math.max(this.elapsed, elapsed + this.#offsetT);
    let d = Math.max(this.distance, distance + this.#offsetD);
    if (this.goal) {
      const byDistance = this.goal.type === 'distance';
      const before = byDistance ? this.distance : this.elapsed;
      const after = byDistance ? d : t;
      if (after >= this.goal.value) {
        const f = after > before ? (this.goal.value - before) / (after - before) : 1;
        t = this.elapsed + (t - this.elapsed) * f;
        d = this.distance + (d - this.distance) * f;
        this.finished = true;
      }
    }
    if (rate > 0) { this.#rateSum += rate * (t - this.elapsed); this.#rateTime += t - this.elapsed; }
    if (heartRate > 0) { this.#heartSum += heartRate * (t - this.elapsed); this.#heartTime += t - this.elapsed; }
    if (t > this.elapsed) this.endedAt = Date.now();
    this.elapsed = t; this.distance = d;
    if (this.finished || t - this.samples.at(-1)[0] >= 1) this.samples.push([+t.toFixed(2), +d.toFixed(1)]);
  }

  rivalDistance(t = this.elapsed) {
    if (!this.rival) return null;
    return this.rival.type === 'pace' ? (500 / this.rival.pace) * t : distanceAt(this.rival.samples, t);
  }
}

// Turns stepped distance reports into smooth motion that always converges on the monitor's figure.
export class DistanceFollower {
  position = 0; velocity = 0;
  #samples = []; #age = 0; #clock = 0;

  report(distance) {
    // After a dropout the gap says nothing about current speed, so measure afresh.
    if (this.#samples.length && distance - this.#samples.at(-1)[1] > 10) this.#samples = [];
    this.#samples.push([this.#clock, distance]);
    while (this.#samples.length > 2 && this.#clock - this.#samples[0][0] > 1.5) this.#samples.shift();
    this.#age = 0;
  }

  update(dt) {
    this.#clock += dt; this.#age += dt;
    const first = this.#samples[0], last = this.#samples.at(-1);
    let v = 0;
    if (first && last[0] > first[0] && this.#age < 1.5) v = Math.min(8, (last[1] - first[1]) / (last[0] - first[0])); // faster than any sculler
    this.velocity += (v - this.velocity) * Math.min(1, dt * 4);
    if (!last) return;
    const target = last[1] + v * Math.min(this.#age, 0.6);
    this.position += Math.max(0, this.velocity * dt + (target - this.position) * Math.min(1, dt * 1.5));
  }
}

export const formatPace = (s) => {
  if (!(s > 0) || s >= 600) return '–:––';
  const tenths = Math.round(s * 10);
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
};
export const formatTime = (s, decimals = 0) => {
  const unit = 10 ** decimals, total = Math.floor(s * unit + 1e-6), secs = Math.floor(total / unit);
  const h = Math.floor(secs / 3600), m = Math.floor(secs / 60) % 60;
  const tail = String(secs % 60).padStart(2, '0') + (decimals ? '.' + String(total % unit).padStart(decimals, '0') : '');
  return h ? `${h}:${String(m).padStart(2, '0')}:${tail}` : `${m}:${tail}`;
};
