import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import { bundledCatalogs, CatalogResolver } from '@homecad/catalog';
import { validateDocument } from '@homecad/core';
import { readHcad, writeHcad } from '@homecad/file-format';
import { describe, expect, it } from 'vitest';
import { buildStressProject } from './stress-project';

const root = (p: string) => fileURLToPath(new URL(`../../../../${p}`, import.meta.url));

/** A 256 × 256 plan picture: a grid of lot lines with a darker house block, as a PNG made by hand. */
function planPicture(): Uint8Array {
  const n = 256;
  const raw = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    raw[y * (n * 3 + 1)] = 0;
    for (let x = 0; x < n; x++) {
      const i = y * (n * 3 + 1) + 1 + x * 3;
      const grid = x % 32 === 0 || y % 32 === 0;
      const house = x > 100 && x < 170 && y > 120 && y < 170;
      const c = house ? [90, 110, 140] : grid ? [150, 170, 150] : [235, 240, 230];
      raw[i] = c[0]!;
      raw[i + 1] = c[1]!;
      raw[i + 2] = c[2]!;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, k) => {
    let c = k;
    for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer): number => {
    let c = 0xffffffff;
    for (const v of b) c = crcTable[(c ^ v) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer): Buffer => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'latin1');
    data.copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(n, 0);
  head.writeUInt32BE(n, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', head),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

describe('the stress-test project', () => {
  const dxf = new Uint8Array(readFileSync(root('examples/sample-plat.dxf')));
  const built = buildStressProject({ dxf, png: planPicture() });

  it('is a valid document that uses many kinds of thing', () => {
    expect(
      validateDocument(built.doc, (id) =>
        new CatalogResolver({ seed: bundledCatalogs() }).get(id),
      ).filter((d) => d.severity === 'error'),
    ).toEqual([]);
    const types = new Set(Object.values(built.doc.assemblies).map((a) => a.type));
    for (const t of [
      'wall',
      'opening',
      'floor',
      'foundation',
      'roof',
      'ceiling',
      'stair',
      'railing',
      'deck',
      'footing',
      'patio',
      'path',
      'slab',
      'yardZone',
      'gradingPad',
      'pool',
      'masonryWall',
      'retainingWall',
      'fence',
      'cabinetRun',
      'tree',
      'paint',
      'flooring',
      'tile',
      'trimRun',
    ] as const)
      expect(types.has(t), t).toBe(true);
    expect(Object.keys(built.doc.levels).length).toBeGreaterThanOrEqual(3);
    expect(built.doc.site.underlays).toHaveLength(2);
    expect(Object.keys(built.doc.optionSets)).toHaveLength(1);
    expect(Object.keys(built.doc.sheets).length).toBe(2);
    expect(Object.keys(built.doc.views).length).toBeGreaterThanOrEqual(7);
    expect(
      Object.values(built.doc.assemblies).filter((a) => a.type === 'tree').length,
    ).toBeGreaterThan(140);
  });

  it('resolves without errors and makes a lot of parts', () => {
    const resolver = new CatalogResolver({ seed: bundledCatalogs() });
    const r = new AssemblyEngine(createDefaultRegistry()).resolve(built.doc, resolver);
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(r.parts.length).toBeGreaterThan(5000);
  });

  it('writes examples/stress-test.hcad when asked, and the file reads back the same', () => {
    const resolver = new CatalogResolver({ seed: bundledCatalogs() });
    const w = writeHcad(built.doc, {
      appVersion: '0.1.0',
      now: '2026-11-30T12:00:00Z',
      resolver,
      assets: built.assets,
    });
    if (!w.ok) throw new Error(w.error.message);
    if (process.env['HOMECAD_WRITE_EXAMPLES'] === '1')
      writeFileSync(root('examples/stress-test.hcad'), w.value);
    const back = readHcad(w.value);
    if (!back.ok) throw new Error(back.error.message);
    expect(Object.keys(back.value.doc.assemblies)).toHaveLength(
      Object.keys(built.doc.assemblies).length,
    );
    expect(Object.keys(back.value.assets)).toEqual(
      expect.arrayContaining(['stress-plat.dxf', 'stress-plan.png']),
    );
  });

  it('the committed examples/stress-test.hcad opens, and is the same project', () => {
    const file = readHcad(new Uint8Array(readFileSync(root('examples/stress-test.hcad'))));
    if (!file.ok) throw new Error(file.error.message);
    expect(file.value.doc.name).toBe(built.doc.name);
    expect(Object.keys(file.value.doc.assemblies)).toHaveLength(
      Object.keys(built.doc.assemblies).length,
    );
  });
});
