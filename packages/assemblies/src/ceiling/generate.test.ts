import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { stairDefinition } from '../stair/generate';
import { ceilingDefinition } from './generate';

const FT = 304.8;
const IN = 25.4;
const SQFT = 92_903.04;
const rect = (w: number, d: number) => ({
  outer: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: d },
    { x: 0, y: d },
  ],
});

describe('ceiling', () => {
  const make = (params: Record<string, unknown> = {}) => {
    const p = project([ceilingDefinition as never]);
    const id = p.addAssembly('ceiling', { outline: rect(14 * FT, 12 * FT), ...params });
    const r = p.resolve();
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
  it("a 14' × 12' ceiling is covered by drywall sheets above the ceiling plane, with tape and compound for the area", () => {
    const c = make();
    expect(c.r.diagnostics).toEqual([]);
    const sheets = c.r.parts.filter((x) => x.id.includes('#drywall/'));
    const area = sheets.reduce(
      (s, x) => s + (x.dims.kind === 'sheet' ? polyArea(x.dims.outline.outer) : 0),
      0,
    );
    expect(area / SQFT).toBeCloseTo(168, 1);
    expect(sheets.every((s) => s.bbox.max.z <= 0.01)).toBe(true);
    expect((c.find('tape').dims as { area: number }).area / SQFT).toBeCloseTo(168, 1);
  });
  it('furring crosses the room above the drywall, and is optional', () => {
    const c = make({ furring: { item: 'lumber.spf.1x3', spacing: 406.4 } });
    expect(c.count('furring/')).toBeGreaterThanOrEqual(10);
    expect(make().count('furring/')).toBe(0);
  });
  it('refuses a ceiling of something that is not a sheet', () => {
    expect(
      make({ drywall: { item: 'lumber.spf.2x4' } }).r.diagnostics.some(
        (d) => d.code === 'CEILING_NO_SHEET',
      ),
    ).toBe(true);
  });
});

function polyArea(r: ReadonlyArray<{ x: number; y: number }>): number {
  return Math.abs(
    r.reduce(
      (s, a, i) => s + (a.x * r[(i + 1) % r.length]!.y - r[(i + 1) % r.length]!.x * a.y) / 2,
      0,
    ),
  );
}

describe('stair headroom through a floor', () => {
  const make = (params: Record<string, unknown>) => {
    const p = project([stairDefinition as never]);
    p.addAssembly('stair', { totalRise: 108 * IN, ...params });
    return p.resolve();
  };
  it('golden: fires under 6\'8" where the floor above begins, and not when the opening begins soon enough', () => {
    // the floor above covers the stairs up to 60" from the foot: the nose is 54" up there, leaving 44" under it
    const short = make({ headroom: { openingEdge: 60 * IN, floorThickness: 10 * IN } });
    expect(short.diagnostics.find((d) => d.code === 'STAIR_HEADROOM')).toMatchObject({
      severity: 'error',
    });
    const long = make({ headroom: { openingEdge: 10 * IN, floorThickness: 10 * IN } });
    expect(long.diagnostics.some((d) => d.code === 'STAIR_HEADROOM')).toBe(false);
  });
  it('is not checked for stairs in the open', () => {
    expect(make({}).diagnostics.some((d) => d.code === 'STAIR_HEADROOM')).toBe(false);
  });
});
