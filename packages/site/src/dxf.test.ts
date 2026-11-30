import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseDxf } from './dxf';

const sample = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../../examples/sample-plat.dxf'),
  'utf8',
);
const FT = 304.8;

describe('parseDxf: the sample plat (a 125 ft × 200 ft lot, in feet)', () => {
  const r = parseDxf(sample);
  const on = (layer: string) => r.polylines.filter((p) => p.layer === layer);
  it('reads the units from the header and converts to millimetres', () => {
    expect(r.mmPerUnit).toBe(FT);
    expect(r.warnings).toEqual([]);
  });
  it('the boundary is a closed four-corner polyline 125 ft by 200 ft', () => {
    const b = on('BOUNDARY');
    expect(b).toHaveLength(1);
    expect(b[0]!.closed).toBe(true);
    expect(b[0]!.pts).toHaveLength(4);
    expect(b[0]!.pts[2]).toEqual({ x: 125 * FT, y: 200 * FT });
  });
  it('a LINE is two points', () => {
    expect(on('EASEMENT')[0]!.pts).toEqual([
      { x: 10 * FT, y: 10 * FT },
      { x: 115 * FT, y: 10 * FT },
    ]);
  });
  it('a polyline with a bulge becomes an arc, flattened', () => {
    const road = on('ROAD')[0]!;
    expect(road.closed).toBe(false);
    // a bulge of tan(45°/…) = 0.4142 is a quarter circle over 100 → 100 : the chord is 40 ft, so many more points than 3
    expect(road.pts.length).toBeGreaterThan(5);
    expect(road.pts[0]).toEqual({ x: -20 * FT, y: 0 });
    expect(road.pts.at(-1)).toEqual({ x: -60 * FT, y: 140 * FT });
  });
  it('an ARC goes the right way and a CIRCLE closes', () => {
    const arc = on('CORNER')[0]!;
    expect(arc.pts[0]!.x).toBeCloseTo(125 * FT, 3); // 90° is straight up from the centre (125, 0)
    expect(arc.pts[0]!.y).toBeCloseTo(15 * FT, 3);
    expect(arc.pts.at(-1)!.x).toBeCloseTo((125 - 15) * FT, 3); // 180° is straight left
    const circle = on('TREE')[0]!;
    expect(circle.closed).toBe(true);
    for (const p of circle.pts)
      expect(Math.hypot(p.x - 60 * FT, p.y - 100 * FT)).toBeCloseTo(5 * FT, 0);
  });
  it('counts what it skipped', () => {
    expect(r.skipped).toEqual({ TEXT: 1 });
  });
});

describe('parseDxf: other files', () => {
  it('assumes feet and says so when the file has no units', () => {
    const noUnits = sample.replace('$INSUNITS\n70\n2', '$MEASUREMENT\n70\n0');
    const r = parseDxf(noUnits);
    expect(r.mmPerUnit).toBe(FT);
    expect(r.warnings.join(' ')).toMatch(/assumed feet/);
    expect(parseDxf(noUnits, { assumeUnit: 'mm' }).mmPerUnit).toBe(1);
  });
  it('metric files convert', () => {
    const m = sample.replace('$INSUNITS\n70\n2', '$INSUNITS\n70\n6');
    expect(parseDxf(m).mmPerUnit).toBe(1000);
  });
  it('a file that is not a DXF is refused with a reason, not a crash', () => {
    const r = parseDxf('hello\nworld');
    expect(r.polylines).toEqual([]);
    expect(r.warnings[0]).toMatch(/does not look like/);
  });
});
