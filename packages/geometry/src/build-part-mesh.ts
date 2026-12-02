import type { CatalogItem, PartDims, PartOp, Vec3 } from '@homecad/core';
import { geometryHashOf, type Box3 } from './resolved-part';
import {
  extrude,
  faceAreas,
  featureEdges,
  MAP_XY_Z,
  MAP_YZ_X,
  MeshBuilder,
  meshBounds,
  meshVolume,
  type FaceName,
  type MeshData,
} from './mesh';
import { circleRing, type Polygon, type Pt } from './polygon';

/** Bump when the shape a given input produces changes, so cached meshes are not reused. */
export const SHAPE_VERSION = 2;

export interface BuildOptions {
  /** How far a curved surface may stray from true, in mm. Default 2. */
  readonly chordTolerance?: number;
}

export interface PartMesh {
  readonly geometryHash: string;
  readonly mesh: MeshData;
  readonly featureEdges: Float32Array;
  readonly bbox: Box3;
  /** mm³. */
  readonly volume: number;
  readonly faceAreas: Partial<Record<FaceName, number>>;
  /** The part has cuts (`ops`) that this base solid does not include yet: apply them with `applyOps`. */
  readonly pendingOps: number;
  /** The item wanted something this builder approximates (e.g. a GLB fixture drawn as its bounding box). */
  readonly approximated?: string;
}

export interface PartGeometryInput {
  readonly catalogItemId: string;
  readonly dims: PartDims;
  readonly ops: readonly PartOp[];
}

const FALLBACK = 100;
/** Small round things (a rod, a screw) need a finer tolerance than a post: never coarser than 2% of the radius. */
const tolFor = (radius: number, tol: number): number =>
  Math.min(tol, Math.max(radius * 0.02, 0.01));
const rectRing = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

/** The cross-section of a linear part, centred on its axis (y = width, z = thickness), rips applied. */
export function profileOf(
  dims: Extract<PartDims, { kind: 'linear' }>,
  item: CatalogItem | undefined,
  tol: number,
): Polygon {
  const p = item?.profile;
  if (p?.type === 'round') {
    const outer = circleRing({ x: 0, y: 0 }, p.diameter / 2, tolFor(p.diameter / 2, tol));
    return p.wall && p.wall < p.diameter / 2
      ? {
          outer,
          holes: [circleRing({ x: 0, y: 0 }, p.diameter / 2 - p.wall, tolFor(p.diameter / 2, tol))],
        }
      : { outer };
  }
  if (p?.type === 'polygon') return { outer: p.points.map((q) => ({ x: q.x, y: q.y })) };
  const w = dims.ripWidth ?? (p?.type === 'rect' ? p.width : FALLBACK / 2);
  const t = dims.ripThickness ?? (p?.type === 'rect' ? p.thickness : FALLBACK / 2);
  return { outer: rectRing(-w / 2, -t / 2, w / 2, t / 2) };
}

/**
 * The solid for a part *before* any cuts: a board from its profile and length, a sheet from its outline and thickness, a unit
 * from its catalog shape. Pure and fast (no CSG), and the same input always gives the same mesh. Bulk volumes and coverage
 * (paint, membrane) are not solids: they give `null`.
 */
