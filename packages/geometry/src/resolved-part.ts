import {
  mat4TransformPoint,
  transformToMat4,
  type CatalogItem,
  type Mat4,
  type Part,
  type PartDims,
  type PartOp,
  type ProjectDocument,
  type Vec3,
} from '@homecad/core';
import { hashString, stableStringify } from './hash';

export interface Box3 {
  readonly min: Vec3;
  readonly max: Vec3;
}

/**
 * One physical part as the renderer, the material list and (later) the drawings see it: generated and hand-placed parts
 * look the same here. Until real meshes arrive (P3-01) the shape is a box, `localBounds`, in the part's own frame.
 */
export interface ResolvedPart {
  /** Explicit parts: the part's id. Generated parts (P5): `${assemblyId}#${roleKey}`. */
  readonly id: string;
  readonly source: 'explicit' | 'generated';
  /** The assembly this part belongs to (generated parts, or hand-placed add-ons owned by one). */
  readonly assemblyId?: string;
  readonly catalogItemId: string;
  readonly variantId?: string;
  /** Part frame → world, column-major, millimetres. */
  readonly worldTransform: Mat4;
  readonly dims: PartDims;
  readonly ops: readonly PartOp[];
  /** Same hash ⇒ same mesh: it ignores where the part is. */
  readonly geometryHash: string;
  /** Same key ⇒ same look (colour, roughness, metalness). */
  readonly materialKey: string;
  readonly color: string;
  readonly roughness: number;
  readonly metalness: number;
  readonly localBounds: Box3;
  readonly bbox: Box3;
  readonly phaseCreatedId: string;
  readonly phaseDemolishedId: string | null;
  readonly optionId: string | null;
}

export type ItemLookup = (catalogItemId: string) => CatalogItem | undefined;

const FALLBACK_SIZE = 100;
const FALLBACK_COLOR = '#b9a48a';
const bounds = (min: Vec3, max: Vec3): Box3 => ({ min, max });

function outlineBox(points: ReadonlyArray<{ x: number; y: number }>): {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
} {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0, y0, x1, y1 };
}

/** The box a part occupies in its own frame, or `null` for things that are not drawn as solids (bulk volumes, coverage). */
export function localBoundsOf(dims: PartDims, item: CatalogItem | undefined): Box3 | null {
  switch (dims.kind) {
    case 'linear': {
      const p = item?.profile;
      let w = FALLBACK_SIZE / 2;
      let t = FALLBACK_SIZE / 2;
      if (p?.type === 'rect') [w, t] = [p.width, p.thickness];
      else if (p?.type === 'round') [w, t] = [p.diameter, p.diameter];
      else if (p?.type === 'polygon') {
        const b = outlineBox(p.points);
        [w, t] = [b.x1 - b.x0, b.y1 - b.y0];
      }
      w = dims.ripWidth ?? w;
      t = dims.ripThickness ?? t;
      // length along +X from 0, profile centred on the axis
      return bounds({ x: 0, y: -w / 2, z: -t / 2 }, { x: dims.length, y: w / 2, z: t / 2 });
    }
    case 'sheet': {
      const b = outlineBox(dims.outline.outer);
      const t = dims.thicknessOverride ?? item?.sheet?.thickness ?? 12;
      return bounds({ x: b.x0, y: b.y0, z: 0 }, { x: b.x1, y: b.y1, z: t });
    }
    case 'cutUnit': {
      const b = outlineBox(dims.outline.outer);
      const h = item?.unit?.size.z ?? FALLBACK_SIZE / 2;
      return bounds({ x: b.x0, y: b.y0, z: 0 }, { x: b.x1, y: b.y1, z: h });
    }
    case 'unit': {
      const s = item?.unit?.size ?? { x: FALLBACK_SIZE, y: FALLBACK_SIZE, z: FALLBACK_SIZE };
      return bounds({ x: -s.x / 2, y: -s.y / 2, z: 0 }, { x: s.x / 2, y: s.y / 2, z: s.z });
    }
    case 'bulk':
    case 'coverage':
      return null;
  }
}

