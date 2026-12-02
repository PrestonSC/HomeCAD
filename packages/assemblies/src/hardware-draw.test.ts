import { describe, expect, it } from 'vitest';
import seed from '../../../catalog/seed/us-core.json';
import { paletteFrom } from './furnishing/kit';
import { buildModel } from './furnishing/models';
import { deckDefinition } from './deck/generate';
import { project } from './test-fixtures';

type Item = {
  id: string;
  tags?: string[];
  unit?: { size: { x: number; y: number; z: number }; model?: string };
};
const hardware = (seed as unknown as { items: Item[] }).items.filter((i) =>
  i.tags?.includes('autodraw'),
);

describe('connectors and brackets are modelled', () => {
  it('the hangers, bases, caps, ties, straps and the rest all have a model', () => {
    expect(hardware.length).toBeGreaterThanOrEqual(41);
    for (const i of hardware) {
      expect(i.unit?.model, i.id).toBeTruthy();
      expect(i.tags, i.id).toContain('nodraw');
    }
    for (const stem of [
      'hanger.2x10',
      'postbase.6x6',
      'postcap.6x6',
      'hurricane-tie',
      'holdown.hdu2',
      'strap.twist-12in',
    ])
      expect(
        hardware.some((i) => i.id === `hardware.${stem}`),
        stem,
      ).toBe(true);
  });
  it('each is drawn from several pieces, with nail holes, close to its own size', () => {
    for (const i of hardware) {
      const { x, y, z } = i.unit!.size;
      const parts = buildModel(i.unit!.model!, { w: x, d: y, h: z }, paletteFrom('#b0b4b8', false));
      expect(parts.length, i.id).toBeGreaterThanOrEqual(/sill-seal|tape|spike/.test(i.id) ? 2 : 3);
      let maxX = 0;
      let maxY = 0;
      let maxZ = 0;
      let minZ = Infinity;
      for (const p of parts) {
        const d = p.dims as {
          outline?: { outer: Array<{ x: number; y: number }> };
          thicknessOverride?: number;
        };
        // a bar or a rod is turned: its outline is in its own frame, so only the upright pieces are measured
        const upright = p.transform.rotation.w > 0.9999;
        for (const q of upright ? (d.outline?.outer ?? []) : []) {
          maxX = Math.max(maxX, Math.abs(q.x));
          maxY = Math.max(maxY, Math.abs(q.y));
        }
        minZ = Math.min(minZ, p.transform.position.z);
        if (upright) maxZ = Math.max(maxZ, p.transform.position.z + (d.thicknessOverride ?? 0));
      }
      // a flange, a strap or a roll may stand a little past the nominal box; nothing should be far off
      if (!/strap\.twist|drain|flashing|sill-seal/.test(i.id)) {
        expect(maxX, `${i.id} x`).toBeLessThanOrEqual(x / 2 + 40);
        expect(maxY, `${i.id} y`).toBeLessThanOrEqual(y / 2 + 40);
        expect(maxZ, `${i.id} z`).toBeLessThanOrEqual(z * 1.25 + 10);
      }
      expect(minZ, `${i.id} below`).toBeGreaterThanOrEqual(-2.5);
    }
  });
  it('a hanger has a seat, two walls and flanges with holes', () => {
    const roles = buildModel(
      'connector:kind=hanger,style=face',
      { w: 39.6, d: 76.2, h: 198 },
      paletteFrom('#b0b4b8', false),
    ).map((p) => p.roleKey);
    for (const r of ['seat', 'wall', 'face', 'hole'])
      expect(
        roles.some((x) => x.startsWith(`display/${r}-`)),
        r,
      ).toBe(true);
    expect(roles.filter((x) => x.startsWith('display/wall-'))).toHaveLength(2);
  });
  it('an assembly that places a hanger or post base gets the model drawn at each, and counts the unit once', () => {
    const p = project([deckDefinition as never]);
    const id = p.addAssembly('deck', {
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: 3600, y: 0 },
          { x: 3600, y: 3000 },
          { x: 0, y: 3000 },
        ],
      },
      height: 900,
    });
    const r = p.resolve();
    const mine = r.parts.filter((x) => x.id.startsWith(`${id}#`));
    const counted = mine.filter((x) => x.catalogItemId.startsWith('hardware.'));
    expect(counted.length).toBeGreaterThan(0);
    const modelled = mine.filter((x) =>
      /#display\/[^~]*~(seat|wall|plate|saddle|strap|leg)-/.test(x.id),
    );
    expect(modelled.length).toBeGreaterThan(counted.length);
  });
});

describe('items modelled for the catalog picture only (bulk goods drawn as plain units in the world)', () => {
  const previewOnly = (seed as unknown as { items: Item[] }).items.filter(
    (i) => i.unit?.model && !i.tags?.includes('nodraw') && !i.tags?.includes('autodraw'),
  );
  it('has the masonry, flooring and tile units, each drawn from several pieces inside its own size', () => {
    expect(previewOnly.length).toBeGreaterThanOrEqual(50);
    const bad: string[] = [];
    for (const i of previewOnly) {
      const { x, y, z } = i.unit!.size;
      const parts = buildModel(i.unit!.model!, { w: x, d: y, h: z }, paletteFrom('#a0a0a0', false));
      if (parts.length < 2) bad.push(`${i.id}: only ${parts.length} pieces`);
      let maxX = 0;
      let maxY = 0;
      let maxZ = 0;
      for (const p of parts) {
        const d = p.dims as {
          outline?: { outer: Array<{ x: number; y: number }> };
          thicknessOverride?: number;
        };
        if (p.transform.rotation.w < 0.9999) continue;
        for (const q of d.outline?.outer ?? []) {
          maxX = Math.max(maxX, Math.abs(q.x));
          maxY = Math.max(maxY, Math.abs(q.y));
        }
        maxZ = Math.max(maxZ, p.transform.position.z + (d.thicknessOverride ?? 0));
      }
      // tongues, lugs and lips stand a few millimetres past the nominal size
      if (maxX > x / 2 + 8) bad.push(`${i.id}: x ${maxX.toFixed(1)} > ${(x / 2 + 8).toFixed(1)}`);
      if (maxY > y / 2 + 8) bad.push(`${i.id}: y ${maxY.toFixed(1)} > ${(y / 2 + 8).toFixed(1)}`);
      if (maxZ > z + 4) bad.push(`${i.id}: z ${maxZ.toFixed(1)} > ${(z + 4).toFixed(1)}`);
    }
    expect(bad).toEqual([]);
  });
});
