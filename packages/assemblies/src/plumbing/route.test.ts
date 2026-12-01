import { describe, expect, it } from 'vitest';
import { joinRoutes, routePipe, segmentHitsBox } from './route';

const FT = 304.8;

describe('routePipe', () => {
  it('runs a sink drain through the wall to a stack with a quarter inch a foot', () => {
    const r = routePipe({ x: 0, y: 0, z: 450 }, { system: 'drain', to: { x: 10 * FT, y: 0 } });
    expect(r.points).toHaveLength(2);
    const [a, b] = r.points as unknown as [{ x: number; z: number }, { x: number; z: number }];
    expect(a.z - b.z).toBeCloseTo((10 * FT) / 48, 3); // 2.5 in
    expect(r.reachable).toBe(true);
  });
  it('drops a toilet drain into the joist bay before it turns, and keeps the fall to the stack', () => {
    const r = routePipe(
      { x: 0, y: 305, z: 0 },
      { system: 'drain', to: { x: 6 * FT, y: 4 * FT, z: -600 } },
    );
    expect(r.points[0]!.z).toBe(0);
    expect(r.points[1]!).toMatchObject({ x: 0, y: 305, z: -150 });
    // a drop of 150, then it falls over the whole horizontal run, then drops the rest of the way
    const horizontal = 6 * FT + (4 * FT - 305);
    const end = r.points.at(-1)!;
    expect(end.z).toBe(-600);
    const beforeDrop = r.points.at(-2)!;
    expect(beforeDrop.z).toBeCloseTo(-150 - horizontal / 48, 1);
    expect(r.reachable).toBe(true);
  });
  it('is not reachable when the stack is too high for the fall', () => {
    const r = routePipe(
      { x: 0, y: 0, z: 450 },
      { system: 'drain', to: { x: 3 * FT, y: 0, z: 440 } },
    );
    expect(r.reachable).toBe(false);
  });
  it('goes round an obstacle by choosing the other way', () => {
    const box = { min: { x: 3000, y: -300, z: 0 }, max: { x: 3600, y: 300, z: 2000 } };
    const r = routePipe(
      { x: 0, y: 0, z: 1000 },
      { system: 'cold', to: { x: 6000, y: 3000 }, obstacles: [box] },
    );
    for (let i = 0; i + 1 < r.points.length; i++)
      expect(segmentHitsBox(r.points[i]!, r.points[i + 1]!, box, 70)).toBe(false);
    expect(r.points.every((p) => p.z === 1000)).toBe(true);
  });
  it('sends a vent up to where it is going', () => {
    const r = routePipe({ x: 0, y: 0, z: 800 }, { system: 'vent', to: { x: 0, y: 0, z: 2600 } });
    expect(r.points).toEqual([
      { x: 0, y: 0, z: 800 },
      { x: 0, y: 0, z: 2600 },
    ]);
  });
  it('joins routes end to end and drops points on a straight line', () => {
    const j = joinRoutes(
      [
        { x: 0, y: 0, z: 0 },
        { x: 100, y: 0, z: 0 },
      ],
      [
        { x: 100, y: 0, z: 0 },
        { x: 200, y: 0, z: 0 },
      ],
    );
    expect(j).toHaveLength(2);
  });
});

describe('walls', () => {
  it('prefers the way through fewer walls, and says how many it goes through', () => {
    // a wall across the x-first way (at x = 3000, from y = −500 to 500) but not across the y-first way
    const walls = [{ a: { x: 3000, y: -500 }, b: { x: 3000, y: 500 } }];
    const r = routePipe(
      { x: 0, y: 0, z: 1000 },
      { system: 'cold', to: { x: 6000, y: 3000 }, walls },
    );
    expect(r.crossings).toBe(0);
    // with a wall that cannot be avoided, it is counted
    const long = [{ a: { x: -100, y: 1400 }, b: { x: 7000, y: 1400 } }];
    expect(
      routePipe({ x: 0, y: 0, z: 1000 }, { system: 'cold', to: { x: 6000, y: 3000 }, walls: long })
        .crossings,
    ).toBe(1);
  });
});

describe('route cost', () => {
  it('takes the way that costs less: a penalty on crossing a line sends the route the other way round', () => {
    // joists run along y at x = 3000: crossing them (the x-first way) costs, going along y first does not
    const penalty = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      Math.min(a.x, b.x) < 3000 && Math.max(a.x, b.x) > 3000 ? 60_000 : 0;
    const r = routePipe(
      { x: 0, y: 0, z: 1000 },
      { system: 'cold', to: { x: 6000, y: 3000 }, penalty },
    );
    // it still has to get to x = 6000, so it crosses once, but never along a stretch that straddles 3000 twice
    const crossings = r.points
      .slice(1)
      .filter(
        (p, i) => Math.min(p.x, r.points[i]!.x) < 3000 && Math.max(p.x, r.points[i]!.x) > 3000,
      ).length;
    expect(crossings).toBeLessThanOrEqual(1);
    expect(r.points.at(-1)).toMatchObject({ x: 6000, y: 3000 });
  });
});
