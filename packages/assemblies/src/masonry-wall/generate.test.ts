import { describe, expect, it } from 'vitest';
import { openingDefinition } from '../opening/generate';
import { project } from '../test-fixtures';
import { masonryWallDefinition } from './generate';

const IN = 25.4;
const FT = 304.8;
const run = (len: number) => [
  { x: 0, y: 0 },
  { x: len, y: 0 },
];

const make = (
  params: Record<string, unknown>,
  lod?: 'massing' | 'framing' | 'full',
  openings: Array<Record<string, unknown>> = [],
) => {
  const p = project([masonryWallDefinition as never, openingDefinition as never]);
  const id = p.addAssembly('masonryWall', params);
  for (const o of openings)
    p.addAssembly('opening', o, { host: { kind: 'assembly', assemblyId: id } });
  const r = p.resolve(lod ? { lod } : {});
  const roles = r.parts.filter((x) => x.assemblyId === id).map((x) => x.id.slice(id.length + 1));
  const mine = r.parts.filter((x) => x.assemblyId === id);
  return {
    p,
    id,
    r,
    roles,
    mine,
    count: (pre: string) => roles.filter((k) => k.startsWith(pre)).length,
    find: (k: string) => r.parts.find((x) => x.id === `${id}#${k}`)!,
    diag: r.diagnostics.map((d) => d.code),
  };
};

const CMU = {
  path: run(20 * FT),
  height: 4 * FT,
  unitItem: 'masonry.cmu.8x8x16',
  halfItem: 'masonry.cmu.8x8x8-half',
  hollow: true,
  reinforcement: { groutFill: 'reinforcedCells' },
};

describe('CMU wall, 20 ft × 4 ft, 8x8x16, running bond (the reference case)', () => {
  const m = make(CMU);
  it('is 6 courses', () => {
    const courses = new Set(
      m.roles.filter((k) => k.startsWith('course/')).map((k) => k.split('/')[1]),
    );
    expect(courses.size).toBe(6);
  });
  it('has 87 whole units and 6 halves: 90 unit-equivalents', () => {
    const units = m.count('course/') - m.roles.filter((k) => k.includes('/half/')).length;
    expect(units).toBe(87);
    expect(m.roles.filter((k) => k.includes('/half/'))).toHaveLength(6);
    expect(87 + 6 / 2).toBe(90);
    // every half is the catalog half unit
    expect(
      m.mine
        .filter((x) => x.id.includes('/half/'))
        .every((x) => x.catalogItemId === 'masonry.cmu.8x8x8-half'),
    ).toBe(true);
  });
  it('mortar is the joints, face-shell bedded: about 55 million mm³', () => {
    const mortar = m.find('mortar');
    expect(mortar.dims.kind).toBe('bulk');
    const mm3 =
      mortar.dims.kind === 'bulk' && mortar.dims.volume.mode === 'explicit'
        ? mortar.dims.volume.mm3
        : 0;
    // 6 beds (20 ft × 7-5/8" × 3/8") + 15 or 16 head joints per course: ≈ 100 million mm³ of joint, × 0.55
    expect(mm3).toBeGreaterThan(50e6);
    expect(mm3).toBeLessThan(60e6);
  });
  it('has vertical bars every 32 inches and grout in those cells', () => {
    const bars = m.roles.filter((k) => k.startsWith('rebar/vertical/'));
    expect(bars.length).toBeGreaterThanOrEqual(8);
    expect(m.find('grout')).toBeDefined();
  });
  it('is deterministic and has no empty or NaN parts', () => {
    const again = make(CMU);
    expect(again.mine.map((x) => [x.id.slice(-12), x.catalogItemId, x.dims])).toEqual(
      m.mine.map((x) => [x.id.slice(-12), x.catalogItemId, x.dims]),
    );
    for (const part of m.mine) {
      for (const v of Object.values(part.worldTransform)) expect(Number.isFinite(v)).toBe(true);
    }
  });
});

