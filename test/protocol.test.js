import test from 'node:test';
import assert from 'node:assert/strict';
import { decoders, ForceCurveAssembler } from '../app/js/pm5.js';
import { Simulator } from '../app/js/simulator.js';

const view = (...bytes) => new DataView(Uint8Array.from(bytes).buffer);

test('decodes hand-built PM5 packets at the documented offsets', () => {
  // 1:23.45 elapsed (8345 = 0x2099), 70000.0 m exercises the third byte (700000 = 0x0AAE60)
  const status = decoders['0031'](view(0x99, 0x20, 0, 0x60, 0xae, 0x0a, 1, 0, 1, 1, 2, 0, 0, 0, 0, 0, 0, 0, 117));
  assert.deepEqual(status, { elapsed: 83.45, distance: 70000, workoutState: 1, rowing: true, strokeState: 2, dragFactor: 117 });
  // 4.000 m/s, 28 spm, no heart rate, 2:05.00 pace
  const extra = decoders['0032'](view(0, 0, 0, 0xa0, 0x0f, 28, 255, 0xd4, 0x30, 0xd4, 0x30, 0, 0, 0, 0, 0, 0));
  assert.deepEqual(extra, { speed: 4, rate: 28, heartRate: null, pace: 125, averagePace: 125 });
  assert.equal(decoders['0033'](view(0, 0, 0, 1, 200, 0, 0x2c, 1)).calories, 300);
  const stroke = decoders['0035'](view(0, 0, 0, 0, 0, 0, 140, 80, 0xaf, 0, 0, 4, 0xe8, 3, 0, 0, 0, 0, 5, 1));
  assert.equal(stroke.driveLength, 1.4); assert.equal(stroke.driveTime, 0.8);
  assert.equal(stroke.recoveryTime, 1.75); assert.equal(stroke.strokeCount, 261);
  assert.ok(Math.abs(stroke.peakForce - 444.8) < 0.1);
  assert.equal(decoders['0036'](view(0, 0, 0, 0xfa, 0, 0, 0, 5, 1)).watts, 250);
});

test('ignores truncated packets', () => {
  for (const decode of Object.values(decoders)) assert.equal(decode(view(1, 2)), null);
});

test('assembles force curves and drops ones with a missing packet', () => {
  const a = new ForceCurveAssembler();
  assert.equal(a.push(view(0x22, 0, 1, 0, 2, 0)), null);
  assert.equal(a.push(view(0x21, 1, 3, 0)).length, 3);
  assert.equal(a.push(view(0x32, 0, 1, 0, 2, 0)), null);
  assert.equal(a.push(view(0x32, 2, 1, 0, 2, 0)), null);
  assert.equal(a.push(view(0x11, 0, 9, 0)).length, 1);
});

test('simulator settles at its target pace', () => {
  const s = new Simulator();
  for (let i = 0; i < 600; i++) s.step(0.1);
  assert.ok(Math.abs(s.telemetry.pace - 125) < 0.2);
  assert.ok(Math.abs(s.telemetry.watts - 179) < 2);
  assert.equal(s.telemetry.forceCurve.length, 34);
  assert.ok(s.telemetry.strokeCount >= 23);
});
