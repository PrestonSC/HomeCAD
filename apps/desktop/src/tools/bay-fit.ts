import { worldTransformOf } from '@homecad/assemblies';
import {
  add3,
  composeTransforms,
  invertTransform,
  parseGeneratedPartId,
  transformPoint,
  type CatalogItem,
  type PartDims,
  type Transform,
} from '@homecad/core';
import type { PointerInput, ToolEnv } from './tool';
import { joistBayAt, joistBoxesOf, studExtentsOf, wallBayAt } from './stud-snap';

type Quat = Transform['rotation'];

const IN = 25.4;
const ID: Quat = { x: 0, y: 0, z: 0, w: 1 };
const rotAbout = (axis: 'x' | 'y' | 'z', deg: number): Quat => {
  const h = (deg * Math.PI) / 360;
  return {
    x: axis === 'x' ? Math.sin(h) : 0,
    y: axis === 'y' ? Math.sin(h) : 0,
    z: axis === 'z' ? Math.sin(h) : 0,
    w: Math.cos(h),
  };
};
/** a then b (b applied after a). */
const qmul = (b: Quat, a: Quat): Quat => ({
  w: b.w * a.w - b.x * a.x - b.y * a.y - b.z * a.z,
  x: b.w * a.x + b.x * a.w + b.y * a.z - b.z * a.y,
  y: b.w * a.y - b.x * a.z + b.y * a.w + b.z * a.x,
  z: b.w * a.z + b.x * a.y - b.y * a.x + b.z * a.w,
});

/** An item that snaps into a bay: a batt or board (a sheet) fills it, a block (a board) spans it. */
export function bayFitKind(item: CatalogItem | undefined): 'sheet' | 'linear' | null {
  if (!item?.tags?.includes('bayfit')) return null;
  return item.kind === 'sheet' || item.kind === 'linear' ? item.kind : null;
}

export interface BayFit {
  readonly transform: Transform;
  readonly dims: PartDims;
  /** The host it snapped into, for the status line. */
  readonly label: string;
  /** The box to draw, in the piece's own frame. */
  readonly box: {
    min: { x: number; y: number; z: number };
    max: { x: number; y: number; z: number };
  };
}

const inches = (mm: number): string => `${Math.round((mm / IN) * 8) / 8}″`;

/**
 * Where a batt, board or block snaps in for this pointer position: into the stud bay of the wall, or the joist bay of the floor, ceiling
 * or roof, under the cursor. A sheet fills the bay, as thick as the item is (squeezed to the depth of the bay when that is less); a
 * board spans the bay at the cursor's height (a wall) or the cursor's place along the joists. Returns `null` when the cursor is not over
 * a host with a frame, and an error when it is but there is no bay there.
 */
