import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { fenceDefinition } from './generate';

const FT = 304.8;
const make = (
  params: Record<string, unknown> = {},
  site?: { elevationAt(x: number, y: number): number },
) => {
  const p = project([fenceDefinition as never]);
  const id = p.addAssembly('fence', {
    path: [
      { x: 0, y: 0 },
      { x: 50 * FT, y: 0 },
    ],
    style: 'privacy',
    ...params,
  });
  const r = p.resolve(site ? { site } : {});
  const roles = r.parts.map((x) => x.id.slice(id.length + 1));
  return {
    p,
    id,
    r,
    roles,
    count: (pre: string) => roles.filter((k) => k.startsWith(pre)).length,
    find: (k: string) => r.parts.find((x) => x.id === `${id}#${k}`)!,
  };
};

describe('fence', () => {
  it("golden: a 50' privacy fence in bays of at most 8': 7 bays, 8 posts, 3 rails a bay, boards touching", () => {
    const f = make();
    expect(f.r.diagnostics).toEqual([]);
    expect(f.count('posts/')).toBe(8);
    expect(f.count('concrete/')).toBe(8);
    expect(f.count('caps/')).toBe(8);
    expect(f.count('rails/')).toBe(21);
    // each bay: (15240 / 7 - 88.9) / 139.7 boards
    expect(f.count('boards/')).toBe(7 * Math.floor((15240 / 7 - 88.9) / 139.7 + 1e-9));
    expect(f.find('posts/0').bbox.max.z).toBeCloseTo(72 * 25.4, 1);
    expect(f.find('posts/0').bbox.min.z).toBeCloseTo(-24 * 25.4, 1);
  });

  it('a picket fence leaves gaps between boards', () => {
    const privacy = make();
    const picket = make({ style: 'picket' });
    expect(picket.count('boards/')).toBeLessThan(privacy.count('boards/'));
  });

  it('shadowbox has boards on both faces', () => {
    const f = make({ style: 'shadowbox' });
    expect(f.roles.some((k) => k.endsWith('/front'))).toBe(true);
    expect(f.roles.some((k) => k.endsWith('/back'))).toBe(true);
  });

  it('panels: one prefab panel a bay, no rails or boards', () => {
    const f = make({ style: 'panel' });
    expect(f.count('panels/')).toBe(7);
    expect(f.count('boards/')).toBe(0);
  });

  it('a gate takes the place of the boards in its bay', () => {
    const f = make({
      path: [
        { x: 0, y: 0 },
        { x: 16 * FT, y: 0 },
      ],
      gates: [{ at: 0, width: 8 * FT }],
    });
    expect(f.roles).toContain('gates/0/leaf');
    expect(f.roles).toContain('gates/0/hinges');
    expect(f.roles.filter((k) => k.startsWith('boards/0/'))).toEqual([]);
    expect(f.roles.some((k) => k.startsWith('boards/1/'))).toBe(true);
  });

  it('follows a corner', () => {
    const f = make({
      path: [
        { x: 0, y: 0 },
        { x: 4000, y: 0 },
        { x: 4000, y: 3000 },
      ],
    });
    expect(f.count('posts/')).toBe(5); // 2 bays on the first leg, 2 on the second
  });

  it('on a slope, stepped keeps each bay level and racked follows the ground', () => {
    const slope = { elevationAt: (x: number) => x / 10 };
    const stepped = make({ followTerrain: 'stepped' }, slope);
    const racked = make({ followTerrain: 'racked' }, slope);
    const railTilt = (f: typeof stepped) => {
      const r = f.find('rails/3/0');
      return r.bbox.max.z - r.bbox.min.z;
    };
    expect(railTilt(racked)).toBeGreaterThan(railTilt(stepped) + 50);
  });

  it('warns when the boards are too short for the height', () => {
    const f = make({ height: 96 * 25.4 });
    expect(f.r.diagnostics.some((d) => d.code === 'FENCE_BOARD_TOO_SHORT')).toBe(true);
  });
});
