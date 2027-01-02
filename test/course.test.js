import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, place, setCourse } from '../app/js/course.js';
import { BOATHOUSES } from '../app/js/schuylkill.js';

for (const [index, course] of COURSES.entries()) {
  test(`${course.name}: a metre rowed is a metre travelled, without jumps`, () => {
    setCourse(index);
    for (const { s } of course.starts) for (let d = 0, p = place(s); d < 11000; d += 10) {
      const n = place(s + d + 10), gap = Math.hypot(n.x - p.x, n.z - p.z);
      assert.ok(Math.abs(gap - 10) < 0.25, `${gap} m at ${s + d}`);
      assert.ok(Math.abs(Math.atan2(Math.sin(n.heading - p.heading), Math.cos(n.heading - p.heading))) < 0.09, `turn at ${s + d}`);
      p = n;
    }
  });
  test(`${course.name}: lanes stay on the water and land stays dry`, () => {
    for (const { s } of course.starts) for (let d = 0; d < 11000; d += 25) {
      const q = course.toQ(s + d), r = course.scenery(q);
      for (const u of [-9.5, 0, 10.5]) assert.ok(course.height(q, u, r) < -0.1, `land at ${q}, ${u}`);
      for (const side of [-1, 1]) assert.ok(course.height(q, side * (course.bank(q, side) + 12), r) > 0.3);
    }
  });
}

test('Boathouse Row: numbers 15 down to 1, on the left going downstream, right coming back', () => {
  const course = COURSES[1], length = course.length, houses = (a, b) => course.features(a, b).filter((f) => f.kind === 'boathouse').sort((a, b) => a.q - b.q);
  const out = houses(0, length), back = houses(length, 2 * length);
  assert.deepEqual(out.map((h) => h.number), BOATHOUSES.map(([n]) => n)); assert.equal(out[0].number, '15'); assert.equal(out.at(-1).number, '1');
  assert.deepEqual(back.map((h) => h.number), BOATHOUSES.map(([n]) => n).reverse());
  assert.ok(out.every((h) => h.u < 0) && back.every((h) => h.u > 0));
  for (const h of [...out, ...back]) assert.ok(Math.abs(h.u) - h.depth / 2 > course.bank(h.q, Math.sign(h.u)) - 6, `${h.number} is in the river`);
});
