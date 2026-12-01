import { describe, expect, it } from 'vitest';
import { bundledCatalogs } from '@homecad/catalog';
import { layerChoices } from './WallLayers';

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
});