export function planBayFit(
  env: ToolEnv,
  item: CatalogItem,
  input: PointerInput,
): BayFit | { error: string } | null {
  const kind = bayFitKind(item);
  const hit = input.hit;
  if (!kind || !hit) return null;
  const g = parseGeneratedPartId(hit.part.id);
  const host = g ? env.doc.assemblies[g.assemblyId] : undefined;
  if (!host) return null;
  const world = worldTransformOf(env.doc, host);
  const inv = invertTransform(world);
  const local = transformPoint(inv, hit.point);
  const n = transformPoint(inv, add3(hit.point, hit.normal));
  const normal = { x: n.x - local.x, y: n.y - local.y, z: n.z - local.z };
  const thick = kind === 'sheet' ? (item.sheet?.thickness ?? 38.1) : 0;

  if (host.type === 'wall') {
    if (Math.abs(normal.y) < 0.5) return { error: 'Click on the flat face of the wall' };
    const bay = wallBayAt(studExtentsOf(env.parts.values(), host.id, inv), {
      x: local.x,
      z: local.z,
    });
    if (!bay) return { error: 'No stud bay here: click between two studs' };
    const front = normal.y > 0;
    if (kind === 'sheet') {
      const t = Math.min(thick, bay.d1 - bay.d0);
      const w = bay.a1 - bay.a0;
      const h = bay.b1 - bay.b0;
      const at: Transform = {
        position: { x: bay.a0, y: front ? bay.d1 : bay.d0 + t, z: bay.b0 },
        // the sheet's thickness points into the wall, its height up
        rotation: rotAbout('x', 90),
      };
      return {
        transform: composeTransforms(world, at),
        dims: {
          kind: 'sheet',
          outline: {
            outer: [
              { x: 0, y: 0 },
              { x: w, y: 0 },
              { x: w, y: h },
              { x: 0, y: h },
            ],
          },
          ...(t < thick - 0.01 ? { thicknessOverride: t } : {}),
        },
        label: `Stud bay ${inches(w)} × ${inches(h)}, ${inches(t)} thick`,
        box: { min: { x: 0, y: 0, z: 0 }, max: { x: w, y: h, z: t } },
      };
    }
    // a block laid flat across the bay at the cursor's height, resting on the cavity's centre
    const w = bay.a1 - bay.a0;
    const [width, thickness] = profile(item);
    const z = Math.min(Math.max(local.z, bay.b0 + thickness / 2), bay.b1 - thickness / 2);
    const at: Transform = {
      position: { x: bay.a0, y: (bay.d0 + bay.d1) / 2, z },
      rotation: ID,
    };
    const hold = width > bay.d1 - bay.d0 + 0.5;
    return {
      transform: composeTransforms(world, at),
      dims: { kind: 'linear', length: w },
      label: `Block ${inches(w)} long, ${inches(z)} up${hold ? ' (wider than the wall: it sticks out)' : ''}`,
      box: {
        min: { x: 0, y: -width / 2, z: -thickness / 2 },
        max: { x: w, y: width / 2, z: thickness / 2 },
      },
    };
  }

  // a floor, ceiling or roof with joists
  const bay = joistBayAt(joistBoxesOf(env.parts.values(), host.id, inv), local);
  if (!bay) return null;
  const x0 = bay.run === 'x' ? bay.along0 : bay.across0;
  const x1 = bay.run === 'x' ? bay.along1 : bay.across1;
  const y0 = bay.run === 'x' ? bay.across0 : bay.along0;
  const y1 = bay.run === 'x' ? bay.across1 : bay.along1;
  const down = normal.z < 0;
  if (kind === 'sheet' && item.tags?.includes('upright')) {
    // a draft stop: stood on edge across the bay, at the cursor's place along the joists
    const t = thick;
    const span = bay.across1 - bay.across0;
    const depth = bay.z1 - bay.z0;
    const along = Math.min(
      Math.max(bay.run === 'x' ? local.x : local.y, bay.along0),
      bay.along1 - t,
    );
    // the sheet's x runs across the joists, its y goes up, its thickness lies along them
    const rotation = bay.run === 'x' ? { x: 0.5, y: 0.5, z: 0.5, w: 0.5 } : rotAbout('x', 90);
    const position =
      bay.run === 'x'
        ? { x: along, y: bay.across0, z: bay.z0 }
        : { x: bay.across0, y: along + t, z: bay.z0 };
    return {
      transform: composeTransforms(world, { position, rotation }),
      dims: {
        kind: 'sheet',
        outline: {
          outer: [
            { x: 0, y: 0 },
            { x: span, y: 0 },
            { x: span, y: depth },
            { x: 0, y: depth },
          ],
        },
      },
      label: `Draft stop ${inches(span)} × ${inches(depth)}`,
      box: { min: { x: 0, y: 0, z: 0 }, max: { x: span, y: depth, z: t } },
    };
  }
  if (kind === 'sheet') {
    const t = Math.min(thick, bay.z1 - bay.z0);
    const w = x1 - x0;
    const h = y1 - y0;
    return {
      transform: composeTransforms(world, {
        position: { x: x0, y: y0, z: down ? bay.z0 : bay.z1 - t },
        rotation: ID,
      }),
      dims: {
        kind: 'sheet',
        outline: {
          outer: [
            { x: 0, y: 0 },
            { x: w, y: 0 },
            { x: w, y: h },
            { x: 0, y: h },
          ],
        },
        ...(t < thick - 0.01 ? { thicknessOverride: t } : {}),
      },
      label: `Joist bay ${inches(bay.across1 - bay.across0)} × ${inches(bay.along1 - bay.along0)}, ${inches(t)} thick`,
      box: { min: { x: 0, y: 0, z: 0 }, max: { x: w, y: h, z: t } },
    };
  }
  // a block (bridging) stood on edge across the bay at the cursor's place along the joists
  const span = bay.across1 - bay.across0;
  const [width, thickness] = profile(item);
  const along = Math.min(
    Math.max(bay.run === 'x' ? local.x : local.y, bay.along0 + thickness / 2),
    bay.along1 - thickness / 2,
  );
  const zc = (bay.z0 + bay.z1) / 2;
  // on edge: the width is up; across the joists is x for joists running y, y for joists running x
  const rotation = bay.run === 'x' ? qmul(rotAbout('z', 90), rotAbout('x', 90)) : rotAbout('x', 90);
  const position =
    bay.run === 'x' ? { x: along, y: bay.across0, z: zc } : { x: bay.across0, y: along, z: zc };
  return {
    transform: composeTransforms(world, { position, rotation }),
    dims: { kind: 'linear', length: span },
    label: `Bridging ${inches(span)} long`,
    box: {
      min: { x: 0, y: -width / 2, z: -thickness / 2 },
      max: { x: span, y: width / 2, z: thickness / 2 },
    },
  };
}

const profile = (item: CatalogItem): [number, number] => {
  const p = item.profile;
  if (p?.type === 'rect') return [p.width, p.thickness];
  if (p?.type === 'round') return [p.diameter, p.diameter];
  return [88.9, 38.1];
};