export function buildPartMesh(
  part: PartGeometryInput,
  item: CatalogItem | undefined,
  options: BuildOptions = {},
): PartMesh | null {
  const tol = options.chordTolerance ?? 2;
  const b = new MeshBuilder();
  let approximated: string | undefined;
  const { dims } = part;
  // bought but not drawn: the plant of a tree, which is drawn by the tree's own discs
  if (item?.tags?.includes('nodraw')) return null;

  switch (dims.kind) {
    case 'linear':
      extrude(b, profileOf(dims, item, tol), dims.length, MAP_YZ_X);
      break;
    case 'sheet': {
      const t = dims.thicknessOverride ?? item?.sheet?.thickness ?? 12;
      extrude(b, dims.outline, t, MAP_XY_Z);
      break;
    }
    case 'cutUnit':
      extrude(b, dims.outline, item?.unit?.size.z ?? FALLBACK / 2, MAP_XY_Z);
      break;
    case 'unit': {
      const size: Vec3 = item?.unit?.size ?? { x: FALLBACK, y: FALLBACK, z: FALLBACK };
      const shape = item?.unit?.shape ?? 'box';
      if (shape === 'cylinder')
        extrude(
          b,
          { outer: circleRing({ x: 0, y: 0 }, size.x / 2, tolFor(size.x / 2, tol)) },
          size.z,
          MAP_XY_Z,
        );
      else if (shape === 'fastener') fastener(b, size, item?.unit?.fastener?.diameter, tol);
      else {
        extrude(
          b,
          shape === 'box' && item?.unit?.hollow
            ? hollowBlockOutline(size, item.unit.hollow)
            : { outer: rectRing(-size.x / 2, -size.y / 2, size.x / 2, size.y / 2) },
          size.z,
          MAP_XY_Z,
        );
        if (shape === 'mesh') approximated = 'a fixture model is drawn as its bounding box';
      }
      break;
    }
    case 'bulk':
    case 'coverage':
      return null;
  }

  const mesh = b.build();
  return {
    geometryHash: geometryHashOf(part.catalogItemId, dims, part.ops) + SHAPE_VERSION.toString(16),
    mesh,
    featureEdges: featureEdges(mesh),
    bbox: meshBounds(mesh),
    volume: meshVolume(mesh),
    faceAreas: faceAreas(mesh),
    pendingOps: part.ops.length,
    ...(approximated ? { approximated } : {}),
  };
}

/**
 * The plan of a hollow block, centred on its middle: the outer rectangle and the cores as holes (clockwise), straight through from top
 * to bottom. The cores run across the block between the face shells; a two-core block has a web between them.
 */
export function hollowBlockOutline(
  size: Vec3,
  h: { faceShell: number; endShell: number; web: number; cores: 1 | 2 },
): Polygon {
  const hx = size.x / 2;
  const hy = size.y / 2;
  const coreLen = h.cores === 2 ? (size.x - 2 * h.endShell - h.web) / 2 : size.x - 2 * h.endShell;
  const y = hy - h.faceShell;
  if (coreLen <= 0 || y <= 0) return { outer: rectRing(-hx, -hy, hx, hy) };
  // holes wind the opposite way to the outer ring
  const hole = (x0: number, x1: number) => [
    { x: x0, y: -y },
    { x: x0, y },
    { x: x1, y },
    { x: x1, y: -y },
  ];
  const holes =
    h.cores === 2
      ? [
          hole(-hx + h.endShell, -hx + h.endShell + coreLen),
          hole(hx - h.endShell - coreLen, hx - h.endShell),
        ]
      : [hole(-hx + h.endShell, hx - h.endShell)];
  return { outer: rectRing(-hx, -hy, hx, hy), holes };
}

/** A screw, nail or bolt: a shank with a head on top, sized so the whole thing fits the catalog's size box. */
function fastener(
  b: MeshBuilder,
  size: Vec3,
  shankDiameter: number | undefined,
  tol: number,
): void {
  const headD = Math.max(size.x, size.y);
  const headH = Math.min(headD * 0.4, size.z * 0.3);
  const shankD = Math.min(shankDiameter ?? headD * 0.5, headD);
  extrude(
    b,
    { outer: circleRing({ x: 0, y: 0 }, shankD / 2, tolFor(shankD / 2, tol)) },
    size.z - headH,
    MAP_XY_Z,
  );
  const head = circleRing({ x: 0, y: 0 }, headD / 2, tolFor(headD / 2, tol));
  extrude(b, { outer: head }, headH, (u, v, w) => ({ x: u, y: v, z: size.z - headH + w }));
}
