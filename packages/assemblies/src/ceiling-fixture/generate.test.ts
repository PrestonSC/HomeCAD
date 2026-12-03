import { describe, expect, it } from 'vitest';
import { ceilingDefinition } from '../ceiling/generate';
import { project } from '../test-fixtures';
import { ceilingFixtureDefinition } from './generate';

const FT = 304.8;
const rect = (w: number, d: number) => ({
  outer: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: d },
    { x: 0, y: d },
  ],
});

const make = (fixtures: Array<Record<string, unknown>>) => {
  const p = project([ceilingDefinition as never, ceilingFixtureDefinition as never]);
  const ceiling = p.addAssembly('ceiling', { outline: rect(14 * FT, 12 * FT) });
  const ids = fixtures.map((f) =>
    p.addAssembly('ceilingFixture', f, { host: { kind: 'assembly', assemblyId: ceiling } }),
  );
  const r = p.resolve();
  const of = (id: string) => r.parts.filter((x) => x.id.startsWith(`${id}#`));
  const holes = r.parts.filter(
    (x) =>
      x.id.startsWith(`${ceiling}#drywall/`) &&
      ((x.dims as { outline?: { holes?: unknown[] } }).outline?.holes?.length ?? 0) > 0,
  );
  return { p, ceiling, ids, r, of, holes };
};
const FACE = -15.875; // 5/8 in drywall: the finished face

