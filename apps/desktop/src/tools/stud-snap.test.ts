import type { ResolvedPart } from '@homecad/geometry';
import { describe, expect, it } from 'vitest';
import {
  recessedGrid,
  slopedPlacement,
  slopeOf,
  snapBoxToStud,
  snapHeight,
  wallBayAt,
  joistBayAt,
  type JoistBox,
  type StudExtent,
} from './stud-snap';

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

import {
  joistExtentsOf,
  snapBoxBesideJoist,
  snapRecessedOffJoists,
  type JoistExtent,
} from './stud-snap';

// joists 1-1/2 in wide at 16 in centres running along x, over a 14 ft room
const joists: JoistExtent[] = Array.from({ length: 10 }, (_, k) => ({
  id: `j${k}`,
  run: 'x' as const,
  across0: k * 16 * IN - 19.05 + 200,
  across1: k * 16 * IN + 19.05 + 200,
  along0: 0,
  along1: 14 * 304.8,
}));

describe('a ceiling box beside a joist', () => {
  it('goes against the side of the nearest joist, with the joist on the right side of the bracket', () => {
    // cursor 3 in above the joist at 32 in (+ 200)
    const s = snapBoxBesideJoist(joists, { x: 2000, y: 200 + 32 * IN + 3 * IN }, 100);
    expect(s.joistId).toBe('j2');
    expect(s.joist).toBe('-y'); // the joist is below the box (toward -y)
    expect(s.y).toBeCloseTo(200 + 32 * IN + 19.05 + 50, 3);
    expect(s.x).toBe(2000);
    const below = snapBoxBesideJoist(joists, { x: 2000, y: 200 + 32 * IN - 4 * IN }, 100);
    expect(below.joist).toBe('+y');
  });
  it('never sits on a joist, even a wide box between two close ones', () => {
    const s = snapBoxBesideJoist(joists, { x: 1500, y: 200 + 40 * IN }, 140);
    for (const j of joists)
      expect(s.y + 70 <= j.across0 + 0.01 || s.y - 70 >= j.across1 - 0.01).toBe(true);
  });
  it('stays where it is with no joists to go beside', () => {
    expect(snapBoxBesideJoist([], { x: 5, y: 6 }, 100)).toMatchObject({
      x: 5,
      y: 6,
      joist: 'none',
    });
  });
});

describe('a recessed light and the joists', () => {
  it('stays where it is in a bay', () => {
    const bay = 200 + 8 * IN; // halfway between joists
    expect(snapRecessedOffJoists(joists, { x: 1000, y: bay }, 159)).toMatchObject({
      x: 1000,
      y: bay,
    });
  });
  it('is moved into the bay when it would land on a joist', () => {
    const s = snapRecessedOffJoists(joists, { x: 1000, y: 200 + 16 * IN }, 159);
    for (const j of joists)
      expect(s.y + 79.5 <= j.across0 + 0.01 || s.y - 79.5 >= j.across1 - 0.01).toBe(true);
  });
});

