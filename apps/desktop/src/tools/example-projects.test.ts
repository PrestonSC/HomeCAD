import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import { bundledCatalogs, CatalogResolver } from '@homecad/catalog';
import { validateDocument } from '@homecad/core';
import { readHcad, writeHcad } from '@homecad/file-format';
import { describe, expect, it } from 'vitest';
import { buildExample, EXAMPLES } from './example-projects';

const here = (p: string) => fileURLToPath(new URL(`../../public/examples/${p}`, import.meta.url));
const resolver = new CatalogResolver({ seed: bundledCatalogs() });

describe.each(EXAMPLES.map((e) => [e.id, e] as const))('example: %s', (id) => {
  const doc = buildExample(id);
  it('is valid, resolves without errors, and makes something', () => {
    expect(
      validateDocument(doc, (x) => resolver.get(x)).filter((d) => d.severity === 'error'),
    ).toEqual([]);
    const r = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver, {
      site: { elevationAt: () => 0 },
    });
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(r.parts.length).toBeGreaterThan(20);
  });
  it('is written to public/examples when asked, and the committed file opens', () => {
    const w = writeHcad(doc, {
      appVersion: '0.1.0',
      now: '2026-11-30T12:00:00Z',
      resolver,
      assets: {},
    });
    if (!w.ok) throw new Error(w.error.message);
    if (process.env['HOMECAD_WRITE_EXAMPLES'] === '1') writeFileSync(here(`${id}.hcad`), w.value);
    expect(existsSync(here(`${id}.hcad`))).toBe(true);
    const back = readHcad(new Uint8Array(readFileSync(here(`${id}.hcad`))));
    if (!back.ok) throw new Error(back.error.message);
    expect(back.value.doc.name).toBe(doc.name);
  });
});

describe('the example list', () => {
  it('is written as an index for the Help window', () => {
    const index = [
      ...EXAMPLES.map((e) => ({
        id: e.id,
        title: e.title,
        description: e.description,
        file: `${e.id}.hcad`,
      })),
      {
        id: 'stress-test',
        title: 'Everything at once: the stress-test project',
        description:
          'A big hillside lot with a house, deck, pool, walls, fence, about 140 trees, an old garage that is demolished, design options, drawing sheets and underlays. Use it to see everything working together, and to try the app with a lot of parts.',
        file: 'stress-test.hcad',
      },
    ];
    if (process.env['HOMECAD_WRITE_EXAMPLES'] === '1') {
      writeFileSync(here('index.json'), `${JSON.stringify(index, null, 2)}\n`);
      writeFileSync(
        here('stress-test.hcad'),
        readFileSync(
          fileURLToPath(new URL('../../../../examples/stress-test.hcad', import.meta.url)),
        ),
      );
    }
    expect(JSON.parse(readFileSync(here('index.json'), 'utf8'))).toHaveLength(EXAMPLES.length + 1);
  });
});
