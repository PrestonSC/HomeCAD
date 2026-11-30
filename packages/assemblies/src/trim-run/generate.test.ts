import { describe, expect, it } from 'vitest';
import { openingDefinition } from '../opening/generate';
import { project } from '../test-fixtures';
import { wallDefinition } from '../wall/generate';
import { trimRunDefinition } from './generate';

const FT = 304.8;
const IN = 25.4;
const layers = [{ kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' }];

function make(openings: Array<Record<string, unknown>>, trim: Record<string, unknown> = {}) {
  const p = project([
    wallDefinition as never,
    openingDefinition as never,
    trimRunDefinition as never,
  ]);
  const wall = p.addAssembly('wall', { length: 12 * FT, height: 8 * FT, layers });
  for (const o of openings)
    p.addAssembly('opening', o, { host: { kind: 'assembly', assemblyId: wall } });
  const id = p.addAssembly('trimRun', { surfaces: [`${wall}#interior`], ...trim });
  const r = p.resolve();
  const mine = r.parts.filter((x) => x.assemblyId === id);
  return { r, mine, roles: mine.map((x) => x.id.slice(id.length + 1)) };
}
const length = (x: { dims: { kind: string; length?: number } }) =>
  x.dims.kind === 'linear' ? (x.dims.length ?? 0) : 0;

describe('baseboard on one wall face', () => {
  it('runs the whole wall in one piece when there is no opening, mitred at both ends', () => {
    const m = make([]);
    expect(m.mine).toHaveLength(1);
    expect(length(m.mine[0]! as never)).toBeCloseTo(12 * FT, 1);
    expect(m.mine[0]!.ops.map((o) => `${o.op}:${(o as { end: string }).end}`)).toEqual([
      'miter:start',
      'miter:end',
    ]);
  });
  it('stops at a doorway: two runs, square at the door and mitred at the corner', () => {
    const m = make([{ kind: 'door', offset: 3 * FT, roughWidth: 38 * IN, roughHeight: 82 * IN }]);
    expect(m.mine).toHaveLength(2);
    const [a, b] = [...m.mine].sort((p, q) => p.bbox.min.x - q.bbox.min.x);
    // the door is 38" wide, centred 3 ft along
    expect(length(a! as never)).toBeCloseTo(3 * FT - 19 * IN, 0);
    expect(length(b! as never)).toBeCloseTo(12 * FT - 3 * FT - 19 * IN, 0);
    // (the board runs the way the face's x does, which is against the wall's: the corner at the wall's start is the board's end)
    expect(a!.ops.map((o) => (o as { end: string }).end)).toEqual(['end']);
    expect(b!.ops.map((o) => (o as { end: string }).end)).toEqual(['start']);
  });
  it('stands proud of the face, on the floor, with its back against the wall', () => {
    const m = make([]);
    const t = m.mine[0]!;
    const face = 1.75 * IN + 12.7;
    expect(t.bbox.min.y).toBeCloseTo(face, 1);
    expect(t.bbox.max.y).toBeCloseTo(face + 14.2875, 1);
    expect(t.bbox.min.z).toBeCloseTo(0, 1);
    expect(t.bbox.max.z).toBeCloseTo(133.35, 1);
  });
  it('a chair rail measured from the floor, and crown from the ceiling', () => {
    const rail = make([], { item: 'trim.chair-rail', offset: 36 * IN }).mine[0]!;
    expect(rail.bbox.min.z).toBeCloseTo(36 * IN, 1);
    const crown = make([], { item: 'trim.crown-3_5', from: 'top' }).mine[0]!;
    expect(crown.bbox.max.z).toBeCloseTo(8 * FT, 1);
  });
  it('a board longer than the catalog sells is cut into pieces, with mitres only at the outer ends', () => {
    const m = make([], { item: 'trim.casing-2_25' }); // 7 ft boards, 12 ft wall
    expect(m.mine).toHaveLength(2);
    const ends = m.mine.map((x) => x.ops.length);
    expect(ends).toEqual([1, 1]);
  });
  it('says so when the item is not a trim board, or a surface is gone', () => {
    const p = project([wallDefinition as never, trimRunDefinition as never]);
    p.addAssembly('trimRun', { surfaces: ['gone#interior'], item: 'sheet.osb.7_16' });
    const codes = p.resolve().diagnostics.map((d) => d.code);
    expect(codes).toContain('TRIM_NO_ITEM');
    expect(codes).toContain('FINISH_SURFACE_MISSING');
  });
});
