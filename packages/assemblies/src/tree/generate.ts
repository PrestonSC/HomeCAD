import { TRANSFORM_IDENTITY } from '@homecad/core';
import type { z } from 'zod';
import type { AssemblyDefinition, GeneratedPart, GenResult } from '../types';
import { TREE_PRESETS, TreeParams } from './params';

export const CANOPY_ITEM = 'landscape.display.canopy-slice';
export const TRUNK_ITEM = 'landscape.display.trunk-slice';
/** The thickness of one slice: the catalog items for drawing a tree are this tall. */
export const SLICE = 250;
const MAX_SLICES = 48;

const ring = (r: number, sides = 14) =>
  Array.from({ length: sides }, (_, i) => ({
    x: r * Math.cos((2 * Math.PI * i) / sides),
    y: r * Math.sin((2 * Math.PI * i) / sides),
  }));

/** The size a tree is drawn at: its preset (planted or mature), then any overrides. */
export function treeSize(p: TreeParams): { height: number; canopy: number; trunk: number } {
  const base = TREE_PRESETS[p.kind];
  const s = p.showMature ? base.mature : base.now;
  return { height: p.height ?? s.height, canopy: p.canopy ?? s.canopy, trunk: p.trunk ?? s.trunk };
}

/** Canopy width at a height up the canopy, 0 (bottom) to 1 (top), as a share of its full width. */
function profile(shape: 'round' | 'conical' | 'columnar', t: number): number {
  const w =
    shape === 'conical'
      ? 1 - t
      : shape === 'columnar'
        ? t > 0.85
          ? Math.sqrt(Math.max(0, 1 - ((t - 0.85) / 0.15) ** 2))
          : 1
        : Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
  return Math.max(0.12, w);
}

/**
 * A tree is drawn as a stack of thin discs (a lathe): bare trunk, then a canopy whose width follows its shape. The discs are
 * drawing-only catalog items; the one thing bought is the nursery plant, which is counted but not drawn. Role keys:
 * `plant`, `trunk/<k>`, `canopy/<k>`.
 */
export function generateTree(p: TreeParams): GenResult {
  const preset = TREE_PRESETS[p.kind];
  const { height, canopy, trunk } = treeSize(p);
  const at = (z: number) => ({
    position: { x: 0, y: 0, z },
    rotation: TRANSFORM_IDENTITY.rotation,
  });
  const parts: GeneratedPart[] = [
    {
      roleKey: 'plant',
      catalogItemId: p.plantItem ?? preset.plantItem,
      transform: at(0),
      dims: { kind: 'unit' },
      layer: 'planting',
    },
  ];
  const bare = trunk > 0 ? Math.min(height * preset.trunkShare + SLICE, height) : 0;
  const trunkSlices = Math.min(MAX_SLICES, Math.ceil(bare / SLICE));
  for (let k = 0; k < trunkSlices; k++)
    parts.push({
      roleKey: `trunk/${k}`,
      catalogItemId: TRUNK_ITEM,
      transform: at(k * SLICE),
      dims: { kind: 'cutUnit', outline: { outer: ring(trunk / 2, 10) } },
      layer: 'planting',
    });
  const from = Math.max(0, bare - SLICE);
  const n = Math.min(MAX_SLICES, Math.max(1, Math.ceil((height - from) / SLICE)));
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    parts.push({
      roleKey: `canopy/${k}`,
      catalogItemId: CANOPY_ITEM,
      transform: at(from + ((height - from) * k) / n),
      dims: { kind: 'cutUnit', outline: { outer: ring((canopy / 2) * profile(preset.shape, t)) } },
      layer: 'planting',
    });
  }
  return { parts, diagnostics: [] };
}

export const treeDefinition: AssemblyDefinition<TreeParams> = {
  type: 'tree',
  version: 1,
  paramsSchema: TreeParams as z.ZodType<TreeParams, unknown>,
  migrations: [],
  defaults: () => TreeParams.parse({}),
  generate: (p) => generateTree(p),
};
