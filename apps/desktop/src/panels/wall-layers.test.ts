import { describe, expect, it } from 'vitest';
import { bundledCatalogs } from '@homecad/catalog';
import { layerChoices, priceNote } from './WallLayers';

const items = bundledCatalogs()[0]!.items;

describe('wall layer choices', () => {
  it('sheathing offers sheet goods, drywall offers drywall sheets, insulation offers batts', () => {
    expect(layerChoices('sheathing', items).some((i) => i.id === 'sheet.osb.7_16')).toBe(true);
    const dry = layerChoices('drywall', items);
    expect(dry.length).toBeGreaterThanOrEqual(5);
    expect(dry.every((i) => i.kind === 'sheet')).toBe(true);
    expect(layerChoices('insulation', items).some((i) => i.id === 'insulation.batt.r13')).toBe(
      true,
    );
    expect(layerChoices('wrb', items).some((i) => i.id === 'siding.housewrap')).toBe(true);
    expect(layerChoices('siding', items).length).toBeGreaterThan(2);
  });

  it('offers sheathing grades and thicknesses with different prices, and not cabinet panels', () => {
    const ids = layerChoices('sheathing', items).map((i) => i.id);
    for (const id of [
      'sheet.osb.7_16',
      'sheet.osb.zip-7_16',
      'sheet.plywood.cdx.1_2',
      'sheet.plywood.bcx.1_2',
      'sheet.plywood.acx.1_2',
      'sheet.plywood.frt.5_8',
    ])
      expect(ids, id).toContain(id);
    expect(ids).not.toContain('sheet.mdf.3_4');
    expect(ids).not.toContain('sheet.plywood.oak.3_4');
    const price = (id: string) => items.find((i) => i.id === id)!.variants[0]!.price!.amount;
    // the same half inch costs very differently by grade
    expect(price('sheet.plywood.cdx.1_2')).toBeLessThan(price('sheet.plywood.bcx.1_2'));
    expect(price('sheet.plywood.bcx.1_2')).toBeLessThan(price('sheet.plywood.acx.1_2'));
    expect(price('sheet.plywood.acx.1_2')).toBeLessThan(price('sheet.plywood.abx.1_2-marine'));
    expect(price('sheet.osb.1_2')).toBeLessThan(price('sheet.plywood.cdx.1_2'));
  });

  it('shows the price beside the name', () => {
    const osb = items.find((i) => i.id === 'sheet.osb.7_16')!;
    expect(priceNote(osb)).toMatch(/^ · \$\d+\.\d\d/);
  });
});