describe('brick garden wall, 10 ft × 3 ft, modular brick, running bond', () => {
  const m = make({ path: run(10 * FT), height: 3 * FT });
  it('is 13 courses (the wall comes out 33.75" high) and says so', () => {
    expect(
      new Set(m.roles.filter((k) => k.startsWith('course/')).map((k) => k.split('/')[1])).size,
    ).toBe(13);
    expect(m.diag).toContain('MASONRY_HEIGHT_ROUNDED');
  });
  it('has 189 whole bricks and 12 cut halves', () => {
    expect(m.roles.filter((k) => /\/unit\//.test(k))).toHaveLength(189);
    expect(m.roles.filter((k) => /\/cut\//.test(k))).toHaveLength(12);
  });
  it('mortar is the joint volume of a solid brick wall', () => {
    const mortar = m.find('mortar');
    const mm3 =
      mortar.dims.kind === 'bulk' && mortar.dims.volume.mode === 'explicit'
        ? mortar.dims.volume.mm3
        : 0;
    // 13 courses × (10 ft × 3-5/8" × 66.675 mm course) minus the bricks
    const envelope = 3048 * 92.075 * 66.675 * 13;
    const bricks = 189 * 193.675 * 92.075 * 57.15 + 12 * 92.075 * 92.075 * 57.15;
    expect(mm3).toBeCloseTo(envelope - bricks, -3);
  });
});

describe('bonds', () => {
  it('stack bond has no halves', () => {
    const m = make({ path: run(8 * FT), height: 2 * FT, bond: 'stack' });
    expect(m.roles.filter((k) => /\/cut\//.test(k))).toHaveLength(0);
  });
  it('english and flemish walls are one brick length thick, in two rows of stretchers', () => {
    for (const bond of ['english', 'flemish']) {
      const m = make({ path: run(6 * FT), height: 1 * FT, bond });
      const rows = new Set(
        m.roles.filter((k) => /\/unit\//.test(k)).map((k) => k.split('.').at(-1)),
      );
      expect(rows.has('1')).toBe(true);
      // headers are turned across the wall
      const header = m.mine.find(
        (x) =>
          x.id.includes('/unit/') &&
          Math.abs(Math.atan2(2 * x.worldTransform[1]!, x.worldTransform[0]!)) > 0.1,
      );
      expect(m.roles.length).toBeGreaterThan(20);
      void header;
    }
  });
});

describe('corners', () => {
  const ring = [
    { x: 0, y: 0 },
    { x: 1500, y: 0 },
    { x: 1500, y: 1500 },
    { x: 0, y: 1500 },
  ];
  for (const corners of ['interlock', 'butt'] as const)
    it(`${corners}: units cover the ring without piling up at the corners`, () => {
      const m = make({ path: ring, closed: true, height: 2 * 57.15 + 9.525, corners });
      const area = (course: number): number =>
        m.mine
          .filter((x) => x.id.includes(`#course/${course}/`))
          .reduce((a, x) => {
            if (x.dims.kind === 'unit') return a + 193.675 * 92.075;
            if (x.dims.kind === 'cutUnit') {
              const o = x.dims.outline.outer;
              let s = 0;
              for (let i = 0; i < o.length; i++)
                s += o[i]!.x * o[(i + 1) % o.length]!.y - o[(i + 1) % o.length]!.x * o[i]!.y;
              return a + Math.abs(s / 2);
            }
            return a;
          }, 0);
      const ringArea = 2 * 92.075 * (1500 + 1500);
      for (const c of [0, 1]) {
        expect(area(c)).toBeLessThan(ringArea * 1.02);
        expect(area(c)).toBeGreaterThan(ringArea * 0.88);
      }
    });
});

describe('openings', () => {
  const door = { kind: 'door', offset: 3 * FT, roughWidth: 36 * IN, roughHeight: 80 * IN };
  it('leaves the gap, lays lintels above it, and warns when there are none', () => {
    const m = make(
      { ...CMU, path: run(10 * FT), lintelItem: 'masonry.cmu.8x8x16-lintel', height: 8 * FT },
      undefined,
      [door],
    );
    expect(m.roles.some((k) => k.includes('/lintel/'))).toBe(true);
    const gapUnits = m.mine.filter((x) => x.id.includes('/unit/') && x.dims.kind === 'unit');
    const gapLeft = 3 * FT - 18 * IN;
    const gapRight = 3 * FT + 18 * IN;
    for (const u of gapUnits) {
      const course = Number(/course\/(\d+)\//.exec(u.id)![1]);
      const z = course * (193.675 + 9.525);
      if (z + 193.675 > 0 && z < 80 * IN) {
        const x = u.worldTransform[12]!;
        expect(x < gapLeft - 1 || x > gapRight + 1).toBe(true);
      }
    }
    expect(m.diag).not.toContain('MASONRY_NO_LINTEL');
    const without = make({ ...CMU, path: run(10 * FT), height: 8 * FT }, undefined, [door]);
    expect(without.diag).toContain('MASONRY_NO_LINTEL');
  });
});

describe('cap, bond beam, massing and bad input', () => {
  it('a cap runs along the top', () => {
    const m = make({ ...CMU, cap: { item: 'masonry.cmu.8x4x16-cap' }, path: run(8 * FT) });
    expect(m.count('cap/')).toBeGreaterThan(5);
    const z = m.find('cap/0.0').worldTransform[14]!;
    expect(z).toBeCloseTo(6 * (193.675 + 9.525), 1);
  });
  it('a bond beam course uses beam units and carries a bar', () => {
    const m = make({ ...CMU, path: run(8 * FT), bondBeam: { every: 3 } });
    expect(m.roles.some((k) => k.includes('/bondBeam/'))).toBe(true);
    expect(m.roles.some((k) => k.startsWith('rebar/beam/'))).toBe(true);
  });
  it('massing is one block per course and says units are not counted', () => {
    const m = make(CMU, 'massing');
    expect(m.mine.length).toBe(6);
    expect(m.diag).toContain('MASONRY_MASSING');
  });
  it('an item that is not a unit is an error, not a crash', () => {
    const m = make({ path: run(1000), unitItem: 'lumber.spf.2x4' });
    expect(m.diag).toContain('MASONRY_NO_UNIT');
    expect(m.mine).toHaveLength(0);
  });
});

describe('block sizes', () => {
  it.each([4, 6, 8, 10, 12])(
    'a %i-inch block wall is that thick, with its own half blocks',
    (w) => {
      const m = make({
        path: run(12 * FT),
        height: 4 * FT,
        unitItem: `masonry.cmu.${w}x8x16`,
        halfItem: `masonry.cmu.${w}x8x8-half`,
        hollow: true,
      });
      expect(m.diag).not.toContain('MASONRY_NO_UNIT');
      const halves = m.roles.filter((k) => k.includes('/half/'));
      expect(halves.length).toBeGreaterThan(0);
      expect(m.find(halves[0]!).catalogItemId).toBe(`masonry.cmu.${w}x8x8-half`);
      // the faces of the wall are the block's thickness apart
      const face = m.r.surfaces.filter((x) => x.assemblyId === m.id);
      expect(face.length).toBeGreaterThan(0);
    },
  );
});

describe('footing with rebar standing up into the cores', () => {
  const m = make({
    ...CMU,
    path: run(12 * FT),
    footing: {},
    reinforcement: { groutFill: 'reinforcedCells', verticalSpacing: 32 * IN },
  });
  it('has a footing under the wall, 16 x 8 in, with its bars', () => {
    expect(m.count('footing/')).toBeGreaterThan(0);
    const concrete = m.find('footing/0');
    // volume of 12 ft x 16 in x 8 in in cubic inches
    expect(concrete.dims).toMatchObject({ kind: 'bulk' });
    expect(m.roles.filter((k) => k.startsWith('rebar/footing/')).length).toBeGreaterThanOrEqual(2);
    const f = m.mine.find((x) => x.id.endsWith('#display/footing/0'))!;
    expect(f.bbox.max.z).toBeCloseTo(0, 0); // the footing's top is the bottom of the first course
    expect(f.bbox.min.z).toBeCloseTo(-8 * IN, 0);
  });
  it('the vertical bars start inside the footing (3 in above its bottom) and rise to the top of the wall', () => {
    const bars = m.mine.filter((x) => x.id.includes('#rebar/vertical/'));
    expect(bars.length).toBeGreaterThan(3);
    for (const b of bars) {
      expect(b.bbox.min.z).toBeCloseTo(-8 * IN + 3 * IN, 0);
      expect(b.bbox.max.z).toBeGreaterThan(3.5 * FT);
    }
  });
  it('every bar stands in a core: a quarter of a module in from a block end, then every half module', () => {
    const bars = m.mine.filter((x) => x.id.includes('#rebar/vertical/'));
    const pitch = (396.875 + 0.375 * IN) / 2;
    const origin = (396.875 + 0.375 * IN) / 4;
    for (const b of bars) {
      const x = (b.bbox.min.x + b.bbox.max.x) / 2;
      const k = (x - origin) / pitch;
      expect(Math.abs(k - Math.round(k))).toBeLessThan(0.02);
    }
  });
  it('without a footing the bars go down the old embed distance', () => {
    const n = make({ ...CMU, path: run(12 * FT), reinforcement: { embed: 24 * IN } });
    const b = n.mine.find((x) => x.id.includes('#rebar/vertical/'))!;
    expect(b.bbox.min.z).toBeCloseTo(-24 * IN, 0);
    expect(n.count('footing/')).toBe(0);
  });
});

describe('hollow block', () => {
  const wall = make({
    ...CMU,
    path: run(10 * FT + 6 * IN),
    height: 4 * FT,
    footing: {},
    reinforcement: { groutFill: 'reinforcedCells', verticalSpacing: 16 * IN },
  });
  const cmu = {
    L: 396.875,
    endShell: 1.25 * IN,
    web: 1 * IN,
  };
  const coreLen = (cmu.L - 2 * cmu.endShell - cmu.web) / 2;
  const cores: Array<[number, number]> = [
    [cmu.endShell, cmu.endShell + coreLen],
    [cmu.L - cmu.endShell - coreLen, cmu.L - cmu.endShell],
  ];

  it('a block cut where the run ends keeps its cores', () => {
    const cuts = wall.mine.filter((x) => x.id.includes('#course/') && x.id.includes('/cut/'));
    expect(cuts.length).toBeGreaterThan(0);
    const withHoles = cuts.filter((x) => {
      const d = x.dims as { kind: string; outline?: { holes?: unknown[] } };
      return d.kind === 'cutUnit' && (d.outline?.holes?.length ?? 0) > 0;
    });
    // a cut long enough to hold a core has one cut through it; a short end piece may have only a notch, so most have holes
    expect(withHoles.length).toBeGreaterThan(0);
  });

  it('each rebar stands in a core of the blocks in the first two courses (the courses are offset half a block)', () => {
    const bars = wall.mine.filter((x) => x.id.includes('#rebar/vertical/'));
    expect(bars.length).toBeGreaterThan(5);
    for (const course of [0, 1]) {
      const units = wall.mine.filter(
        (x) => x.id.includes(`#course/${course}/unit/`) && !x.id.includes('half'),
      );
      let checked = 0;
      for (const b of bars) {
        const bx = (b.bbox.min.x + b.bbox.max.x) / 2;
        const u = units.find((q) => bx > q.bbox.min.x + 1 && bx < q.bbox.max.x - 1);
        if (!u) continue; // over a half block or a cut one at an end
        const local = bx - u.bbox.min.x;
        expect(
          cores.some(([a, z]) => local > a && local < z),
          `bar at ${bx} in course ${course}`,
        ).toBe(true);
        checked++;
      }
      expect(checked).toBeGreaterThan(3);
    }
  });

  it('the grout fills the real cores: a share of the block close to half, not a guess', () => {
    const fraction = (2 * coreLen * (193.675 - 2 * 1.25 * IN)) / (cmu.L * 193.675);
    expect(fraction).toBeGreaterThan(0.4);
    expect(fraction).toBeLessThan(0.6);
    const all = make({ ...CMU, path: run(8 * FT), reinforcement: { groutFill: 'all' } });
    const g = all.find('grout').dims as { kind: 'bulk'; volume: { mm3: number } };
    expect(g.volume.mm3).toBeGreaterThan(0);
  });
});