function worldBox(local: Box3, m: Mat4): Box3 {
  let min = { x: Infinity, y: Infinity, z: Infinity };
  let max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const x of [local.min.x, local.max.x])
    for (const y of [local.min.y, local.max.y])
      for (const z of [local.min.z, local.max.z]) {
        const p = mat4TransformPoint(m, { x, y, z });
        min = { x: Math.min(min.x, p.x), y: Math.min(min.y, p.y), z: Math.min(min.z, p.z) };
        max = { x: Math.max(max.x, p.x), y: Math.max(max.y, p.y), z: Math.max(max.z, p.z) };
      }
  return { min, max };
}

/** What decides the shape: the item, the dimensions and the cuts, never the placement or the variant. */
export const geometryHashOf = (
  catalogItemId: string,
  dims: PartDims,
  ops: readonly PartOp[],
): string => hashString(stableStringify({ item: catalogItemId, dims, ops }));

export function resolvePart(part: Part, item: CatalogItem | undefined): ResolvedPart | null {
  const local = localBoundsOf(part.dims, item);
  if (!local) return null;
  const worldTransform = transformToMat4(part.transform);
  const color = item?.appearance?.color ?? FALLBACK_COLOR;
  const roughness = item?.appearance?.roughness ?? 0.8;
  const metalness = item?.appearance?.metalness ?? 0;
  return {
    id: part.id,
    source: 'explicit',
    ...(part.ownerAssemblyId ? { assemblyId: part.ownerAssemblyId } : {}),
    catalogItemId: part.catalogItemId,
    ...(part.variantId !== undefined ? { variantId: part.variantId } : {}),
    worldTransform,
    dims: part.dims,
    ops: part.ops,
    geometryHash: geometryHashOf(part.catalogItemId, part.dims, part.ops),
    materialKey: `${color}/${roughness}/${metalness}`,
    color,
    roughness,
    metalness,
    localBounds: local,
    bbox: worldBox(local, worldTransform),
    phaseCreatedId: part.phaseCreatedId,
    phaseDemolishedId: part.phaseDemolishedId ?? null,
    optionId: part.optionId ?? null,
  };
}

/**
 * Turns the document's hand-placed parts into `ResolvedPart`s, reusing the previous result for every part object that did not
 * change (edits are copy-on-write, so an untouched part keeps its identity). Resolving 50,000 parts after one edit therefore
 * costs one part, and downstream consumers can skip anything whose object is the same as last time.
 */
export class PartsDerivation {
  private cache = new WeakMap<
    Part,
    { item: CatalogItem | undefined; resolved: ResolvedPart | null }
  >();

  resolve(doc: Pick<ProjectDocument, 'parts'>, lookup: ItemLookup): ResolvedPart[] {
    const out: ResolvedPart[] = [];
    for (const part of Object.values(doc.parts)) {
      const item = lookup(part.catalogItemId);
      const hit = this.cache.get(part);
      let resolved: ResolvedPart | null;
      if (hit && hit.item === item) resolved = hit.resolved;
      else {
        resolved = resolvePart(part, item);
        this.cache.set(part, { item, resolved });
      }
      if (resolved) out.push(resolved);
    }
    return out;
  }
}

export function unionBounds(parts: Iterable<ResolvedPart>): Box3 | null {
  let min = { x: Infinity, y: Infinity, z: Infinity };
  let max = { x: -Infinity, y: -Infinity, z: -Infinity };
  let any = false;
  for (const p of parts) {
    any = true;
    min = {
      x: Math.min(min.x, p.bbox.min.x),
      y: Math.min(min.y, p.bbox.min.y),
      z: Math.min(min.z, p.bbox.min.z),
    };
    max = {
      x: Math.max(max.x, p.bbox.max.x),
      y: Math.max(max.y, p.bbox.max.y),
      z: Math.max(max.z, p.bbox.max.z),
    };
  }
  return any ? { min, max } : null;
}
