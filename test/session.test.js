import test from 'node:test';
import assert from 'node:assert/strict';
import { Session, DistanceFollower, distanceAt, formatPace, formatTime } from '../app/js/session.js';

test('measures from the monitor reading at the start', () => {
  const s = new Session(null, null);
  s.update({ elapsed: 100, distance: 400, rate: 0 });
  assert.equal(s.started, false);
  s.update({ elapsed: 110, distance: 440, rate: 20, heartRate: 140 });
  assert.equal(s.averageHeartRate, 140); assert.ok(Date.now() - s.endedAt < 1000);
  assert.equal(s.distance, 40); assert.equal(s.elapsed, 10); assert.equal(s.averagePace, 125);
});

test('keeps totals when the monitor resets', () => {
  const s = new Session(null, null);
  s.update({ elapsed: 0, distance: 0 });
  s.update({ elapsed: 50, distance: 200 });
  s.update({ elapsed: 0, distance: 0 });
  s.update({ elapsed: 5, distance: 20 });
  assert.equal(s.distance, 220); assert.equal(s.elapsed, 55);
});

test('interpolates the finish and then stops', () => {
  const s = new Session({ type: 'distance', value: 500 }, null);
  s.update({ elapsed: 0, distance: 0 });
  s.update({ elapsed: 124, distance: 496 });
  s.update({ elapsed: 126, distance: 504 });
  assert.equal(s.finished, true); assert.equal(s.elapsed, 125); assert.equal(s.distance, 500);
  s.update({ elapsed: 130, distance: 520 });
  assert.equal(s.distance, 500);
  const timed = new Session({ type: 'time', value: 60 }, null);
  timed.update({ elapsed: 0, distance: 0 });
  timed.update({ elapsed: 59, distance: 236 });
  timed.update({ elapsed: 61, distance: 244 });
  assert.equal(timed.elapsed, 60); assert.equal(timed.distance, 240);
});

test('rivals: pace boat and recorded best', () => {
  assert.equal(new Session(null, { type: 'pace', pace: 125 }).rivalDistance(10), 40);
  const samples = [[0, 0], [10, 30], [20, 80]];
  assert.equal(distanceAt(samples, 5), 15); assert.equal(distanceAt(samples, 15), 55);
  assert.equal(distanceAt(samples, 99), 80);
});

test('follower is smooth, accurate, never reverses, and stops when the link drops', () => {
  const f = new DistanceFollower();
  let last = 0, maxStep = 0, d = 0;
  for (let i = 0; i < 60 * 20; i++) {
    if (i % 15 === 0) { d = (i / 60) * 4; f.report(d); }
    f.update(1 / 60);
    assert.ok(f.position >= last);
    if (i > 300) maxStep = Math.max(maxStep, f.position - last);
    last = f.position;
  }
  assert.ok(Math.abs(f.position - 80) < 0.5, `${f.position}`);
  assert.ok(maxStep < 0.08, `${maxStep}`);
  for (let i = 0; i < 300; i++) f.update(1 / 60);
  assert.ok(f.velocity < 0.05); assert.ok(f.position < 84);
});

test('formatting', () => {
  assert.equal(formatPace(119.96), '2:00.0'); assert.equal(formatPace(0), '–:––');
  assert.equal(formatTime(425.67, 1), '7:05.6'); assert.equal(formatTime(3725), '1:02:05');
});

test('follower catches up after a dropout without overshooting', () => {
  const f = new DistanceFollower();
  let d = 0;
  const row = (seconds) => { for (let i = 0; i < seconds * 60; i++) { if (i % 6 === 0) { d += 0.4; f.report(d); } f.update(1 / 60); assert.ok(f.position < d + 3, `${f.position} vs ${d}`); } };
  row(10);
  for (let i = 0; i < 30 * 60; i++) f.update(1 / 60); // link lost for 30 s while rowing on
  d += 120;
  row(6);
  assert.ok(Math.abs(f.position - d) < 1, `${f.position} vs ${d}`);
});

test('follower does not overshoot after the window was minimised', () => {
  const f = new DistanceFollower();
  let d = 0;
  const row = (seconds) => { for (let i = 0; i < seconds * 60; i++) { if (i % 6 === 0) { d += 0.4; f.report(d); } f.update(1 / 60); assert.ok(f.position < d + 3, `${f.position} vs ${d}`); } };
  row(10);
  for (let i = 0; i < 300; i++) { d += 0.4; f.report(d); } // 30 s of packets with no frames drawn
  row(6);
  assert.ok(Math.abs(f.position - d) < 1, `${f.position} vs ${d}`);
});
