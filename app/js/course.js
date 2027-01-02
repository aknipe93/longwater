// The river being rowed. q runs along the course, u is metres to the right of the rowing line,
// and s is the distance the rower covers. Each course says where those are and what is there.
import { longwater } from './longwater.js';
import { schuylkill } from './schuylkill.js';
export * from './maths.js';

export const COURSES = [longwater, schuylkill];
export let course = longwater;
export const setCourse = (index) => { course = COURSES[index] ?? longwater; };

// World position for a point s metres along and u metres to the right, measured square to the boat.
export function place(s, u = 0) {
  const q = course.toQ(s), { x, z } = course.point(q, 0), heading = course.heading(q);
  return { x: x + u * Math.cos(heading), z: z - u * Math.sin(heading), heading, q };
}
