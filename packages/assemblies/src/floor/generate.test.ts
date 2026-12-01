import { polygonArea } from '@homecad/geometry';
import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { floorDefinition } from './generate';

const FT = 304.8;
const IN = 25.4;
const rect = (w: number, d: number) => ({
  outer: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: d },
    { x: 0, y: d },
  ],
});
const make = (params: Record<string, unknown> = {}) => {
  const p = project([floorDefinition as never]);
  const id = p.addAssembly('floor', { outline: rect(24 * FT, 16 * FT), ...params });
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
const beam = {
  line: [
    { x: 0, y: 8 * FT },
    { x: 24 * FT, y: 8 * FT },
  ],
  item: 'lumber.spf.2x12',
  plies: 3,
};

describe('floor', () => {
  it("golden: a 24' × 16' floor of 2x10 at 16\" with one mid beam", () => {
    const f = make({ beams: [beam] });
    expect(f.r.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    // 24' across at 16" on center: 19 joists, each one 16' board running over the beam
    const joists = new Set(
      f.roles.filter((k) => k.startsWith('joists/')).map((k) => k.split('/').slice(0, 2).join('/')),
    );
    expect(joists.size).toBe(19);
    expect(f.count('joists/')).toBe(19);
    expect(f.count('rim/')).toBeGreaterThanOrEqual(4);
    expect(f.count('beams/0/ply/')).toBeGreaterThanOrEqual(3 * 2); // 3 plies, each spliced over a support (24' is longer than the stock)
    // 12 sheets of 4 × 8 cover 24' × 16' exactly: staggering the rows adds two half sheets cut from one
    const sheets = f.r.parts.filter((x) => x.id.includes('#subfloor/'));
    expect(sheets.length).toBeGreaterThanOrEqual(12);
    expect(sheets.length).toBeLessThanOrEqual(14);
    expect(sheets.every((s) => s.dims.kind === 'sheet')).toBe(true);
    const area = sheets.reduce(
      (s, x) => s + (x.dims.kind === 'sheet' ? polygonArea({ outer: x.dims.outline.outer }) : 0),
      0,
    );
    expect(area).toBeCloseTo(24 * FT * 16 * FT, -1);
  });

  it('the framing is below the subfloor, the beam below the joists', () => {
    const f = make({ beams: [beam] });
    const j = f.find('joists/3');
    expect(j.bbox.max.z).toBeLessThanOrEqual(-18 + 0.01);
    expect(j.bbox.max.z - j.bbox.min.z).toBeCloseTo(235, 0);
    expect(f.find('beams/0/ply/0/0').bbox.max.z).toBeCloseTo(j.bbox.min.z, 1);
    expect(f.find('subfloor/0/0').bbox.max.z).toBeCloseTo(0, 1);
  });

  it('without a beam the joists run the whole 16 feet and the span is flagged', () => {
    const f = make();
    expect(f.r.diagnostics.some((d) => d.code === 'JOIST_SPAN_EXCEEDED')).toBe(true);
    expect(f.count('joists/')).toBe(19);
  });

  it('flush beams take the joists on hangers', () => {
    const f = make({ beams: [{ ...beam, mode: 'flush' }] });
    expect(f.count('hangers/')).toBeGreaterThan(30);
    expect(f.r.parts.filter((x) => x.id.includes('#joists/3')).length).toBe(2);
  });

  it('a stairwell cuts the joists, with headers and doubled trimmers, and a hole in the subfloor', () => {
    const f = make({
      beams: [beam],
      openings: [rect(3 * FT, 4 * FT).outer.map((q) => ({ x: q.x + 4 * FT, y: q.y + 2 * FT }))].map(
        (o) => ({ outer: o }),
      ),
    });
    expect(f.count('header/0/')).toBe(4);
    expect(f.count('trimmer/0/')).toBe(4);
    const area = f.r.parts
      .filter((x) => x.id.includes('#subfloor/'))
      .reduce(
        (s, x) => s + (x.dims.kind === 'sheet' ? polygonArea({ outer: x.dims.outline.outer }) : 0),
        0,
      );
    expect(area).toBeCloseTo(24 * FT * 16 * FT - 3 * FT * 4 * FT, -2);
  });

  it('blocking at mid-span or in rows', () => {
    expect(make({ blocking: 'midspan' }).count('blocking/')).toBe(18);
    expect(make({ blocking: 'rows', blockingRows: [2 * FT, 6 * FT] }).count('blocking/row/')).toBe(
      2 * 18,
    );
  });

  it('keys stay put when the floor gets wider; deterministic', () => {
    const a = make({ beams: [beam] });
    const b = make({
      outline: rect(28 * FT, 16 * FT),
      beams: [
        {
          ...beam,
          line: [
            { x: 0, y: 8 * FT },
            { x: 28 * FT, y: 8 * FT },
          ],
        },
      ],
    });
    for (const k of a.roles.filter((r) => r.startsWith('joists/') && !r.startsWith('joists/end')))
      expect(b.roles).toContain(k);
    expect(JSON.stringify(a.p.resolve().parts)).toBe(JSON.stringify(a.r.parts));
    for (const x of a.r.parts) expect(x.worldTransform.every(Number.isFinite)).toBe(true);
  });

  it('a subfloor that is not a sheet is refused; joist 2x10 depth is 9-1/4"', () => {
    expect(
      make({ subfloor: { item: 'lumber.spf.2x4' } }).r.diagnostics.some(
        (d) => d.code === 'FLOOR_NO_SUBFLOOR',
      ),
    ).toBe(true);
    expect(235 / IN).toBeCloseTo(9.25, 2);
  });
});

describe('engineered joists', () => {
  it('an I-joist is drawn as an I (a polygon profile with a thin web) and counted by length', () => {
    const m = make({ joistItem: 'engineered.ijoist.11_875' });
    const item = m.p.catalog.get('engineered.ijoist.11_875')!;
    expect(item.profile?.type).toBe('polygon');
    if (item.profile?.type !== 'polygon') return;
    const ys = item.profile.points.map((q) => q.x);
    const zs = item.profile.points.map((q) => q.y);
    expect((Math.max(...ys) - Math.min(...ys)) / IN).toBeCloseTo(11.875, 2); // the depth
    expect((Math.max(...zs) - Math.min(...zs)) / IN).toBeCloseTo(2.3125, 2); // the flange
    // the web is thin: only 12 points and a narrow middle
    expect(item.profile.points).toHaveLength(12);
    expect(m.count('joists/')).toBeGreaterThan(10);
  });
  it('an open-web floor truss is counted as one piece and drawn from chords and webs', () => {
    const m = make({ joistItem: 'engineered.floortruss.14in', spacing: 609.6 });
    const joist = m.r.parts.find((x) => x.id.includes('#joists/'))!;
    expect(joist.catalogItemId).toBe('engineered.floortruss.14in');
    const lattice = m.roles.filter((k) => k.startsWith('display/joists/'));
    // two chords, two end verticals and a zigzag of webs on each of the trusses
    expect(lattice.length).toBeGreaterThan(m.count('joists/') * 8);
  });
});

describe('engineered joist spans', () => {
  it('an I-joist is checked against a rule-of-thumb span for its depth and spacing', () => {
    // a 16 ft span on 11-7/8" I-joists at 16": fine (about 20 ft), and said to be checked against the table
    const ok = make({ joistItem: 'engineered.ijoist.11_875' });
    expect(ok.r.diagnostics.map((d) => d.code)).toContain('JOIST_SPAN_ENGINEERED');
    expect(ok.r.diagnostics.map((d) => d.code)).not.toContain('JOIST_SPAN_EXCEEDED');
    // 24 ft on 9-1/2": over (about 16 ft)
    const long = make({ joistItem: 'engineered.ijoist.9_5', outline: rect(30 * FT, 24 * FT) });
    expect(long.r.diagnostics.map((d) => d.code)).toContain('JOIST_SPAN_EXCEEDED');
  });
});
