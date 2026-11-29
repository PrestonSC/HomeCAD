import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CatalogResolver,
  bundledCatalogs,
  collectReferencedItemIds,
  resolverForProject,
} from '@homecad/catalog';
import { ProjectDocument } from '@homecad/core';
import { readHcad, sha256Hex, stableStringify, writeHcad } from '@homecad/file-format';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const exampleRaw = () =>
  JSON.parse(readFileSync(join(ROOT, 'examples/simple-deck.project.json'), 'utf8')) as unknown;
const example = () => ProjectDocument.parse(exampleRaw());

describe('sha256Hex matches Node crypto', () => {
  it('on random inputs of every size class', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 0, maxLength: 2000 }), (data) => {
        expect(sha256Hex(data)).toBe(createHash('sha256').update(data).digest('hex'));
      }),
      { numRuns: 300 },
    );
  });
  it('on a large buffer', () => {
    const big = new Uint8Array(randomBytes(3_000_000));
    expect(sha256Hex(big)).toBe(createHash('sha256').update(big).digest('hex'));
  });
});

describe('the example project survives a real save/open cycle', () => {
  const now = '2026-11-29T18:00:00Z';

  it('round-trips through a file on disk, freezing the catalog items it uses', () => {
    const doc = example();
    const resolver = resolverForProject(doc);
    const written = writeHcad(doc, { appVersion: '0.1.0', now, resolver });
    if (!written.ok) throw new Error(written.error.message);

    const dir = mkdtempSync(join(tmpdir(), 'hcad-'));
    try {
      const path = join(dir, 'deck.hcad');
      writeFileSync(path, written.value);
      expect(statSync(path).size).toBeGreaterThan(1000);

      const opened = readHcad(new Uint8Array(readFileSync(path)));
      if (!opened.ok) throw new Error(opened.error.message);
      expect(opened.value.warnings).toEqual([]);
      const back = opened.value.doc;

      // identical apart from the stamped time and the frozen catalog items
      const { catalog: savedCatalog, ...savedRest } = back;
      const { catalog: origCatalog, ...origRest } = doc;
      expect(savedRest).toEqual({ ...origRest, updatedAt: now });
      expect(savedCatalog.priceOverrides).toEqual(origCatalog.priceOverrides);

      // every catalog item the project references is now inside the file
      const used = collectReferencedItemIds(doc, resolver);
      expect(used.size).toBeGreaterThan(15);
      expect(savedCatalog.items.map((i) => i.id)).toEqual([...used].sort());
      expect(
        savedCatalog.items.every(
          (i) => i.source === 'snapshot' && i.snapshotOf === 'seed.us-core@1',
        ),
      ).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a saved file opens identically on a machine with no catalog library', () => {
    const doc = example();
    const written = writeHcad(doc, { appVersion: '0.1.0', now, resolver: resolverForProject(doc) });
    if (!written.ok) throw new Error(written.error.message);
    const opened = readHcad(written.value);
    if (!opened.ok) throw new Error(opened.error.message);
    const bare = new CatalogResolver({ project: opened.value.doc.catalog.items }); // no seed, no user library
    const original = resolverForProject(doc);
    for (const id of collectReferencedItemIds(doc, original)) {
      expect(bare.get(id), id).toMatchObject({
        id,
        category: original.get(id)!.category,
        kind: original.get(id)!.kind,
        variants: original.get(id)!.variants,
      });
    }
  });

  it('is deterministic: saving twice gives identical bytes', () => {
    const doc = example();
    const save = () => {
      const r = writeHcad(doc, { appVersion: '0.1.0', now, resolver: resolverForProject(doc) });
      if (!r.ok) throw new Error(r.error.message);
      return Buffer.from(r.value).toString('base64');
    };
    expect(save()).toBe(save());
  });

  it('save → open → save is a fixed point (no drift across repeated saves)', () => {
    const doc = example();
    const first = writeHcad(doc, { appVersion: '0.1.0', now, resolver: resolverForProject(doc) });
    if (!first.ok) throw new Error(first.error.message);
    const reopened = readHcad(first.value);
    if (!reopened.ok) throw new Error(reopened.error.message);
    const second = writeHcad(reopened.value.doc, {
      appVersion: '0.1.0',
      now,
      resolver: resolverForProject(reopened.value.doc),
    });
    if (!second.ok) throw new Error(second.error.message);
    expect(Buffer.from(second.value).equals(Buffer.from(first.value))).toBe(true);
  });

  it('stable JSON of the example is idempotent and equivalent', () => {
    const raw = exampleRaw();
    const text = stableStringify(raw);
    expect(JSON.parse(text)).toEqual(raw);
    expect(stableStringify(JSON.parse(text))).toBe(text);
  });

  it('the file stays small (project.json holds parameters, not generated parts)', () => {
    const doc = example();
    const r = writeHcad(doc, { appVersion: '0.1.0', now, resolver: resolverForProject(doc) });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.length).toBeLessThan(60_000);
  });
});

describe('catalog search performance (P3-06 criterion, checked early)', () => {
  it('finds "2x4" in under 50 ms across the whole seed catalog', () => {
    const resolver = new CatalogResolver({ seed: bundledCatalogs() });
    resolver.search('warm up'); // build the index once, as the app does on load
    const t0 = performance.now();
    const hits = resolver.search('2x4');
    const ms = performance.now() - t0;
    expect(hits.length).toBeGreaterThan(5);
    expect(ms).toBeLessThan(50);
  });
});
