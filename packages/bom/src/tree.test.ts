import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import { bundledCatalogs, CatalogResolver } from '@homecad/catalog';
import {
  createEmptyProject,
  createIdGenerator,
  TRANSFORM_IDENTITY,
  type ProjectDocument,
} from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { buildMaterialList } from './material-list';
import { ALL_NEW_WORK } from './scope';

const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.5 });
const resolver = new CatalogResolver({ seed: bundledCatalogs() });

function listFor(params: Record<string, unknown>) {
  const base = createEmptyProject({ name: 'T', ids, now: '2026-11-30T00:00:00Z' });
  const phase = base.phases.find((p) => p.kind === 'new')!.id;
  const id = ids();
  const doc: ProjectDocument = {
    ...base,
    assemblies: {
      [id]: {
        id,
        type: 'tree',
        typeVersion: 1,
        phaseCreatedId: phase,
        host: { kind: 'site' },
        placement: TRANSFORM_IDENTITY,
        params,
        relations: [],
        overrides: {},
      } as never,
    },
  };
  const result = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver);
  return buildMaterialList(doc, result.parts, resolver, ALL_NEW_WORK, {
    now: '2026-11-30T00:00:00Z',
  }).list;
}

describe('trees in the material list', () => {
  it('buys the one plant; the discs that draw it are not on the list', () => {
    const list = listFor({ kind: 'shade', showMature: true });
    const names = list.lines.map((l) => l.catalogItemId);
    expect(names).toEqual(['landscape.planted.tree-shade-45gal']);
    expect(list.lines[0]!.quantity).toBe(1);
  });
});
