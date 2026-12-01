import { describe, expect, it } from 'vitest';
import { fenceDefinition } from '../fence/generate';
import { project } from '../test-fixtures';
import { poolDefinition, poolVolumes, PoolParams } from './generate';

const FT = 304.8;
const IN = 25.4;
const CUYD = 764_554_857.984;
const GAL = 3_785_411.784;

const make = (
  params: Record<string, unknown> = {},
  extra: { fence?: Record<string, unknown>; lod?: 'massing' | 'full' } = {},
) => {
  const p = project([poolDefinition as never, fenceDefinition as never]);
  const fenceId = extra.fence
    ? p.addAssembly('fence', {
        path: [
          { x: -2000, y: -2000 },
          { x: 12000, y: -2000 },
        ],
        ...extra.fence,
      })
    : undefined;
  const id = p.addAssembly('pool', { ...(fenceId ? { fenceId } : {}), ...params });
  const r = p.resolve(extra.lod ? { lod: extra.lod } : {});
  const mine = r.parts.filter((x) => x.assemblyId === id);
  const roles = mine.map((x) => x.id.slice(id.length + 1));
  return {
    mine,
    roles,
    count: (re: RegExp) => roles.filter((k) => re.test(k)).length,
    find: (k: string) => mine.find((x) => x.id === `${id}#${k}`)!,
    diag: r.diagnostics.map((d) => d.code),
    r,
  };
};
const mm3 = (x: { dims: { kind: string; volume?: { mode: string; mm3?: number } } }) =>
  x.dims.kind === 'bulk' && x.dims.volume?.mode === 'explicit' ? (x.dims.volume.mm3 ?? 0) : 0;

