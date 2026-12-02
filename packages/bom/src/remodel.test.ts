import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import { bundledCatalogs, CatalogResolver } from '@homecad/catalog';
import {
  createEmptyProject,
  createIdGenerator,
  TRANSFORM_IDENTITY,
  type Assembly,
  type ProjectDocument,
} from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { buildMaterialList } from './material-list';
import { ALL_NEW_WORK } from './scope';

const FT = 304.8;
const IN = 25.4;
const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.5 });
const resolver = new CatalogResolver({ seed: bundledCatalogs() });
const base = createEmptyProject({ name: 'Remodel', ids, now: '2026-11-30T00:00:00Z' });
const existing = base.phases.find((p) => p.kind === 'existing')!.id;
const nw = base.phases.find((p) => p.kind === 'new')!.id;

const asm = (
  type: string,
  params: Record<string, unknown>,
  phase: string,
  host: Assembly['host'] = { kind: 'site' },
): Assembly =>
  ({
    id: ids(),
    type,
    typeVersion: 1,
    phaseCreatedId: phase,
    host,
    placement: TRANSFORM_IDENTITY,
    params,
    relations: [],
    overrides: {},
  }) as Assembly;

const layers = [
  { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' },
  { kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' },
];
const wallParams = { length: 12 * FT, height: 8 * FT, layers };

export function build(withWindow: boolean) {
  const wall = asm('wall', wallParams, existing);
  const window = asm(
    'opening',
    {
      kind: 'window',
      offset: 6 * FT,
      sillHeight: 36 * IN,
      roughWidth: 36 * IN,
      roughHeight: 36 * IN,
    },
    nw,
    { kind: 'assembly', assemblyId: wall.id },
  );
  const all = withWindow ? [wall, window] : [wall];
  const doc: ProjectDocument = {
    ...base,
    assemblies: Object.fromEntries(all.map((a) => [a.id, a])),
  };
  const result = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver);
  const built = buildMaterialList(doc, result.parts, resolver, ALL_NEW_WORK, {
    now: '2026-11-30T00:00:00Z',
  });
  return { doc, result, built, wall, window };
}

describe('a new window in an existing wall', () => {
  const r = build(true);
  if (false as boolean)
    console.log(
      r.result.parts
        .filter((p) => p.assemblyId === r.wall.id)
        .map(
          (p) =>
            `${p.id.split('#')[1]} c=${p.phaseCreatedId === nw ? 'N' : 'E'} d=${p.phaseDemolishedId ? 'D' : '-'}`,
        )
        .join('\n'),
      r.result.diagnostics.map((d) => d.code),
    );
  const plain = build(false);
  if (false as boolean)
    console.log(
      'LINES',
      r.built.list.lines.map((l) => `${l.lineKey} ${l.netQuantity}`),
      'DEMO',
      JSON.stringify(r.built.demolition),
      r.doc.settings.currentPhaseId === nw,
    );
  const wallParts = r.result.parts.filter((p) => p.assemblyId === r.wall.id);

  it('keeps the existing wall exactly as it was when there is no window', () => {
    const plainKeys = plain.result.parts
      .filter((p) => p.assemblyId === plain.wall.id)
      .map((p) => p.id.split('#')[1]);
    expect(plainKeys.length).toBeGreaterThan(15);
    // everything the plain wall has is still there, either standing or demolished
    const keys = new Set(wallParts.map((p) => p.id.split('#')[1]));
    for (const k of plainKeys) expect(keys.has(k)).toBe(true);
  });

  it('the two studs the window stands in are demolished by the new phase', () => {
    const demolished = wallParts.filter((p) => p.phaseDemolishedId === nw);
    expect(demolished.map((p) => p.id.split('#')[1]).sort()).toEqual([
      'studs/field/4',
      'studs/field/5',
    ]);
    expect(demolished.every((p) => p.phaseCreatedId === existing)).toBe(true);
  });

  it('the window framing is built in the new phase, and the rest stays existing', () => {
    const built = wallParts.filter((p) => p.phaseCreatedId === nw);
    const keys = built.map((p) => p.id.split('#')[1]!);
    expect(keys.filter((k) => /\/king\//.test(k))).toHaveLength(2);
    expect(keys.filter((k) => /\/jack\//.test(k))).toHaveLength(2);
    expect(keys.filter((k) => /\/header\/\d/.test(k))).toHaveLength(2);
    expect(keys.filter((k) => /\/sill$/.test(k))).toHaveLength(1);
    expect(keys.filter((k) => /cripple/.test(k)).length).toBe(4);
    const old = wallParts.filter((p) => p.phaseCreatedId === existing && !p.phaseDemolishedId);
    expect(old.length).toBeGreaterThan(10);
  });

  it('the new-phase list buys the new framing and a drywall and sheathing patch, not the old studs', () => {
    const line = (k: string) => r.built.list.lines.find((l) => l.lineKey.startsWith(k));
    expect(line('lumber.spf.2x6')).toBeDefined(); // the header
    // the patch is cut from sheets: a ring 12" wide round the opening, (60" × 60") less (36" × 36") = 16 sq ft each
    const sheets = (id: string) => r.built.sheets.find((x) => x.catalogItemId === id);
    expect(sheets('drywall.regular.1_2')).toBeDefined();
    expect(sheets('sheet.osb.7_16')).toBeDefined();
    expect(sheets('drywall.regular.1_2')!.plan.sheets.length).toBe(1);
    expect(sheets('drywall.regular.1_2')!.plan.unplaceable).toHaveLength(0);
    // and screws to hang them, but no new field of drywall
    expect(line('fastener.screw.drywall-1_25in')).toBeDefined();
    // the plain wall's studs (hundreds of feet) are not bought again
    const studs = line('lumber.spf.2x4');
    expect(studs!.netQuantity).toBeLessThan(10);
  });

  it('the two demolished studs are on the demolition list', () => {
    const lines = r.built.demolition;
    expect(lines.length).toBeGreaterThan(0);
    const studLine = lines.find((d) => d.catalogItemId === 'lumber.spf.2x4');
    expect(studLine?.count ?? 0).toBe(2);
  });
});
