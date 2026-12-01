import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { wallDefinition } from '../wall/generate';
import { wallBoxDefinition } from './generate';

const IN = 25.4;
const FT = 304.8;

const LAYERS = [
  { kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' },
  { kind: 'insulation', item: 'insulation.batt.r13', side: 'interior' },
  { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' },
];

const make = (box: Record<string, unknown> | null) => {
  const p = project([wallDefinition as never, wallBoxDefinition as never]);
  const wall = p.addAssembly('wall', { length: 12 * FT, height: 8 * FT + 1, layers: LAYERS });
  const id = box
    ? p.addAssembly('wallBox', box, { host: { kind: 'assembly', assemblyId: wall } })
    : null;
  const r = p.resolve();
  return { p, wall, id, r };
};

describe('wall box', () => {
  const m = make({ offset: 24 * IN + 19.05 + 26.5, height: 16 * IN });
  const box = m.r.parts.find((x) => x.id === `${m.id}#box`)!;
  it('is a box, flush with the finished drywall on the room side', () => {
    expect(box).toBeTruthy();
    expect(m.r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    // the finished face: half of a 2x4 (44.45) + 1/2" drywall = 57.15; the box is 60 deep, its front on that face
    expect(box.bbox.max.y).toBeCloseTo(44.45 + 12.7, 0);
    expect(box.bbox.min.y).toBeCloseTo(44.45 + 12.7 - 60, 0);
    // 2.1 in wide along the wall, 2.76 in high, centred at 16 in
    expect(box.bbox.max.x - box.bbox.min.x).toBeCloseTo(53, 0);
    expect(box.bbox.max.z - box.bbox.min.z).toBeCloseTo(70, 0);
    expect((box.bbox.min.z + box.bbox.max.z) / 2).toBeCloseTo(16 * IN, 0);
  });
  it('on the outside it opens the other way', () => {
    const o = make({ offset: 24 * IN + 19.05 + 26.5, height: 16 * IN, side: 'exterior' });
    const b = o.r.parts.find((x) => x.id === `${o.id}#box`)!;
    // the outside layers are 7/16 OSB (11.1 mm) on a 2x4
    expect(b.bbox.min.y).toBeCloseTo(-(44.45 + 11.11), 0);
    expect(b.bbox.max.y).toBeCloseTo(-(44.45 + 11.11) + 60, 0);
  });
  it('the drywall behind it is cut for it, and nothing else is', () => {
    const without = make(null);
    const sheets = (x: typeof m) =>
      x.r.parts.filter((p) => p.id.startsWith(`${x.wall}#layer:2/sheet/`));
    const hole = sheets(m).filter(
      (p) => (p.dims as { outline?: { holes?: unknown[] } }).outline?.holes?.length,
    );
    expect(hole).toHaveLength(1);
    expect(
      sheets(without).filter(
        (p) => (p.dims as { outline?: { holes?: unknown[] } }).outline?.holes?.length,
      ),
    ).toHaveLength(0);
    // the OSB on the other side is whole
    expect(
      m.r.parts.filter(
        (p) =>
          p.id.startsWith(`${m.wall}#layer:0/sheet/`) &&
          (p.dims as { outline?: { holes?: unknown[] } }).outline?.holes?.length,
      ),
    ).toHaveLength(0);
  });
  it('says so when it lands on a stud, and when it is past the end of the wall', () => {
    const onStud = make({ offset: 16 * IN * 3, height: 16 * IN });
    expect(onStud.r.diagnostics.map((d) => d.code)).toContain('BOX_ON_STUD');
    const off = make({ offset: 12 * FT + 5, height: 16 * IN });
    expect(off.r.diagnostics.map((d) => d.code)).toContain('BOX_OUTSIDE_WALL');
    expect(m.r.diagnostics.map((d) => d.code)).not.toContain('BOX_ON_STUD');
  });
  it('a 2-gang box is wider', () => {
    const two = make({
      item: 'electrical.box.new-work-2gang',
      offset: 30 * IN + 19.05 + 50,
      height: 48 * IN,
    });
    const b = two.r.parts.find((x) => x.id === `${two.id}#box`)!;
    expect(b.bbox.max.x - b.bbox.min.x).toBeCloseTo(100, 0);
  });
});