describe('gunite pool 16 ft × 32 ft, 3.5 ft to 8 ft deep', () => {
  const p = PoolParams.parse({});
  const v = poolVolumes(p);
  it('holds the analytic volume of its profile, to a hundredth', () => {
    // 3.5 × 12.8 + (3.5 + 8) / 2 × 12 + 8 × 7.2 = 171.4 ft² along the length; the water is 6" below the coping
    const analytic = (171.4 - 0.5 * 32) * 16 * FT ** 3;
    expect(Math.abs(v.water - analytic) / analytic).toBeLessThan(0.01);
    expect(v.waterGallons).toBeGreaterThan(18_400);
    expect(v.waterGallons).toBeLessThan(18_800);
    expect(v.water / GAL).toBeCloseTo(v.waterGallons, 6);
  });
  it('excavation is the shell plus the over-dig', () => {
    const t = 8 * IN;
    const e = t + 24 * IN; // the shell and the room left round it
    const W = 16 * FT;
    const L = 32 * FT;
    const below = t + 12 * IN;
    const alongDepth = 171.4 * FT; // area under the profile
    const analytic =
      (W + 2 * e) * (alongDepth * FT + 3.5 * FT * e + 8 * FT * e + (L + 2 * e) * below);
    expect(Math.abs(v.excavation - analytic) / analytic).toBeLessThan(0.01);
    expect(v.excavation).toBeGreaterThan(v.shellOuter);
    expect(v.shellOuter).toBeGreaterThan(v.water);
  });
  it('the shell is the outer volume less the hole', () => {
    const t = 8 * IN;
    const W = 16 * FT;
    const L = 32 * FT;
    const outer = (W + 2 * t) * (171.4 * FT * FT + (3.5 + 8) * FT * t + (L + 2 * t) * t);
    const cavity = W * 171.4 * FT * FT;
    expect(Math.abs(v.shell - (outer - cavity)) / (outer - cavity)).toBeLessThan(0.01);
  });
  const m = make({});
  it('makes a shell of that volume, plaster, tile, coping, fittings and equipment', () => {
    expect(mm3(m.find('shell'))).toBeCloseTo(v.shell, -3);
    expect(m.find('shell').catalogItemId).toBe('pool.gunite.shotcrete');
    expect(m.find('interior').dims.kind).toBe('bulk');
    expect(m.count(/^tile\//)).toBeGreaterThan(190);
    expect(m.count(/^tile\//)).toBeLessThan(210);
    expect(m.count(/^coping\//)).toBe(50);
    expect(m.count(/^fittings\/skimmer\//)).toBe(2);
    expect(m.count(/^fittings\/return\//)).toBe(4);
    expect(m.count(/^fittings\/drain\//)).toBe(2);
    expect(m.roles).toContain('equipment/pump');
  });
  it('has a floor mat of bars along and across, on the slope too', () => {
    expect(m.count(/^rebar\/x\//)).toBeGreaterThan(30);
    expect(m.count(/^rebar\/y\//)).toBeGreaterThan(30);
    const sloped = m.mine.filter((x) => x.id.includes('#rebar/x/1.'));
    expect(sloped.length).toBeGreaterThan(0);
  });
  it('is deterministic and has no non-finite numbers', () => {
    const again = make({});
    expect(again.mine.map((x) => [x.catalogItemId, x.dims])).toEqual(
      m.mine.map((x) => [x.catalogItemId, x.dims]),
    );
    for (const part of m.mine)
      for (const n of Object.values(part.worldTransform)) expect(Number.isFinite(n)).toBe(true);
  });
  it('reports what it will dig and hold', () => {
    const info = m.r.diagnostics.find((d) => d.code === 'POOL_VOLUMES');
    expect(info?.message).toMatch(/gal/);
    expect(v.excavation / CUYD).toBeGreaterThan(100);
  });
});

describe('barrier fence and diving checks', () => {
  it('warns when there is no fence, and when it is too low', () => {
    expect(make({}).diag).toContain('POOL_NO_BARRIER');
    expect(make({}, { fence: { height: 1000 } }).diag).toContain('POOL_BARRIER_LOW');
  });
  it('is quiet with a 4 ft fence', () => {
    const d = make({}, { fence: { height: 48 * IN } }).diag;
    expect(d).not.toContain('POOL_NO_BARRIER');
    expect(d).not.toContain('POOL_BARRIER_LOW');
  });
  it('a diving board needs 8 ft', () => {
    expect(make({ diving: true, depthProfile: { deep: 6 * FT } }).diag).toContain(
      'POOL_TOO_SHALLOW_FOR_DIVING',
    );
    expect(make({ diving: true }).diag).not.toContain('POOL_TOO_SHALLOW_FOR_DIVING');
  });
});

describe('other constructions and shapes', () => {
  it('a vinyl-liner pool has a liner and a sand bottom, not a gunite shell', () => {
    const m = make({ construction: 'vinylLiner' });
    expect(m.roles).toContain('liner');
    expect(m.roles).toContain('bottom');
    expect(m.roles).not.toContain('shell');
    expect(m.count(/^rebar\//)).toBe(0);
  });
  it('a freeform pool has volumes and no bar mat', () => {
    const kidney = [
      { x: 0, y: 0 },
      { x: 4000, y: -500 },
      { x: 8000, y: 0 },
      { x: 8500, y: 3000 },
      { x: 4000, y: 4500 },
      { x: 0, y: 3500 },
    ];
    const v = poolVolumes(PoolParams.parse({ shape: { kind: 'freeform', outline: kidney } }));
    expect(v.water).toBeGreaterThan(20e9);
    const m = make({ shape: { kind: 'freeform', outline: kidney } });
    expect(m.count(/^rebar\//)).toBe(0);
    expect(m.roles).toContain('shell');
  });
  it('rounding the corners takes a little off the water', () => {
    const sq = poolVolumes(PoolParams.parse({}));
    const round = poolVolumes(
      PoolParams.parse({
        shape: { kind: 'rectangle', length: 32 * FT, width: 16 * FT, cornerRadius: 3 * FT },
      }),
    );
    expect(round.water).toBeLessThan(sq.water);
    expect(round.water).toBeGreaterThan(sq.water * 0.97);
  });
  it('massing leaves out the tile, coping and bars', () => {
    const m = make({}, { lod: 'massing' });
    expect(m.count(/^(tile|coping|rebar)\//)).toBe(0);
    expect(m.roles).toContain('shell');
  });
});

describe('a pool cut into a bank', () => {
  const run = (site: { elevationAt(x: number, y: number): number }) => {
    const p = project([poolDefinition as never]);
    p.addAssembly('pool', {});
    return p.resolve({ site }).diagnostics.map((d) => d.code);
  };
  it('warns when the ground beside it is higher than the coping, and not on flat ground', () => {
    expect(run({ elevationAt: () => 0 })).not.toContain('POOL_BANK_ABOVE_COPING');
    expect(run({ elevationAt: (_x, y) => Math.max(0, y) * 0.3 })).toContain(
      'POOL_BANK_ABOVE_COPING',
    );
  });
});

describe('ladders, lights and the equipment pad', () => {
  it('a pool has a ladder, two lights with their transformer, and a pad; a heater is optional', () => {
    const m = make();
    expect(m.count(/^fittings\/ladder\//)).toBe(1);
    expect(m.count(/^fittings\/light\//)).toBe(2);
    expect(m.roles).toEqual(expect.arrayContaining(['equipment/transformer', 'equipment/pad']));
    expect(m.roles).not.toContain('equipment/heater');
    expect(make({ fittings: { heater: true } }).roles).toContain('equipment/heater');
  });
});
