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
    expect(m.count(/^fittings\/skimmer\/\d+$/)).toBe(2);
    expect(m.count(/^fittings\/return\/\d+$/)).toBe(4);
    expect(m.count(/^fittings\/drain\/\d+$/)).toBe(2);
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
    expect(m.count(/^fittings\/ladder\/\d+$/)).toBe(1);
    expect(m.count(/^fittings\/light\/\d+$/)).toBe(2);
    expect(m.roles).toEqual(expect.arrayContaining(['equipment/transformer', 'equipment/pad']));
    expect(m.roles).not.toContain('equipment/heater');
    expect(make({ fittings: { heater: true } }).roles).toContain('equipment/heater');
  });
});

describe('vinyl liner pool: the liner lines the pool', () => {
  const m = make({ construction: 'vinylLiner' });
  it('is drawn as a skin on the floor and walls, not as one flat sheet', () => {
    const skin = m.mine.filter((x) => x.id.includes('#display/lining/'));
    expect(skin.length).toBeGreaterThan(30);
    // it reaches down to the deep end and up to the coping
    expect(Math.min(...skin.map((x) => x.bbox.min.z))).toBeLessThanOrEqual(-8 * FT + 1);
    expect(Math.max(...skin.map((x) => x.bbox.max.z))).toBeGreaterThan(-1 * IN);
    // the floor follows the slope: the deep end's floor is lower than the shallow end's
    const floors = skin
      .filter((x) => /lining\/floor\//.test(x.id))
      .sort((a, b) => a.bbox.min.x - b.bbox.min.x);
    expect(floors.at(-1)!.bbox.min.z).toBeLessThan(floors[0]!.bbox.min.z - 3 * FT);
  });
  it('is still bought as one liner (counted, not drawn)', () => {
    const liner = m.find('liner');
    expect(liner.catalogItemId).toBe('pool.liner.vinyl-16x32');
    expect(liner.drawn).toBe(false);
  });
  it('takes the colour it is given', () => {
    const c = make({ construction: 'vinylLiner', liner: { color: '#2255aa' } });
    const skin = c.mine.find((x) => x.id.includes('#display/lining/floor/0'))!;
    expect(skin.color.toLowerCase()).toBe('#2255aa');
  });
});

describe('pool details: steps, rails, ladder, lights, colours, plumbing', () => {
  const m = make({});
  it('has three steps down at the shallow end, each one lower, inside the pool', () => {
    const steps = m.mine
      .filter((x) => /#display\/steps\/\d$/.test(x.id))
      .sort((a, b) => a.bbox.min.x - b.bbox.min.x);
    expect(steps).toHaveLength(3);
    expect(steps[0]!.bbox.max.z).toBeGreaterThan(steps[1]!.bbox.max.z);
    expect(steps[1]!.bbox.max.z).toBeGreaterThan(steps[2]!.bbox.max.z);
    expect(steps[0]!.bbox.min.x).toBeGreaterThanOrEqual(-1);
  });
  it('steps can be none, or the whole end, and too many for a shallow end are cut down with a warning', () => {
    expect(make({ steps: { kind: 'none' } }).count(/^display\/steps\//)).toBe(0);
    const full = make({ steps: { kind: 'full', treads: 3 } });
    const s0 = full.find('display/steps/0');
    expect(s0.bbox.max.y - s0.bbox.min.y).toBeCloseTo(16 * FT, 0);
    const shallow = make({
      depthProfile: { shallow: 2 * FT, deep: 6 * FT, breakAt: 0.4, transitionLength: 12 * FT },
    });
    expect(shallow.diag).toContain('POOL_STEPS_TOO_DEEP');
  });
  it('a stainless handrail with sockets goes down the open side of the steps', () => {
    expect(m.count(/^rail\/0\/(post-top|run|post-foot)$/)).toBe(3);
    expect(m.count(/^rail\/0\/anchor$/)).toBe(1);
    expect(make({ steps: { kind: 'full' } }).count(/^rail\/1\/run$/)).toBe(1);
    expect(make({ steps: { handrails: false } }).count(/^rail\//)).toBe(0);
  });
  it('the ladder stands at the deep end', () => {
    const ladder = m.find('fittings/ladder/0');
    expect(ladder.bbox.min.x).toBeGreaterThan(32 * FT - 3 * FT);
    const shallow = make({ fittings: { ladderEnd: 'shallow' } }).find('fittings/ladder/0');
    expect(shallow.bbox.max.x).toBeLessThan(10 * FT);
  });
  it('lights go where they are put, on the nearest wall', () => {
    const c = make({
      fittings: {
        lights: 2,
        lightPositions: [
          { x: 5000, y: 100 },
          { x: 8000, y: 4700 },
        ],
      },
    });
    const a = c.find('fittings/light/0');
    const b = c.find('fittings/light/1');
    expect((a.bbox.min.x + a.bbox.max.x) / 2).toBeCloseTo(5000, 0);
    expect((a.bbox.min.y + a.bbox.max.y) / 2).toBeLessThan(500); // the south wall
    expect((b.bbox.min.y + b.bbox.max.y) / 2).toBeGreaterThan(4000); // the north wall
  });
  it('draws the equipment and fittings as what they are, each from many pieces, and counts each once', () => {
    for (const [key, item] of [
      ['equipment/pump', 'pool.equipment.pump-1_5hp'],
      ['equipment/filter', 'pool.equipment.filter-cartridge'],
      ['fittings/skimmer/0', 'pool.fitting.skimmer'],
      ['fittings/light/0', 'pool.light.led-color-niche'],
      ['fittings/return/0', 'pool.fitting.return-jet'],
      ['fittings/drain/0', 'pool.fitting.main-drain'],
      ['fittings/ladder/0', 'pool.ladder.stainless-3step'],
      ['equipment/transformer', 'pool.light.transformer-300w'],
    ] as const) {
      const pieces = m.mine.filter((x) => x.id.includes(`#${key}/display/`));
      expect(pieces.length, key).toBeGreaterThanOrEqual(4);
      expect(
        m.mine.filter((x) => x.id.endsWith(`#${key}`) && x.catalogItemId === item),
        key,
      ).toHaveLength(1);
    }
    const heater = make({ fittings: { heater: true } });
    expect(
      heater.mine.filter((x) => x.id.includes('#equipment/heater/display/')).length,
    ).toBeGreaterThanOrEqual(6);
    // the product is not drawn as a block as well
    expect(m.find('equipment/pump').drawn).toBe(false);
  });
  it('has a skimmer box and lid at each skimmer', () => {
    expect(m.count(/^display\/skimmerBox\//)).toBe(2);
    expect(m.count(/^fittings\/skimmerlid\/\d+$/)).toBe(2);
  });
  it('plumbs the skimmers and drains to the pump and the filter to the jets, with its fittings counted', () => {
    expect(m.count(/^plumbing\/suction\//)).toBeGreaterThan(4);
    expect(m.count(/^plumbing\/return\//)).toBeGreaterThan(4);
    expect(m.diag).toContain('POOL_PLUMBING');
    expect(make({ plumbing: { enabled: false } }).count(/^plumbing\//)).toBe(0);
  });
  it('puts a 90 at every turn of the pipe and a tee at every branch, each counted as a part', () => {
    const elbows = m.mine.filter((x) => x.id.includes('#plumbing/elbow/'));
    const tees = m.mine.filter((x) => x.id.includes('#plumbing/tee/'));
    expect(elbows.length).toBeGreaterThanOrEqual(6);
    expect(tees.length).toBeGreaterThanOrEqual(4);
    expect(elbows.every((x) => x.catalogItemId === 'plumbing.fitting.pvc-elbow-2in')).toBe(true);
    // each fitting sits at an end of some pipe (it joins pipes, it does not float)
    const pipes = m.mine.filter((x) => /#plumbing\/(suction|return|pump|heater)\//.test(x.id));
    const ends = pipes.flatMap((q) => [q.bbox.min, q.bbox.max]);
    for (const e of elbows) {
      const c = { x: (e.bbox.min.x + e.bbox.max.x) / 2, y: (e.bbox.min.y + e.bbox.max.y) / 2 };
      expect(ends.some((q) => Math.hypot(q.x - c.x, q.y - c.y) < 100)).toBe(true);
    }
    // a pool with no skimmers or returns has fewer
    const few = make({ fittings: { skimmers: 0, returns: 0, mainDrains: 1 } });
    expect(few.mine.filter((x) => x.id.includes('#plumbing/elbow/')).length).toBeLessThan(
      elbows.length,
    );
    expect(m.diag).toContain('POOL_PLUMBING');
  });
  it('plumbs the pump, filter and heater in: suction to the pump, pump to filter, filter to the returns', () => {
    const at = (id: string) => m.mine.find((x) => x.id.endsWith(id))!;
    const pump = at('#equipment/pump');
    const filter = at('#equipment/filter');
    const near = (
      a: { x: number; y: number; z: number },
      b: { x: number; y: number; z: number },
      d = 400,
    ) => Math.hypot(a.x - b.x, a.y - b.y) < d;
    const pipeEnds = (re: RegExp) =>
      m.mine.filter((x) => re.test(x.id)).flatMap((q) => [q.bbox.min, q.bbox.max]);
    const pc = {
      x: (pump.bbox.min.x + pump.bbox.max.x) / 2,
      y: (pump.bbox.min.y + pump.bbox.max.y) / 2,
      z: 0,
    };
    const fc = {
      x: (filter.bbox.min.x + filter.bbox.max.x) / 2,
      y: (filter.bbox.min.y + filter.bbox.max.y) / 2,
      z: 0,
    };
    // pipe reaches the pump (suction) and leaves it for the filter
    expect(pipeEnds(/#plumbing\/suction\/pump/).some((e) => near(e, pc, 500))).toBe(true);
    expect(pipeEnds(/#plumbing\/pump\/filter/).some((e) => near(e, pc, 500))).toBe(true);
    expect(pipeEnds(/#plumbing\/pump\/filter/).some((e) => near(e, fc, 500))).toBe(true);
    // and the return line leaves the filter
    expect(pipeEnds(/#plumbing\/return\/header/).some((e) => near(e, fc, 500))).toBe(true);
    // with a heater, the water goes through it on the way to the returns
    const h = make({ fittings: { heater: true } });
    expect(h.mine.some((x) => x.id.includes('#plumbing/heater/in'))).toBe(true);
    expect(h.mine.some((x) => x.id.includes('#plumbing/return/header'))).toBe(true);
  });
  it('main drains sit on the floor, even on a small pool, at least 3 ft apart, and are piped from their own sump', () => {
    for (const dims of [
      { length: 32 * FT, width: 16 * FT },
      { length: 14 * FT, width: 8 * FT },
      { length: 10 * FT, width: 4 * FT },
    ]) {
      const c = make({
        shape: { kind: 'rectangle', length: dims.length, width: dims.width, cornerRadius: 0 },
        depthProfile: { shallow: 3.5 * FT, deep: 8 * FT, breakAt: 0.4, transitionLength: 12 * FT },
      });
      const drains = c.mine.filter((x) => /#fittings\/drain\/\d+$/.test(x.id));
      expect(drains.length).toBeGreaterThanOrEqual(1);
      const depthHere = (x: number) => {
        const t = c.r.parts.find(
          (q) => q.id.includes('display/floor/') && q.bbox.min.x <= x && q.bbox.max.x >= x,
        );
        return t ? -t.bbox.max.z : NaN;
      };
      for (const d of drains) {
        const cx = (d.bbox.min.x + d.bbox.max.x) / 2;
        // the drain sits on the floor beneath it, not floating above it
        expect(Math.abs(-d.bbox.min.z - depthHere(cx))).toBeLessThan(200);
        expect(cx).toBeGreaterThan(0);
        expect(cx).toBeLessThan(dims.length);
      }
      if (drains.length > 1) {
        const ys = drains.map((d) => (d.bbox.min.y + d.bbox.max.y) / 2).sort((a, b) => a - b);
        expect(ys[1]! - ys[0]!).toBeGreaterThanOrEqual(3 * FT - 5);
      }
      // each has pipe from its sump
      expect(
        c.mine.filter((x) => /#plumbing\/suction\/drain\//.test(x.id)).length,
      ).toBeGreaterThanOrEqual(drains.length * 2);
    }
    // a pool too narrow for two drains has one, and says so
    const narrow = make({
      shape: { kind: 'rectangle', length: 10 * FT, width: 4 * FT, cornerRadius: 0 },
    });
    expect(narrow.mine.filter((x) => /#fittings\/drain\/\d+$/.test(x.id))).toHaveLength(1);
    expect(narrow.diag).toContain('POOL_DRAIN_SPACING');
  });
  it('colours: the finish, the tile, the coping and the bare shotcrete are each their own', () => {
    const c = make({
      interior: { item: 'pool.plaster.pebble-blue', thickness: 12, color: '#1f6aa5' },
      tileLine: { item: 'pool.tile.waterline-6x6', color: '#aa3322' },
      coping: { item: 'masonry.coping.bullnose-12', width: 305, color: '#d9c7a0' },
      shell: { color: '#7a6a5a' },
    });
    expect(c.find('display/lining/floor/0').color.toLowerCase()).toBe('#1f6aa5');
    expect(c.find('tile/0').color.toLowerCase()).toBe('#aa3322');
    expect(c.find('coping/0').color.toLowerCase()).toBe('#d9c7a0');
    expect(c.find('display/floor/0').color.toLowerCase()).toBe('#7a6a5a');
  });
});
