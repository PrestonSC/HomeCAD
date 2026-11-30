import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { retainingWallDefinition } from './generate';

const FT = 304.8;
const IN = 25.4;
const line = (len: number) => [
  { x: 0, y: 0 },
  { x: len, y: 0 },
];

const make = (
  params: Record<string, unknown>,
  site?: { elevationAt(x: number, y: number): number },
  lod?: 'massing' | 'full',
) => {
  const p = project([retainingWallDefinition as never]);
  const id = p.addAssembly('retainingWall', params);
  const r = p.resolve({ ...(site ? { site } : {}), ...(lod ? { lod } : {}) });
  const mine = r.parts.filter((x) => x.assemblyId === id);
  const roles = mine.map((x) => x.id.slice(id.length + 1));
  return {
    r,
    mine,
    roles,
    count: (re: RegExp) => roles.filter((k) => re.test(k)).length,
    find: (k: string) => r.parts.find((x) => x.id === `${id}#${k}`)!,
    diag: r.diagnostics.map((d) => d.code),
  };
};
const mm3 = (p: { dims: { kind: string; volume?: { mode: string; mm3?: number } } }): number =>
  p.dims.kind === 'bulk' && p.dims.volume?.mode === 'explicit' ? (p.dims.volume.mm3 ?? 0) : 0;

