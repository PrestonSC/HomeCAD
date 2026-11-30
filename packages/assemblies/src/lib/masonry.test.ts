import { describe, expect, it } from 'vitest';
import { courseCount, coursePieces, cutGap, type CourseSpec } from './masonry';

// 8x8x16 CMU: 15-5/8" long, 3/8" joint, so a 16" module
const CMU = { length: 396.875, thickness: 193.675, joint: 9.525 };
const spec = (over: Partial<CourseSpec>): CourseSpec => ({
  bond: 'running',
  course: 0,
  from: 0,
  to: 6096,
  ...CMU,
  ...over,
});
const fulls = (p: ReturnType<typeof coursePieces>) => p.filter((x) => x.full).length;

describe('running bond, 20 ft', () => {
  it('even courses are 15 whole units', () => {
    const p = coursePieces(spec({ course: 0 }));
    expect(p).toHaveLength(15);
    expect(fulls(p)).toBe(15);
  });
  it('odd courses are 14 whole units and 2 halves', () => {
    const p = coursePieces(spec({ course: 1 }));
    expect(p).toHaveLength(16);
    expect(fulls(p)).toBe(14);
    const halves = p.filter((x) => !x.full);
    expect(halves.map((h) => Math.round(h.b - h.a))).toEqual([194, 194]);
    expect(halves[0]!.a).toBe(0);
    expect(halves[1]!.b).toBeCloseTo(6096 - 9.5, 0);
  });
  it('heads are staggered half a unit from course to course', () => {
    const a = coursePieces(spec({ course: 0 })).map((x) => Math.round(x.b));
    const b = coursePieces(spec({ course: 1 })).map((x) => Math.round(x.b));
    expect(a.filter((x) => x < 6000 && b.includes(x))).toEqual([]);
  });
});

describe('stack bond', () => {
  it('every course is the same', () => {
    const a = coursePieces(spec({ bond: 'stack', course: 0 }));
    const b = coursePieces(spec({ bond: 'stack', course: 1 }));
    expect(a.map((x) => [x.a, x.b])).toEqual(b.map((x) => [x.a, x.b]));
  });
});

describe('bonds with headers', () => {
  const brick = { length: 193.675, thickness: 92.075, joint: 9.525 };
  it('english alternates stretcher courses (two rows) with header courses', () => {
    const s = coursePieces({ ...spec({ bond: 'english', course: 0, to: 2000 }), ...brick });
    const h = coursePieces({ ...spec({ bond: 'english', course: 1, to: 2000 }), ...brick });
    expect(s.every((p) => p.orient === 'stretcher')).toBe(true);
    expect(s.filter((p) => p.row === 1)).toHaveLength(s.filter((p) => p.row === 0).length);
    expect(h.every((p) => p.orient === 'header' && p.row === 0)).toBe(true);
  });
  it('flemish has both in every course, and a header over a stretcher’s middle', () => {
    const c0 = coursePieces({ ...spec({ bond: 'flemish', course: 0, to: 3000 }), ...brick });
    const c1 = coursePieces({ ...spec({ bond: 'flemish', course: 1, to: 3000 }), ...brick });
    expect(new Set(c0.map((p) => p.orient))).toEqual(new Set(['stretcher', 'header']));
    const mid = (p: { a: number; b: number }) => (p.a + p.b) / 2;
    const h1 = c1.find((p) => p.orient === 'header' && p.full)!;
    const over = c0.find(
      (p) => p.orient === 'stretcher' && p.full && p.a < mid(h1) && p.b > mid(h1),
    )!;
    expect(mid(h1)).toBeCloseTo(mid(over), 3);
  });
});

describe('cutGap and courseCount', () => {
  it('a gap cuts the units it touches and removes those inside it', () => {
    const p = coursePieces(spec({ course: 0 }));
    const cut = cutGap(p, 1000, 1900);
    expect(cut.every((x) => x.b <= 1000 + 1e-9 || x.a >= 1900 - 1e-9)).toBe(true);
    expect(cut.filter((x) => !x.full).length).toBe(2);
  });
  it('courses: 4 ft of 8" CMU is 6; 3 ft of modular brick is 13', () => {
    expect(courseCount(1219.2, 193.675, 9.525)).toMatchObject({ courses: 6 });
    expect(courseCount(914.4, 57.15, 9.525).courses).toBe(13);
  });
});
