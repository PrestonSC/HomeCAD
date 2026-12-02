import { describe, expect, it } from 'vitest';
import seed from '../../../../catalog/seed/us-core.json';
import { buildModel } from './models';
import { paletteFrom } from './kit';

type Item = { id: string; unit?: { size: { x: number; y: number; z: number }; model?: string } };
const pets = (seed as unknown as { items: Item[] }).items.filter((i) => i.id.startsWith('pet.'));
const IN = 25.4;
const build = (i: Item) =>
  buildModel(
    i.unit!.model!,
    { w: i.unit!.size.x, d: i.unit!.size.y, h: i.unit!.size.z },
    paletteFrom('#5b5f66', false),
  );

describe('enclosures', () => {
  it('the standard reptile sizes are in the catalog: 4 x 2 x 2 ft is 48 x 24 x 24 in', () => {
    const e = pets.find((i) => i.id === 'pet.reptile-48x24x24')!;
    expect(e.unit!.size.x).toBeCloseTo(48 * IN, 1);
    expect(e.unit!.size.y).toBeCloseTo(24 * IN, 1);
    expect(e.unit!.size.z).toBeCloseTo(24 * IN, 1);
    for (const id of ['36x18x18', '48x24x18', '72x24x24'])
      expect(pets.some((i) => i.id === `pet.reptile-${id}`)).toBe(true);
  });
  it('every one draws something that stays inside its size', () => {
    for (const i of pets) {
      const parts = build(i);
      expect(parts.length, i.id).toBeGreaterThan(5);
      const { x, y, z } = i.unit!.size;
      let maxX = 0;
      let maxY = 0;
      let maxZ = 0;
      for (const p of parts) {
        const d = p.dims as {
          outline?: { outer: Array<{ x: number; y: number }> };
          thicknessOverride?: number;
        };
        for (const q of d.outline?.outer ?? []) {
          maxX = Math.max(maxX, Math.abs(q.x));
          maxY = Math.max(maxY, Math.abs(q.y));
        }
        maxZ = Math.max(maxZ, p.transform.position.z + (d.thicknessOverride ?? 0));
      }
      expect(maxX, i.id).toBeLessThanOrEqual(x / 2 + 20);
      expect(maxY, i.id).toBeLessThanOrEqual(y / 2 + 20);
      expect(maxZ, i.id).toBeLessThanOrEqual(z + 40);
      expect(maxZ, i.id).toBeGreaterThan(z * 0.9);
    }
  });
  it('a reptile enclosure has two glass doors and vents on the front', () => {
    const parts = build(pets.find((i) => i.id === 'pet.reptile-48x24x24')!);
    expect(parts.filter((p) => p.roleKey.startsWith('display/door-'))).toHaveLength(2);
    expect(parts.filter((p) => p.roleKey.startsWith('display/vent-')).length).toBeGreaterThan(6);
  });
});

describe('a reptile enclosure’s lighting', () => {
  it('has a heat lamp with a dome, a basking shelf and a UVB tube', () => {
    const parts = build(pets.find((i) => i.id === 'pet.reptile-48x24x24')!);
    for (const role of ['lamp-dome', 'lamp-bulb', 'basking-shelf', 'light-bar'])
      expect(
        parts.some((p) => p.roleKey.startsWith(`display/${role}-`)),
        role,
      ).toBe(true);
  });
});