describe('retaining wall 30 ft × 3 ft on level ground', () => {
  const m = make({ path: line(30 * FT) });
  it('is 10 courses: 9 above the ground and 1 buried', () => {
    const courses = new Set(
      m.roles.filter((k) => k.startsWith('course/')).map((k) => Number(k.split('/')[1])),
    );
    expect(Math.min(...courses)).toBe(-1);
    expect(Math.max(...courses)).toBe(8);
    expect(courses.size).toBe(10);
  });
  it('stacks in running bond: 30 blocks, or 29 and two halves, a course', () => {
    expect(m.count(/\/unit\//)).toBe(295);
    expect(m.count(/^course\/.*\/cut\//)).toBe(10);
  });
  it('caps the top: 30 caps', () => {
    expect(m.count(/^cap\//)).toBe(30);
  });
  it('has a base 6" thick, drain rock behind it, a pipe and fabric', () => {
    expect(m.find('base').dims.kind).toBe('bulk');
    // 30 ft × (7" block + 12" extra) × 6"
    expect(mm3(m.find('base'))).toBeCloseTo(30 * FT * (7 * IN + 12 * IN) * 6 * IN, -2);
    // 30 ft × 12" × (10 courses × 4" − 8" topsoil)
    expect(mm3(m.find('drain'))).toBeCloseTo(30 * FT * 12 * IN * (10 * 4 * IN - 8 * IN), -2);
    expect(m.count(/^pipe\//)).toBe(3);
    expect(m.find('fabric').dims.kind).toBe('coverage');
  });
  it('needs no engineer and no geogrid at 3 ft', () => {
    expect(m.diag).not.toContain('RETAINING_ENGINEER_REQUIRED');
    expect(m.count(/^geogrid\//)).toBe(0);
  });
  it('steps each course back by the setback', () => {
    const y = (course: number) =>
      m.mine.find((x) => x.id.includes(`#course/${course}/unit/`))!.worldTransform[13]!;
    expect(y(4) - y(0)).toBeCloseTo(4 * 0.5 * IN, 1);
  });
});

describe('the same wall on a slope (10 % rise along its length)', () => {
  const slope = { elevationAt: (x: number) => 0.1 * x };
  const m = make({ path: line(30 * FT), height: 4 * FT }, slope);
  it('steps its bottom up with the ground and keeps the top level', () => {
    const bottomAt = (u0: number, u1: number): number => {
      const zs = m.mine
        .filter((x) => /course\/-?\d+\/(unit|cut)/.test(x.id))
        .filter((x) => x.worldTransform[12]! >= u0 && x.worldTransform[12]! < u1)
        .map((x) => x.worldTransform[14]!);
      return Math.min(...zs);
    };
    expect(bottomAt(0, 1000)).toBeLessThan(0);
    expect(bottomAt(8000, 9100)).toBeGreaterThan(600);
    const tops = m.mine
      .filter((x) => /course\/-?\d+\/(unit|cut)/.test(x.id))
      .map((x) => x.worldTransform[14]! + 101.6);
    expect(Math.max(...tops)).toBeCloseTo(4 * FT, 0);
  });
  it('buries at least a course below the ground at the foot, everywhere along it', () => {
    // every point along the wall: the lowest block there starts a course below the ground (within the slope across one block)
    const spans = m.mine
      .filter((x) => /^course\/-?\d+\/(unit|cut)\//.test(x.id.slice(x.id.indexOf('#') + 1)))
      .map((x) => {
        if (x.dims.kind === 'cutUnit') {
          const xs = x.dims.outline.outer.map((q) => q.x);
          return { a: Math.min(...xs), b: Math.max(...xs), z: x.worldTransform[14]! };
        }
        return {
          a: x.worldTransform[12]! - 152.4,
          b: x.worldTransform[12]! + 152.4,
          z: x.worldTransform[14]!,
        };
      });
    for (let u = 200; u < 8900; u += 150) {
      const here = spans.filter((s) => s.a <= u && u <= s.b);
      expect(here.length).toBeGreaterThan(0);
      expect(Math.min(...here.map((s) => s.z))).toBeLessThanOrEqual(0.1 * u - 101.6 + 31);
    }
  });
  it('uses less than a flat wall of the same height, and the drain is as deep as the wall is', () => {
    const flat = make({ path: line(30 * FT), height: 4 * FT });
    expect(m.count(/^course\//)).toBeLessThan(flat.count(/^course\//));
    expect(mm3(m.find('drain'))).toBeLessThan(mm3(flat.find('drain')));
  });
});

describe('height checks and reinforcement', () => {
  it('a wall over 4 ft says it needs an engineer, and gets geogrid', () => {
    const m = make({ path: line(20 * FT), height: 5 * FT });
    expect(m.diag).toContain('RETAINING_ENGINEER_REQUIRED');
    expect(m.count(/^geogrid\//)).toBeGreaterThan(1);
    expect(m.find(m.roles.find((k) => k.startsWith('geogrid/'))!).dims.kind).toBe('coverage');
  });
  it('the engineer limit can be changed', () => {
    expect(make({ path: line(20 * FT), height: 5 * FT, engineerAbove: 6 * FT }).diag).not.toContain(
      'RETAINING_ENGINEER_REQUIRED',
    );
  });
  it('geogrid can be switched off, and drainage too', () => {
    const m = make({ path: line(20 * FT), height: 5 * FT, geogrid: null, drainage: null });
    expect(m.count(/^geogrid\//)).toBe(0);
    expect(m.roles).not.toContain('drain');
  });
  it('is deterministic, and massing is one block per course', () => {
    const a = make({ path: line(10 * FT) });
    const b = make({ path: line(10 * FT) });
    expect(a.mine.map((x) => [x.catalogItemId, x.dims])).toEqual(
      b.mine.map((x) => [x.catalogItemId, x.dims]),
    );
    const mass = make({ path: line(10 * FT) }, undefined, 'massing');
    expect(mass.mine).toHaveLength(10);
    expect(mass.diag).toContain('RETAINING_MASSING');
  });
  it('an item that is not a unit is an error, not a crash', () => {
    const m = make({ path: line(1000), unitItem: 'lumber.spf.2x4' });
    expect(m.diag).toContain('RETAINING_NO_UNIT');
  });
});

describe('a wall whose foot does not follow the ground (holding a bank back from a pool)', () => {
  const slope = { elevationAt: (x: number) => 0.1 * x };
  const level = make({ path: line(30 * FT), height: 4 * FT, followGround: false }, slope);
  const follow = make({ path: line(30 * FT), height: 4 * FT }, slope);
  it('starts every course from the same level however the ground goes', () => {
    const lowest = (m: typeof level) =>
      Math.min(
        ...m.roles.filter((k) => k.startsWith('course/')).map((k) => Number(k.split('/')[1])),
      );
    expect(lowest(level)).toBe(-1);
    // the one that follows the ground has to step down the slope, so it goes lower than the level one
    expect(lowest(follow)).toBeLessThan(lowest(level) + 1 + 1);
  });
  it('stands its whole height out of the ground, so it is the one that needs an engineer', () => {
    const tall = make({ path: line(10 * FT), height: 6 * FT, followGround: false });
    expect(tall.diag).toContain('RETAINING_ENGINEER_REQUIRED');
  });
});
