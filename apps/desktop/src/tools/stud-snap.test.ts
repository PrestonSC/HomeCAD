import { describe, expect, it } from 'vitest';
import { snapBoxToStud, snapHeight, type StudExtent } from './stud-snap';

const IN = 25.4;
// studs 1-1/2 in thick at 16 in on centre from the start of a 12 ft wall, 92-5/8 in tall
const studs: StudExtent[] = Array.from({ length: 10 }, (_, k) => ({
  id: `s${k}`,
  x0: k * 16 * IN - 19.05,
  x1: k * 16 * IN + 19.05,
  z0: 38.1,
  z1: 38.1 + 92.625 * IN,
}));
const W = 53; // a 1-gang box

describe('snapping a box to a stud', () => {
  it('sits against the side of the nearest stud', () => {
    // the cursor is 3 in right of the stud at 32 in
    const s = snapBoxToStud(studs, { x: 32 * IN + 3 * IN, z: 16 * IN }, W, 144 * IN);
    expect(s.stud).toBe('s2');
    expect(s.offset).toBeCloseTo(32 * IN + 19.05 + W / 2, 3);
  });
  it('goes on the left side when the cursor is left of the stud', () => {
    const s = snapBoxToStud(studs, { x: 32 * IN - 4 * IN, z: 16 * IN }, W, 144 * IN);
    expect(s.offset).toBeCloseTo(32 * IN - 19.05 - W / 2, 3);
  });
  it('never lands on a stud, and 2-gang boxes (wider) still clear the next stud', () => {
    for (const w of [53, 100]) {
      const s = snapBoxToStud(studs, { x: 40 * IN, z: 16 * IN }, w, 144 * IN);
      const half = w / 2;
      for (const st of studs)
        expect(s.offset + half <= st.x0 + 0.01 || s.offset - half >= st.x1 - 0.01).toBe(true);
    }
  });
  it('lands on a standard height when the cursor is near one, else to the half inch', () => {
    expect(snapHeight(17 * IN)).toBeCloseTo(16 * IN); // between 16 and 18, nearer 16
    expect(snapHeight(47 * IN)).toBeCloseTo(48 * IN);
    expect(snapHeight(30 * IN + 3)).toBeCloseTo(30 * IN);
  });
  it('ignores studs that do not run through the height (cripples over a door)', () => {
    const cripple: StudExtent = {
      id: 'c',
      x0: 100 * IN - 19,
      x1: 100 * IN + 19,
      z0: 80 * IN,
      z1: 92 * IN,
    };
    const s = snapBoxToStud([cripple], { x: 100 * IN + 20, z: 16 * IN }, W, 144 * IN);
    expect(s.stud).toBeNull();
    expect(s.offset).toBeCloseTo(100 * IN + 20, 3);
  });
  it('stays inside the wall', () => {
    const s = snapBoxToStud(studs, { x: 2, z: 16 * IN }, W, 144 * IN);
    expect(s.offset - W / 2).toBeGreaterThanOrEqual(0);
  });
});
