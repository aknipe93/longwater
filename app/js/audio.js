// All sound is synthesised from filtered noise: river ambience, blade catch, and run under the hull.
export class Sound {
  #ctx; #master; #noise; #run; muted = false;

  start() { // needs a user gesture
    if (this.#ctx) return;
    const ctx = this.#ctx = new AudioContext();
    this.#master = ctx.createGain(); this.#master.gain.value = this.muted ? 0 : 0.5; this.#master.connect(ctx.destination);
    this.#noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const data = this.#noise.getChannelData(0); let brown = 0;
    for (let i = 0; i < data.length; i++) { brown = (brown + 0.04 * (Math.random() * 2 - 1)) / 1.02; data[i] = brown * 6 + (Math.random() * 2 - 1) * 0.12; }
    this.#loop('lowpass', 500, 0.07);
    this.#run = this.#loop('bandpass', 900, 0);
  }
  #loop(type, frequency, level) {
    const source = this.#ctx.createBufferSource(), filter = this.#ctx.createBiquadFilter(), gain = this.#ctx.createGain();
    source.buffer = this.#noise; source.loop = true; filter.type = type; filter.frequency.value = frequency; gain.gain.value = level;
    source.connect(filter).connect(gain).connect(this.#master); source.start();
    return gain;
  }
  speed(v) { this.#run?.gain.setTargetAtTime(Math.min(0.3, v * 0.045), this.#ctx.currentTime, 0.4); }
  splash(strength) {
    if (!this.#ctx) return;
    const now = this.#ctx.currentTime, source = this.#ctx.createBufferSource(), filter = this.#ctx.createBiquadFilter(), gain = this.#ctx.createGain();
    source.buffer = this.#noise; filter.type = 'bandpass'; filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(1500, now); filter.frequency.exponentialRampToValueAtTime(420, now + 0.4);
    gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(strength, now + 0.03); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    source.connect(filter).connect(gain).connect(this.#master); source.start(now, Math.random() * 3, 0.6);
  }
  toggle() { this.muted = !this.muted; if (this.#ctx) this.#master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.#ctx.currentTime, 0.05); return this.muted; }
}