describe('a ceiling light with a box', () => {
  const m = make([{ kind: 'flush', x: 2000, y: 1800, joist: '+x' }]);
  const mine = m.of(m.ids[0]!);
  const roles = mine.map((x) => x.id.slice(m.ids[0]!.length + 1));
  it('counts the light and the box, and says nothing is wrong', () => {
    expect(m.r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(mine.find((x) => x.id.endsWith('#light'))!.catalogItemId).toBe(
      'electrical.light.ceiling-flush',
    );
    expect(mine.find((x) => x.id.endsWith('#box'))!.catalogItemId).toBe(
      'electrical.box.ceiling-4in',
    );
  });
  it('draws an eight-sided box with a back, standing up from the finished face into the joist bay', () => {
    expect(roles.filter((r) => r.startsWith('display/box-wall-'))).toHaveLength(8);
    expect(roles.some((r) => r.startsWith('display/box-back-'))).toBe(true);
    const walls = mine.filter((x) => x.id.includes('#display/box-wall-'));
    expect(Math.min(...walls.map((w) => w.bbox.min.z))).toBeCloseTo(FACE, 0);
    expect(Math.max(...walls.map((w) => w.bbox.max.z))).toBeCloseTo(FACE + 40, 0);
    // and it is 4 inches across the flats
    const w =
      Math.max(...walls.map((x) => x.bbox.max.x)) - Math.min(...walls.map((x) => x.bbox.min.x));
    expect(w).toBeGreaterThan(100);
    expect(w).toBeLessThan(112);
  });
  it('has a nail bracket on the side of the joist', () => {
    const nail = mine.find((x) => x.id.includes('#display/nail-'))!;
    expect(nail.bbox.max.x).toBeGreaterThan(2000 + 50 + 20);
    const none = make([{ kind: 'flush', x: 2000, y: 1800, joist: 'none' }]);
    expect(none.of(none.ids[0]!).some((x) => x.id.includes('#display/nail-'))).toBe(false);
  });
  it('hangs the light from the finished face, and the drywall has a hole for the box', () => {
    const shade = mine.filter((x) => x.id.includes('#display/shade-'));
    expect(shade.length).toBeGreaterThan(0);
    expect(
      Math.max(...mine.filter((x) => x.id.includes('#display/base-')).map((x) => x.bbox.max.z)),
    ).toBeCloseTo(FACE, 0);
    expect(m.holes).toHaveLength(1);
  });
});

describe('a recessed light', () => {
  const m = make([
    { kind: 'recessed', x: 3000, y: 1500 },
    { kind: 'wafer', x: 1000, y: 1500 },
  ]);
  it('has no box: only the light is counted', () => {
    for (const id of m.ids) {
      const mine = m.of(id);
      expect(mine.some((x) => x.id.endsWith('#box'))).toBe(false);
      expect(mine.some((x) => x.id.includes('#display/box-'))).toBe(false);
    }
    expect(m.of(m.ids[0]!).find((x) => x.id.endsWith('#light'))!.catalogItemId).toBe(
      'electrical.light.recessed-led-6in',
    );
    expect(m.of(m.ids[1]!).find((x) => x.id.endsWith('#light'))!.catalogItemId).toBe(
      'electrical.light.wafer-led-4in',
    );
  });
  it('is drawn with its trim flush at the finished face, and covers the hole cut for it', () => {
    const trim = m.of(m.ids[0]!).find((x) => x.id.includes('#display/trim-'))!;
    expect(trim.bbox.min.z).toBeCloseTo(FACE, 0);
    // the trim is wider than the 6-1/4 in hole (159 mm)
    expect(trim.bbox.max.x - trim.bbox.min.x).toBeGreaterThan(165);
    // the drywall is cut for both
    expect(m.holes.length).toBeGreaterThanOrEqual(1);
  });
});

describe('an access point', () => {
  const m = make([{ kind: 'ap', x: 2000, y: 1500 }]);
  it('hangs from the finished face with only a cable hole in the drywall, and no box', () => {
    const mine = m.of(m.ids[0]!);
    expect(mine.find((x) => x.id.endsWith('#light'))!.catalogItemId).toBe('network.unifi.u6-pro');
    expect(mine.some((x) => x.id.endsWith('#box'))).toBe(false);
    const plate = mine.find((x) => x.id.includes('#display/plate-'))!;
    expect(plate.bbox.max.z).toBeCloseTo(FACE, 0);
    expect(
      Math.min(...mine.filter((x) => x.id.includes('#display/')).map((x) => x.bbox.min.z)),
    ).toBeLessThan(FACE - 20);
    expect(m.holes).toHaveLength(1);
  });
});

describe('the ceiling without lights', () => {
  it('has whole drywall sheets', () => {
    expect(make([]).holes).toHaveLength(0);
  });
});

describe('a ceiling fan', () => {
  it('warns when it is not fixed to a joist, and not when it is', () => {
    const loose = make([{ kind: 'fan', x: 2000, y: 1800, joist: 'none' }]);
    expect(loose.r.diagnostics.map((d) => d.code)).toContain('CEILING_FAN_UNBRACED');
    const fixed = make([{ kind: 'fan', x: 2000, y: 1800, joist: '+x' }]);
    expect(fixed.r.diagnostics.map((d) => d.code)).not.toContain('CEILING_FAN_UNBRACED');
  });
});

describe('a smoke alarm and a track light', () => {
  const m = make([
    { kind: 'smoke', x: 2000, y: 1800, joist: '+x' },
    { kind: 'track', x: 4000, y: 1800, joist: '-x' },
  ]);
  it('go on a ceiling box, counted once, hanging from the face', () => {
    expect(m.r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(m.of(m.ids[0]!).find((x) => x.id.endsWith('#light'))!.catalogItemId).toBe(
      'electrical.detector.smoke-co',
    );
    expect(m.of(m.ids[1]!).find((x) => x.id.endsWith('#light'))!.catalogItemId).toBe(
      'electrical.light.track-4ft',
    );
    for (const id of m.ids) expect(m.of(id).some((x) => x.id.endsWith('#box'))).toBe(true);
    expect(m.holes.length).toBeGreaterThanOrEqual(1);
  });
});

describe('a semi-flush light and a bath fan', () => {
  const m = make([
    { kind: 'semiFlush', x: 2000, y: 1800, joist: '+x' },
    { kind: 'exhaust', x: 4000, y: 1800 },
  ]);
  it('the light hangs on a box, the fan is a grille flush with the ceiling and needs no box', () => {
    expect(m.r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(m.of(m.ids[0]!).some((x) => x.id.endsWith('#box'))).toBe(true);
    const fan = m.of(m.ids[1]!);
    expect(fan.some((x) => x.id.endsWith('#box'))).toBe(false);
    expect(fan.find((x) => x.id.endsWith('#light'))!.catalogItemId).toBe(
      'electrical.fan.bath-110cfm',
    );
    expect(fan.some((x) => x.id.includes('#display/slot-'))).toBe(true);
    expect(m.holes.length).toBeGreaterThanOrEqual(1);
  });
});

describe('a ceiling fan', () => {
  it('is the standard fan, or the catalog fan that was chosen (never a non-fan item)', () => {
    const m = make([
      { kind: 'fan', x: 2000, y: 1800 },
      { kind: 'fan', x: 3000, y: 1800, item: 'electrical.fan.ceiling-72-paddle-rod24' },
      { kind: 'fan', x: 4000, y: 1800, item: 'electrical.box.fan-rated' },
    ]);
    const light = (i: number) =>
      m.of(m.ids[i]!).find((x) => x.id.endsWith('#light'))!.catalogItemId;
    expect(light(0)).toBe('electrical.light.fan-ceiling');
    expect(light(1)).toBe('electrical.fan.ceiling-72-paddle-rod24');
    expect(light(2)).toBe('electrical.light.fan-ceiling');
    // the big one hangs lower on its 24 in rod
    const low = (i: number) => Math.min(...m.of(m.ids[i]!).map((x) => x.bbox.min.z));
    expect(low(1)).toBeLessThan(low(0) - 100);
  });
});
