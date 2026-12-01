import type { Diagnostic, Transform } from '@homecad/core';
import { z } from 'zod';
import { profileSize } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;

/**
 * An electrical box in a wall, on the wall (`host`), in the wall's frame: x along the wall, y across it (interior +y), z up from the
 * wall's base. The box sits in the stud bay with its front flush with the finished face on its side, and the wall cuts the sheets on
 * that side for it. The tool puts it beside a stud, at a working height.
 */
export const WallBoxParams = z.object({
  /** The box: a device box (1, 2 or 3 gang), a low-voltage bracket, or a weatherproof box. */
  item: z.string().default('electrical.box.new-work-1gang'),
  /** Along the wall from its start to the middle of the box. */
  offset: z.number().default(914.4),
  /** The middle of the box above the wall's base: 16 in for a receptacle, 48 in for a switch. */
  height: z.number().default(16 * IN),
  /** Which face of the wall it opens onto. */
  side: z.enum(['interior', 'exterior']).default('interior'),
});
export type WallBoxParams = z.infer<typeof WallBoxParams>;

/** The standard heights of a box's middle, mm: where the tool lets a box land. */
export const BOX_HEIGHTS: ReadonlyArray<{ readonly mm: number; readonly label: string }> = [
  { mm: 16 * IN, label: 'Receptacle, 16 in' },
  { mm: 18 * IN, label: 'Receptacle, 18 in' },
  { mm: 44 * IN, label: 'Counter, 44 in' },
  { mm: 48 * IN, label: 'Switch, 48 in' },
];

type HostParams = {
  length?: number;
  studItem?: string;
  spacing?: number;
  layers?: Array<{ kind?: string; item?: string; side?: string }>;
};

/** A box's turn in the wall: its width along the wall, its height up, its depth across the wall (its back to the cavity, its front to the room). */
export function boxRotation(side: 'interior' | 'exterior'): Transform['rotation'] {
  // columns of the rotation: local x, y, z in the wall's frame. Interior: x = -x, z = +y. Exterior: x = +x, z = -y.
  const m =
    side === 'interior'
      ? [
          [-1, 0, 0],
          [0, 0, 1],
          [0, 1, 0],
        ]
      : [
          [1, 0, 0],
          [0, 0, 1],
          [0, -1, 0],
        ];
  // columns -> matrix entries r[row][col]
  const r = (row: number, col: number): number => m[col]![row]!;
  const tr = r(0, 0) + r(1, 1) + r(2, 2);
  let q: { x: number; y: number; z: number; w: number };
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = {
      w: s / 4,
      x: (r(2, 1) - r(1, 2)) / s,
      y: (r(0, 2) - r(2, 0)) / s,
      z: (r(1, 0) - r(0, 1)) / s,
    };
  } else if (r(0, 0) > r(1, 1) && r(0, 0) > r(2, 2)) {
    const s = Math.sqrt(1 + r(0, 0) - r(1, 1) - r(2, 2)) * 2;
    q = {
      w: (r(2, 1) - r(1, 2)) / s,
      x: s / 4,
      y: (r(0, 1) + r(1, 0)) / s,
      z: (r(0, 2) + r(2, 0)) / s,
    };
  } else if (r(1, 1) > r(2, 2)) {
    const s = Math.sqrt(1 + r(1, 1) - r(0, 0) - r(2, 2)) * 2;
    q = {
      w: (r(0, 2) - r(2, 0)) / s,
      x: (r(0, 1) + r(1, 0)) / s,
      y: s / 4,
      z: (r(1, 2) + r(2, 1)) / s,
    };
  } else {
    const s = Math.sqrt(1 + r(2, 2) - r(0, 0) - r(1, 1)) * 2;
    q = {
      w: (r(1, 0) - r(0, 1)) / s,
      x: (r(0, 2) + r(2, 0)) / s,
      y: (r(1, 2) + r(2, 1)) / s,
      z: s / 4,
    };
  }
  return q;
}

/** How far the finished face on a side stands from the wall's centre: half the framing plus the sheets on that side. */
export function finishedFace(
  host: HostParams,
  side: 'interior' | 'exterior',
  depthOf: (id: string) => number,
): number {
  const studDepth = depthOf(host.studItem ?? 'lumber.spf.2x4');
  let face = studDepth / 2;
  for (const l of host.layers ?? []) if (l.side === side && l.item) face += sheetThickness(l);
  return face;
  function sheetThickness(l: { kind?: string; item?: string }): number {
    return l.kind === 'sheathing' || l.kind === 'drywall' ? depthOf(`sheet:${l.item}`) : 0;
  }
}

/** Role key: `box`. */
export function generateWallBox(p: WallBoxParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const item = ctx.catalog.get(p.item);
  const size = item?.unit?.size;
  if (!size) {
    diagnostics.push({
      severity: 'error',
      code: 'BOX_NO_ITEM',
      message: `“${p.item}” is not a box in the catalog`,
    });
    return { parts, diagnostics };
  }
  const host = (Object.values(ctx.deps)[0]?.params ?? {}) as HostParams;
  const depthOf = (id: string): number =>
    id.startsWith('sheet:')
      ? (ctx.catalog.get(id.slice(6))?.sheet?.thickness ?? 0)
      : profileSize(ctx.catalog.get(id))[0];
  const face = finishedFace(host, p.side, depthOf);
  const sign = p.side === 'interior' ? 1 : -1;
  // the box's own frame: x across (width), y up (height), z out from its back (depth); its front is flush with the finished face
  parts.push({
    roleKey: 'box',
    catalogItemId: p.item,
    transform: {
      position: { x: p.offset, y: sign * (face - size.z), z: p.height },
      rotation: boxRotation(p.side),
    },
    dims: { kind: 'unit' },
    layer: 'electrical',
  });
  const length = host.length;
  if (length !== undefined && (p.offset - size.x / 2 < 0 || p.offset + size.x / 2 > length))
    diagnostics.push({
      severity: 'warning',
      code: 'BOX_OUTSIDE_WALL',
      message: 'This box is past the end of the wall',
    });
  const spacing = host.spacing ?? 406.4;
  if (spacing && spacing > 0) {
    const nearest = Math.round(p.offset / spacing) * spacing;
    if (Math.abs(p.offset - nearest) < size.x / 2 + 19.05 && nearest >= 0)
      diagnostics.push({
        severity: 'info',
        code: 'BOX_ON_STUD',
        message: 'This box lands on a stud position: slide it beside the stud',
      });
  }
  return { parts, diagnostics };
}

export const wallBoxDefinition: AssemblyDefinition<WallBoxParams> = {
  type: 'wallBox',
  version: 1,
  paramsSchema: WallBoxParams as z.ZodType<WallBoxParams, unknown>,
  migrations: [],
  defaults: () => WallBoxParams.parse({}),
  generate: generateWallBox,
};