describe('finding joists over a ceiling', () => {
  it('reads horizontal members whose underside is at the ceiling plane, in the ceiling frame', () => {
    const part = (id: string, min: number[], max: number[]): ResolvedPart =>
      ({
        id,
        localBounds: {
          min: { x: min[0], y: min[1], z: min[2] },
          max: { x: max[0], y: max[1], z: max[2] },
        },
        worldTransform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      }) as unknown as ResolvedPart;
    const found = joistExtentsOf(
      [
        part('f#joists/1', [0, 100, 20], [4000, 138, 255]),
        part('f#joists/2', [0, 500, 20], [38, 4000, 255]),
        part('f#rim/0/0', [0, 0, 20], [4000, 38, 255]), // not a joist
        part('f#joists/3', [0, 900, 3000], [4000, 938, 3200]), // far above
        part('f#joists/4', [0, 0, 20], [300, 300, 255]), // short and square: not a joist
      ],
      { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
    );
    expect(found.map((j) => j.id)).toEqual(['f#joists/1', 'f#joists/2']);
    expect(found[0]).toMatchObject({ run: 'x', across0: 100, across1: 138 });
    expect(found[1]).toMatchObject({ run: 'y', across0: 0, across1: 38 });
  });
});

describe('a grid of recessed lights', () => {
  const room = (w: number, d: number) => [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: d },
    { x: 0, y: d },
  ];
  it('is centred, with even margins', () => {
    const g = recessedGrid(room(4000, 3000), 1200, 600);
    const xs = [...new Set(g.map((p) => p.x))].sort((a, b) => a - b);
    expect(xs.length).toBe(3);
    expect(xs[0]! - 0).toBeCloseTo(4000 - xs[2]!, 3);
    expect(xs[1]! - xs[0]!).toBeCloseTo(1200, 3);
  });
  it('keeps every light off the walls by the margin, and inside an L shaped room', () => {
    const L = [
      { x: 0, y: 0 },
      { x: 6000, y: 0 },
      { x: 6000, y: 2000 },
      { x: 2500, y: 2000 },
      { x: 2500, y: 5000 },
      { x: 0, y: 5000 },
    ];
    const g = recessedGrid(L, 1200, 600);
    expect(g.length).toBeGreaterThan(4);
    for (const p of g)
      expect(p.x >= 600 && p.y >= 600 && !(p.x > 2500 - 600 && p.y > 2000 - 600)).toBe(true);
  });
  it('a tiny ceiling gets one light in the middle', () => {
    expect(recessedGrid(room(900, 900), 1200, 600)).toEqual([{ x: 450, y: 450 }]);
  });
});

describe('a sloped ceiling', () => {
  it('rises toward the direction given, and reads back the same', () => {
    const t = slopedPlacement({ x: 1, y: 2, z: 3000 }, 6, 90);
    const s = slopeOf(t.rotation)!;
    expect(s.rise).toBeCloseTo(6, 3);
    expect(s.direction).toBeCloseTo(90, 3);
    expect(slopeOf(slopedPlacement({ x: 0, y: 0, z: 0 }, 0, 0).rotation)).toBeNull();
  });
});

describe('finding the bay under the cursor', () => {
  it('is the clear space between the two studs either side', () => {
    const b = wallBayAt(studs, { x: 24 * IN, z: 40 * IN })!;
    expect(b.a0).toBeCloseTo(16 * IN + 19.05, 3);
    expect(b.a1).toBeCloseTo(32 * IN - 19.05, 3);
    expect(b.between).toEqual(['s1', 's2']);
    expect(b.b0).toBeCloseTo(38.1, 3);
  });
  it('takes the nearer bay when the cursor is on a stud', () => {
    expect(wallBayAt(studs, { x: 32 * IN + 10, z: 40 * IN })!.between).toEqual(['s2', 's3']);
    expect(wallBayAt(studs, { x: 32 * IN - 10, z: 40 * IN })!.between).toEqual(['s1', 's2']);
  });
  it('finds nothing past the last stud or across a wide gap', () => {
    expect(wallBayAt(studs, { x: 400 * IN, z: 40 * IN })).toBeNull();
    expect(wallBayAt([studs[0]!, studs[5]!], { x: 40 * IN, z: 40 * IN })).toBeNull();
  });
});

describe('finding the joist bay under the cursor', () => {
  const joists: JoistBox[] = Array.from({ length: 6 }, (_, k) => ({
    id: `j${k}`,
    run: 'x' as const,
    across0: k * 16 * IN - 19.05,
    across1: k * 16 * IN + 19.05,
    along0: 0,
    along1: 144 * IN,
    z0: 0,
    z1: 184.15,
  }));
  it('is the clear space between two joists', () => {
    const b = joistBayAt(joists, { x: 50 * IN, y: 24 * IN })!;
    expect(b.run).toBe('x');
    expect(b.between).toEqual(['j1', 'j2']);
    expect(b.across1 - b.across0).toBeCloseTo(16 * IN - 38.1, 3);
    expect(b.z1 - b.z0).toBeCloseTo(184.15, 3);
  });
  it('finds nothing off the end of the joists', () => {
    expect(joistBayAt(joists, { x: 50 * IN, y: 200 * IN })).toBeNull();
  });
});
