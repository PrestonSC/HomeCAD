import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import { bundledCatalogs, CatalogResolver } from '@homecad/catalog';
import { ProjectDocument } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { buildMaterialList } from './material-list';

const EXAMPLES = join(dirname(fileURLToPath(import.meta.url)), '../../../examples');
const PROJECT = join(EXAMPLES, 'simple-deck.project.json');
const EXPECTED = join(EXAMPLES, 'simple-deck.expected-bom.json');

const doc = ProjectDocument.parse(JSON.parse(readFileSync(PROJECT, 'utf8')));
const resolver = new CatalogResolver({ seed: bundledCatalogs() });
const result = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver);
const scope = Object.values(doc.materialScopes)[0]!;
const built = buildMaterialList(doc, result.parts, resolver, scope, {
  now: '2026-11-29T12:00:00Z',
});

/** What the expected-bom file keeps: enough to see what changed, and to compare cost within a tolerance. */
const summary = {
  scope: scope.name,
  lines: built.list.lines.map((l) => ({
    lineKey: l.lineKey,
    name: l.name,
    variant: l.variantLabel,
    quantity: l.quantity,
    net: l.netQuantity,
    unit: l.purchaseUnit,
    extPrice: l.extPrice ?? null,
  })),
  total: built.list.total,
  unpricedLines: built.list.unpricedLines,
  assemblies: Object.fromEntries(
    [...result.outputs].map(([id, o]) => [doc.assemblies[id]!.name, o.parts.length]),
  ),
};

describe('simple-deck reference takeoff', () => {
  it('generates cleanly: no errors from any generator', () => {
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(result.diagnostics.filter((d) => d.severity === 'warning')).toEqual([]);
  });

  it('covers every assembly and the hand-placed add-on', () => {
    expect(Object.keys(summary.assemblies).sort()).toEqual([
      'Back deck',
      'Bed along deck',
      'Deck railing',
      'Deck stairs',
      'Stair landing pad',
    ]);
    expect(result.parts.some((p) => p.source === 'explicit' && p.assemblyId)).toBe(true);
    expect(built.list.warnings.filter((w) => w.severity === 'error')).toEqual([]);
  });

  it('the stairs climb to the deck: a riser of at most 7-3/4" and the foot beyond the deck edge', () => {
    const treads = result.parts.filter((p) => p.id.includes('#treads/'));
    const top = Math.max(...treads.map((t) => t.bbox.max.z));
    expect(top).toBeCloseTo(762 - 190.5, 0); // the top tread is one riser below the deck
    const deckEdge = 24384 + 3657.6;
    expect(Math.min(...treads.map((t) => t.bbox.min.y))).toBeGreaterThan(deckEdge - 20); // the last board runs a few mm under the deck edge
  });

  it('matches the expected list (cost within 2%, lines the same)', () => {
    if (process.env['HOMECAD_WRITE_EXAMPLES'] === '1')
      writeFileSync(EXPECTED, JSON.stringify(summary, null, 2) + '\n');
    expect(existsSync(EXPECTED)).toBe(true);
    const want = JSON.parse(readFileSync(EXPECTED, 'utf8')) as typeof summary;
    expect(summary.total).toBeGreaterThan(want.total * 0.98);
    expect(summary.total).toBeLessThan(want.total * 1.02);
    expect(summary.lines.map((l) => [l.lineKey, l.quantity])).toEqual(
      want.lines.map((l) => [l.lineKey, l.quantity]),
    );
    expect(summary.assemblies).toEqual(want.assemblies);
  });
});
