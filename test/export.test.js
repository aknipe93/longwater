import test from 'node:test';
import assert from 'node:assert/strict';
import { toCsv } from '../app/js/export.js';

test('exports rows with what the Logbook form asks for', () => {
  const date = new Date(2027, 0, 2, 7, 5, 9).getTime();
  const lines = toCsv([
    { date, distance: 10000, elapsed: 2526.07, pace: 126.3, rate: 24.4, heartRate: 151.6, dragFactor: 118 },
    { date, distance: 1234.9, elapsed: 3725, pace: 150, rate: 0 }, // saved before heart rate was recorded
  ]).split('\r\n');
  assert.equal(lines[0], 'Date,Finished at,Machine,Distance (m),Time,Pace per 500 m,Stroke rate,Average heart rate,Drag factor');
  assert.equal(lines[1], '2027-01-02,07:05,RowErg,10000,42:06.0,2:06.3,24,152,118');
  assert.equal(lines[2], '2027-01-02,07:05,RowErg,1234,1:02:05.0,2:30.0,,,');
  assert.equal(lines[3], ''); assert.equal(lines.length, 4);
});
