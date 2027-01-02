import { formatPace, formatTime } from './session.js';

const pad = (n) => String(n).padStart(2, '0');
export const localDay = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const clock = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const whole = (v) => v > 0 ? String(Math.round(v)) : '';

const COLUMNS = [
  ['Date', (r) => localDay(r.date)],
  ['Finished at', (r) => clock(r.date)],
  ['Machine', () => 'RowErg'],
  ['Distance (m)', (r) => String(Math.floor(r.distance + 1e-6))],
  ['Time', (r) => formatTime(r.elapsed, 1)],
  ['Pace per 500 m', (r) => formatPace(r.pace)],
  ['Stroke rate', (r) => whole(r.rate)],
  ['Average heart rate', (r) => whole(r.heartRate)],
  ['Drag factor', (r) => whole(r.dragFactor)],
];

// Saved rows as a spreadsheet-friendly file, in the order given.
export const toCsv = (rows) => [COLUMNS.map(([name]) => name), ...rows.map((row) => COLUMNS.map(([, value]) => value(row)))]
  .map((cells) => cells.join(',')).join('\r\n') + '\r\n';
