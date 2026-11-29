import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import { bundledCatalogs, CatalogResolver } from '@homecad/catalog';
import { ProjectDocument } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { buildMaterialList } from './material-list';
import { ALL_NEW_WORK } from './scope';

const EXAMPLES = join(dirname(fileURLToPath(import.meta.url)), '../../../examples');
const PROJECT = join(EXAMPLES, 'small-house.project.json');
const EXPECTED = join(EXAMPLES, 'small-house.expected-bom.json');

const doc = ProjectDocument.parse(JSON.parse(readFileSync(PROJECT, 'utf8')));
const resolver = new CatalogResolver({ seed: bundledCatalogs() });
const result = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver);
const built = buildMaterialList(doc, result.parts, resolver, ALL_NEW_WORK, {
  now: '2026-11-29T12:00:00Z',
});

const summary = {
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

describe('small-house reference takeoff', () => {
  it('builds a list without errors, from foundation to roof', () => {
    expect(built.list.warnings.filter((w) => w.severity === 'error')).toEqual([]);
    const items = new Set(built.list.lines.map((l) => l.catalogItemId));
    for (const id of [
      'concrete.mix.general',
      'concrete.rebar.4',
      'fastener.anchor.foundation-bolt-1_2x10',
      'lumber.spf.2x10',
      'lumber.spf.2x12',
      'lumber.spf.2x4',
      'sheet.osb.23_32-tg',
      'sheet.osb.7_16',
      'drywall.regular.1_2',
      'drywall.regular.5_8',
      'insulation.batt.r13',
      'siding.lap.vinyl',
      'siding.housewrap',
      'door.prehung.exterior-36x80-steel',
      'window.vinyl.60x48-slider',
      'roofing.shingle.architectural',
      'roofing.shingle.starter',
      'roofing.shingle.ridge-cap',
      'roofing.drip-edge.aluminum',
      'decking.composite.1x6',
    ])
      expect(items, id).toContain(id);
  });

  it('every sheet product is nested into whole sheets, and the cut list has the studs', () => {
    expect(built.sheets.length).toBeGreaterThanOrEqual(4);
    expect(built.cuts.some((c) => c.catalogItemId === 'lumber.spf.2x4')).toBe(true);
    expect(built.cuts.every((c) => c.plan.unplaceable.length === 0)).toBe(true);
    expect(built.sheets.every((s) => s.plan.unplaceable.length === 0)).toBe(true);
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
