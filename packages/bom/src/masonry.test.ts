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
        type: 'masonryWall',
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

describe('masonry wall in the material list', () => {
  const list = listFor({
    path: [
      { x: 0, y: 0 },
      { x: 6096, y: 0 },
    ],
    height: 1219.2,
    unitItem: 'masonry.cmu.8x8x16',
    halfItem: 'masonry.cmu.8x8x8-half',
    hollow: true,
    reinforcement: { groutFill: 'reinforcedCells' },
  });
  const line = (needle: string) => list.lines.find((l) => l.lineKey.startsWith(needle));

  it('buys 87 blocks and 6 halves, before waste', () => {
    expect(line('masonry.cmu.8x8x16|')?.netQuantity).toBe(87);
    expect(line('masonry.cmu.8x8x8-half|')?.netQuantity).toBe(6);
  });
  it('buys mortar, grout and rebar as well, all priced', () => {
    expect(line('masonry.mortar.type-s|')?.quantity).toBeGreaterThanOrEqual(2);
    expect(line('masonry.grout.coarse|')?.quantity).toBeGreaterThanOrEqual(1);
    expect(line('concrete.rebar.4|')?.quantity).toBeGreaterThanOrEqual(1);
    expect(list.unpricedLines).toBe(0);
    expect(list.total).toBeGreaterThan(300);
  });
});
