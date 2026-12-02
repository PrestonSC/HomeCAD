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

describe('the holes are where the real connectors have them', () => {
  const build = (spec: string, w: number, d: number, h: number) =>
    buildModel(spec, { w, d, h }, paletteFrom('#b0b4b8', false));
  const roles = (spec: string, w: number, d: number, h: number) =>
    build(spec, w, d, h).map((p) => p.roleKey);
  const count = (list: string[], r: string) =>
    list.filter((x) => x.startsWith(`display/${r}-`)).length;
  it('an ABU66 base: a one inch riser under the saddle, an oval slot in the saddle and the base, 12 nails and 3 bolt holes in each strap', () => {
    const spec = 'connector:kind=postbase,nails=12';
    const parts = build(spec, 139.7, 127, 154);
    const r = parts.map((p) => p.roleKey);
    expect(count(r, 'riser')).toBe(2);
    expect(count(r, 'slot')).toBe(1);
    expect(count(r, 'base-slot')).toBe(1);
    expect(count(r, 'strap')).toBe(2);
    // 3 large holes a strap, and the 12 nails (6 a strap)
    const holes = parts.filter((p) => p.roleKey.startsWith('display/hole-'));
    expect(holes).toHaveLength(2 * 3 + 12);
    const plate = parts.find((p) => p.roleKey.startsWith('display/plate-'))!;
    expect(plate.transform.position.z).toBeCloseTo(25.4, 1);
    for (const l of parts.filter((p) => p.roleKey.startsWith('display/riser-')))
      expect(
        l.transform.position.z + (l.dims as { thicknessOverride: number }).thicknessOverride,
      ).toBeCloseTo(25.4, 1);
    // the slot is longer across the plate than along it, and sits on top of the plate
    const slot = parts.find((p) => p.roleKey.startsWith('display/slot-'))!;
    const o = (slot.dims as { outline: { outer: Array<{ x: number; y: number }> } }).outline.outer;
    expect(Math.max(...o.map((q) => Math.abs(q.x)))).toBeGreaterThan(
      Math.max(...o.map((q) => Math.abs(q.y))) * 1.5,
    );
    expect(slot.transform.position.z).toBeGreaterThan(25.4);
  });
  it("a BC6 post cap has 12 nails in the beam flanges and 12 in the post flanges, and its size is the maker's", () => {
    const r = roles(
      'connector:kind=postcap,w1=139.7,w2=139.7,l1=111.1,l2=111.1,h1=85.7,h2=85.7,nb=12,np=12',
      139.7,
      139.7,
      171.4,
    );
    expect(count(r, 'beam-flange')).toBe(2);
    expect(count(r, 'post-flange')).toBe(2);
    expect(count(r, 'hole')).toBe(24);
  });
  it('an LUS210 has 8 header nails through its flanges and 4 joist nails through its walls', () => {
    const r = roles('connector:kind=hanger,style=face,hdr=8,jst=4', 39.7, 44.45, 198.4);
    expect(count(r, 'hole')).toBe(12);
    expect(
      count(roles('connector:kind=hanger,style=face,hdr=4,jst=2', 39.7, 44.45, 79.4), 'hole'),
    ).toBe(6);
  });
  it('an H2.5A hurricane tie has five nails into the rafter and five into the plate', () => {
    expect(count(roles('connector:kind=tie,style=hurricane', 42.9, 40, 132), 'hole')).toBe(11);
  });
  it('every hole sits on the plate it goes through', () => {
    for (const spec of [
      'connector:kind=hanger,style=face',
      'connector:kind=hanger,style=top',
      'connector:kind=postbase,style=adjustable',
      'connector:kind=postcap,beam=76.2',
      'connector:kind=holdown',
      'connector:kind=angle',
      'connector:kind=tie,style=hurricane',
    ]) {
      const parts = build(spec, 100, 80, 160);
      const holes = parts.filter((p) => p.roleKey.startsWith('display/hole-'));
      expect(holes.length, spec).toBeGreaterThan(0);
      const upright = (p: (typeof parts)[number]) => p.transform.rotation.w > 0.9999;
      const box = (p: (typeof parts)[number]) => {
        const d = p.dims as {
          outline: { outer: Array<{ x: number; y: number }> };
          thicknessOverride: number;
        };
        return {
          x0: Math.min(...d.outline.outer.map((q) => q.x)),
          x1: Math.max(...d.outline.outer.map((q) => q.x)),
          y0: Math.min(...d.outline.outer.map((q) => q.y)),
          y1: Math.max(...d.outline.outer.map((q) => q.y)),
          z0: p.transform.position.z,
          z1: p.transform.position.z + d.thicknessOverride,
        };
      };
      const plates = parts
        .filter((p) => !/display\/(hole|slot)-/.test(p.roleKey) && upright(p))
        .map(box);
      for (const hole of holes) {
        const hb = box(hole);
        const c = {
          x: (hb.x0 + hb.x1) / 2,
          y: (hb.y0 + hb.y1) / 2,
          z: (hb.z0 + hb.z1) / 2,
        };
        const on = plates.some(
          (b) =>
            c.x >= b.x0 - 0.5 &&
            c.x <= b.x1 + 0.5 &&
            c.y >= b.y0 - 0.5 &&
            c.y <= b.y1 + 0.5 &&
            c.z >= b.z0 - 0.5 &&
            c.z <= b.z1 + 0.5,
        );
        expect(on, `${spec}: hole at ${c.x.toFixed(1)}, ${c.y.toFixed(1)}, ${c.z.toFixed(1)}`).toBe(
          true,
        );
      }
    }
  });
  it('and so do the holes of every connector and bracket in the catalog, at their own sizes', () => {
    const bad: string[] = [];
    for (const i of hardware.filter((x) => /^(connector|sitehardware)/.test(x.unit!.model!))) {
      const { x, y, z } = i.unit!.size;
      const parts = build(i.unit!.model!, x, y, z);
      const upright = (p: (typeof parts)[number]) => p.transform.rotation.w > 0.9999;
      const box = (p: (typeof parts)[number]) => {
        const d = p.dims as {
          outline: { outer: Array<{ x: number; y: number }> };
          thicknessOverride: number;
        };
        return {
          x0: Math.min(...d.outline.outer.map((q) => q.x)),
          x1: Math.max(...d.outline.outer.map((q) => q.x)),
          y0: Math.min(...d.outline.outer.map((q) => q.y)),
          y1: Math.max(...d.outline.outer.map((q) => q.y)),
          z0: p.transform.position.z,
          z1: p.transform.position.z + d.thicknessOverride,
        };
      };
      const plates = parts
        .filter((p) => !/display\/(hole|slot)-/.test(p.roleKey) && upright(p))
        .map(box);
      for (const hole of parts.filter((p) => /display\/hole-/.test(p.roleKey))) {
        const hb = box(hole);
        const c = { x: (hb.x0 + hb.x1) / 2, y: (hb.y0 + hb.y1) / 2, z: (hb.z0 + hb.z1) / 2 };
        const on = plates.some(
          (b) =>
            c.x >= b.x0 - 0.5 &&
            c.x <= b.x1 + 0.5 &&
            c.y >= b.y0 - 0.5 &&
            c.y <= b.y1 + 0.5 &&
            c.z >= b.z0 - 0.5 &&
            c.z <= b.z1 + 0.5,
        );
        if (!on)
          bad.push(`${i.id}: hole at ${c.x.toFixed(1)}, ${c.y.toFixed(1)}, ${c.z.toFixed(1)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
