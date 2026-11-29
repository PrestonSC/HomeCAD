import { describe, expect, it } from 'vitest';
import { barDiagram, sheetDiagram } from './diagrams';
import { csvField, cutListCsv, materialListCsv, materialListJson } from './export';
import { buildMaterialList } from './material-list';
import { ALL_NEW_WORK } from './scope';
import { board, project, rect } from './test-fixtures';

const built = () => {
  const p = project();
  const stud = 'lumber.spf.2x4';
  p.add(stud, board(1500));
  p.add(stud, board(560));
  p.add('sheet.plywood.cdx.3_4', rect(1219, 610));
  return buildMaterialList(p.doc(), p.resolved(), p.resolver, ALL_NEW_WORK, {
    now: '2026-11-29T12:00:00Z',
  });
};

describe('csv', () => {
  it('quotes what needs quoting and defuses formulas', () => {
    expect(csvField('plain')).toBe('plain');
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvField('-5')).toBe('-5');
    expect(csvField(undefined)).toBe('');
    expect(csvField(2.5)).toBe('2.5');
  });
  it('lists every line and the total', () => {
    const b = built();
    const rows = materialListCsv(b.list).trim().split('\r\n');
    expect(rows[0]).toContain('Item,Variant');
    expect(rows.length).toBe(b.list.lines.length + 3);
    expect(rows.at(-1)).toContain(String(b.list.total));
  });
  it('lists every cut and sheet piece with its label', () => {
    const b = built();
    const rows = cutListCsv(b.cuts, b.sheets).trim().split('\r\n');
    expect(rows).toHaveLength(1 + 2 + 1);
    expect(rows[1]).toMatch(/P-0\d/);
  });
  it('is stable', () => {
    expect(materialListCsv(built().list)).toBe(materialListCsv(built().list));
    expect(JSON.parse(materialListJson(built().list)).total).toBe(built().list.total);
  });
});

describe('diagrams', () => {
  it('a bar holds its cuts and marks the rest as waste, summing to the stock length', () => {
    const b = built();
    const stock = b.cuts[0]!.plan.stock[0]!;
    const d = barDiagram(stock);
    expect(d.width).toBe(stock.length);
    expect(d.pieces.map((p) => p.width)).toEqual(stock.cuts.map((c) => c.length));
    const cutsAndWaste =
      d.pieces.reduce((s, p) => s + p.width, 0) + d.waste.reduce((s, w) => s + w.width, 0);
    expect(cutsAndWaste).toBeCloseTo(stock.length, 6);
  });
  it('a sheet diagram holds the placements as planned', () => {
    const b = built();
    const sheet = b.sheets[0]!.plan.sheets[0]!;
    const d = sheetDiagram(sheet);
    expect([d.width, d.height]).toEqual([sheet.width, sheet.length]);
    expect(d.pieces).toHaveLength(sheet.placements.length);
    expect(d.pieces[0]).toMatchObject({ caption: expect.stringContaining('×') });
  });
});
