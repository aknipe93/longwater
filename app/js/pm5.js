// Concept2 PM5 Bluetooth protocol: UUIDs, packet decoding, and the live connection.
export const uuid = (id) => `ce06${id}-43e5-11e4-916c-0800200c9a66`;
export const DISCOVERY_SERVICE = uuid('0000');
export const ROWING_SERVICE = uuid('0030');

export const StrokeState = { MIN_SPEED: 0, ACCELERATE: 1, DRIVE: 2, DWELL: 3, RECOVERY: 4 };

const u8 = (v, o) => v.getUint8(o);
const u16 = (v, o) => v.getUint16(o, true);
const u24 = (v, o) => v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getUint8(o + 2) << 16);
const LBF_TO_N = 4.44822;

// Each decoder takes a DataView and returns only the fields that packet carries.
export const decoders = {
  '0031': (v) => v.byteLength < 19 ? null : ({
    elapsed: u24(v, 0) / 100,
    distance: u24(v, 3) / 10,
    workoutState: u8(v, 8),
    rowing: u8(v, 9) === 1,
    strokeState: u8(v, 10),
    dragFactor: u8(v, 18),
  }),
  '0032': (v) => v.byteLength < 11 ? null : ({
    speed: u16(v, 3) / 1000,
    rate: u8(v, 5),
    heartRate: [0, 255].includes(u8(v, 6)) ? null : u8(v, 6),
    pace: u16(v, 7) / 100, // seconds per 500 m, 0 when idle
    averagePace: u16(v, 9) / 100,
  }),
  '0033': (v) => v.byteLength < 8 ? null : ({
    calories: u16(v, 6),
  }),
  '0035': (v) => v.byteLength < 20 ? null : ({
    driveLength: u8(v, 6) / 100,
    driveTime: u8(v, 7) / 100,
    recoveryTime: u16(v, 8) / 100,
    strokeDistance: u16(v, 10) / 100,
    peakForce: (u16(v, 12) / 10) * LBF_TO_N,
    strokeCount: u16(v, 18),
  }),
  '0036': (v) => v.byteLength < 9 ? null : ({
    watts: u16(v, 3),
  }),
};

// The force curve arrives split over several notifications.
export class ForceCurveAssembler {
  #parts = [];
  push(v) {
    if (v.byteLength < 2) return null;
    const total = u8(v, 0) >> 4;
    const words = Math.min(u8(v, 0) & 0x0f, (v.byteLength - 2) >> 1);
    const seq = u8(v, 1);
    if (seq === 0) this.#parts = [];
    if (seq !== this.#parts.length) { this.#parts = []; return null; } // lost a packet
    this.#parts.push(Array.from({ length: words }, (_, i) => u16(v, 2 + i * 2) * LBF_TO_N));
    if (this.#parts.length < total) return null;
    const curve = this.#parts.flat();
    this.#parts = [];
    return curve;
  }
}

export const emptyTelemetry = () => ({
  elapsed: 0, distance: 0, workoutState: 0, rowing: false, strokeState: 0, dragFactor: 0,
  speed: 0, rate: 0, heartRate: null, pace: 0, averagePace: 0, calories: 0,
  driveLength: 0, driveTime: 0, recoveryTime: 0, strokeDistance: 0, peakForce: 0,
  strokeCount: 0, watts: 0, forceCurve: [],
});

// Base for anything that produces PM5 packets. Events: 'packet' (detail: id), 'status'.
export class PacketSource extends EventTarget {
  telemetry = emptyTelemetry();
  status = 'disconnected';
  name = '';
  #curve = new ForceCurveAssembler();

  receive(id, view) {
    if (id === '003D') {
      const curve = this.#curve.push(view);
      if (!curve) return;
      this.telemetry.forceCurve = curve;
    } else {
      const fields = decoders[id]?.(view);
      if (!fields) return;
      Object.assign(this.telemetry, fields);
    }
    this.dispatchEvent(new CustomEvent('packet', { detail: id }));
  }

  setStatus(status) {
    this.status = status;
    this.dispatchEvent(new Event('status'));
  }
}

const withTimeout = (promise, ms, message) => {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
};

export class PM5 extends PacketSource {
  #device;
  #closed = false;

  // Must be called from a click: Web Bluetooth requires a user gesture.
  async connect() {
    this.setStatus('searching');
    try {
      this.#device = await navigator.bluetooth.requestDevice({
        filters: [{ namePrefix: 'PM5' }, { services: [DISCOVERY_SERVICE] }],
        optionalServices: [ROWING_SERVICE],
      });
      this.name = this.#device.name || 'PM5';
      this.#device.addEventListener('gattserverdisconnected', () => this.#reconnect());
      this.setStatus('connecting');
      await this.#open();
    } catch (error) {
      this.close();
      throw error;
    }
  }

  async #open() {
    const server = await withTimeout(this.#device.gatt.connect(), 20000, 'The PM5 did not answer.');
    const service = await withTimeout(server.getPrimaryService(ROWING_SERVICE), 20000,
      'The PM5 connected but its rowing data was not available.');
    try {
      const sampleRate = await service.getCharacteristic(uuid('0034'));
      await sampleRate.writeValue(Uint8Array.of(3)); // 100 ms updates
    } catch (error) {
      console.warn('Using the PM5 default sample rate:', error.message);
    }
    for (const id of ['0031', '0032', '0033', '0035', '0036', '003D']) {
      try {
        const characteristic = await service.getCharacteristic(uuid(id.toLowerCase()));
        characteristic.addEventListener('characteristicvaluechanged', (e) => this.receive(id, e.target.value));
        await characteristic.startNotifications();
      } catch (error) {
        if (id === '0031' || id === '0032') throw error; // the game cannot run without these
        console.warn(`PM5 characteristic ${id} unavailable:`, error.message);
      }
    }
    this.setStatus('connected');
  }

  async #reconnect() {
    // During #open a drop surfaces as an error there, so only handle established links.
    if (this.#closed || this.status !== 'connected') return;
    this.setStatus('reconnecting');
    for (let attempt = 0; attempt < 10 && !this.#closed; attempt++) {
      await new Promise((r) => setTimeout(r, Math.min(1000 * (attempt + 1), 5000)));
      if (this.#closed) return;
      try { await this.#open(); return; } catch (error) { console.warn('Reconnect failed:', error.message); }
    }
    if (!this.#closed) this.setStatus('disconnected');
  }

  close() {
    this.#closed = true;
    if (this.#device?.gatt.connected) this.#device.gatt.disconnect();
    this.setStatus('disconnected');
  }
}
