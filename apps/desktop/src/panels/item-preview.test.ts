import { bundledCatalogs } from '@homecad/catalog';
import { describe, expect, it } from 'vitest';
import { previewPieces, previewTriangles, projectPreview } from './item-preview';

const items = bundledCatalogs()[0]!.items;
const by = new Map(items.map((i) => [i.id, i]));
const lookup = (id: string) => by.get(id);

describe('catalog item preview', () => {
  it('a board is one solid, a model is many pieces, paint has no shape', () => {
    expect(previewPieces(by.get('lumber.spf.2x4')!)).toHaveLength(1);
    expect(previewPieces(by.get('appliance.fridge-french-36')!).length).toBeGreaterThan(8);
    expect(previewPieces(by.get('paint.interior.eggshell')!)).toHaveLength(0);
  });
  it('makes triangles for boards, sheets and models, in the colours the item has', () => {
    for (const id of [
      'lumber.spf.2x4',
      'sheet.osb.7_16',
      'appliance.fridge-french-36',
      'trim.crown-5_25',
      'electrical.fan.ceiling-52-nolight',
    ]) {
      const tris = previewTriangles(by.get(id)!, lookup);
      expect(tris.length, id).toBeGreaterThan(10);
      expect(
        tris.every((t) => /^#[0-9a-f]{6}$/i.test(t.color)),
        id,
      ).toBe(true);
    }
  });
  it('fits what it draws into the square and draws far things first', () => {
    const tris = previewTriangles(by.get('appliance.fridge-french-36')!, lookup);
    const p = projectPreview(tris, 0.6, 0.45, 200);
    const xs = p.flatMap((t) => [t.pts[0], t.pts[2], t.pts[4]]);
    const ys = p.flatMap((t) => [t.pts[1], t.pts[3], t.pts[5]]);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-0.5);
    expect(Math.max(...xs)).toBeLessThanOrEqual(200.5);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(-0.5);
    expect(Math.max(...ys)).toBeLessThanOrEqual(200.5);
    for (let i = 1; i < p.length; i++) expect(p[i - 1]!.depth).toBeGreaterThanOrEqual(p[i]!.depth);
    expect(projectPreview([], 0, 0, 100)).toEqual([]);
  });
});
