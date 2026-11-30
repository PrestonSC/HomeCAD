import { mat4TransformPoint, type Vec3 } from '@homecad/core';
import {
  buildPartMesh,
  type ItemLookup,
  type MeshData,
  type PartMesh,
  type ResolvedPart,
} from '@homecad/geometry';

/** A part's triangles and feature edges in world space (millimetres). */
export interface WorldMesh {
  readonly part: ResolvedPart;
  /** Three world points per triangle, in order. */
  readonly tris: readonly Vec3[];
  /** Pairs of world points. */
  readonly edges: readonly Vec3[];
  /** The distinct vertices. */
  readonly verts: readonly Vec3[];
}

/**
 * Meshes are built once per distinct shape and moved to each part's place. Cuts that need the geometry engine (`ops`)
 * are left out: a drawing shows the part's uncut shape (see docs/design/drawings-and-elevations.md).
 */
export class WorldMeshes {
  private readonly shapes = new Map<string, PartMesh | null>();
  constructor(private readonly lookup: ItemLookup) {}

  of(part: ResolvedPart): WorldMesh | null {
    if (!part.drawn) return null;
    let shape = this.shapes.get(part.geometryHash);
    if (shape === undefined) {
      shape = buildPartMesh(
        { catalogItemId: part.catalogItemId, dims: part.dims, ops: part.ops },
        this.lookup(part.catalogItemId),
      );
      this.shapes.set(part.geometryHash, shape);
    }
    if (!shape) return null;
    return moved(part, shape.mesh, shape.featureEdges);
  }
}

function moved(part: ResolvedPart, mesh: MeshData, edgeData: Float32Array): WorldMesh {
  const m = part.worldTransform;
  const at = (a: ArrayLike<number>, i: number): Vec3 =>
    mat4TransformPoint(m, { x: a[i * 3]!, y: a[i * 3 + 1]!, z: a[i * 3 + 2]! });
  const tris: Vec3[] = [];
  const n = mesh.indices.length;
  for (let i = 0; i < n; i++) tris.push(at(mesh.positions, mesh.indices[i]!));
  const edges: Vec3[] = [];
  for (let i = 0; i < edgeData.length / 3; i++) edges.push(at(edgeData, i));
  const seen = new Set<string>();
  const verts: Vec3[] = [];
  for (const v of tris) {
    const k = `${Math.round(v.x * 100)},${Math.round(v.y * 100)},${Math.round(v.z * 100)}`;
    if (!seen.has(k)) {
      seen.add(k);
      verts.push(v);
    }
  }
  return { part, tris, edges, verts };
}
