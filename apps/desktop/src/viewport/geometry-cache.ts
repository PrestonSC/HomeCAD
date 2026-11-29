import type { CatalogItem } from '@homecad/core';
import { buildPartMesh, type MeshData, type ResolvedPart } from '@homecad/geometry';
import { BoxGeometry, BufferAttribute, BufferGeometry } from 'three';
import type { GeometryApi } from '../workers/geometry-api';
import type { WorkerPool } from '../workers/pool';

export interface Shape {
  readonly geometry: BufferGeometry;
  /** `false` while the exact shape (with its cuts) is still being built: the one shown is the uncut part. */
  readonly final: boolean;
}

/** A `MeshData` as a three.js geometry. */
export function toBufferGeometry(m: MeshData): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(m.positions, 3));
  g.setAttribute('normal', new BufferAttribute(m.normals, 3));
  g.setIndex(new BufferAttribute(m.indices, 1));
  return g;
}

/**
 * The shapes the viewport draws, by geometry hash. Parts without cuts are built on the spot (analytic, microseconds). Parts
 * with cuts show their uncut shape at once and the exact one a moment later, when the geometry worker (manifold) has built it.
 */
export class GeometryCache {
  private readonly built = new Map<string, BufferGeometry>();
  private readonly pending = new Set<string>();
  private disposed = false;

  constructor(
    private readonly lookup: (catalogItemId: string) => CatalogItem | undefined,
    private readonly pool: () => WorkerPool<GeometryApi> | null,
    /** Called with a hash when its exact shape arrives. */
    private readonly onReady: (hash: string) => void,
  ) {}

  /** What to draw for parts like `sample`. */
  shapeFor(sample: ResolvedPart): Shape {
    const done = this.built.get(sample.geometryHash);
    if (done) return { geometry: done, final: true };
    const item = this.lookup(sample.catalogItemId);
    const input = { catalogItemId: sample.catalogItemId, dims: sample.dims, ops: sample.ops };
    if (sample.ops.length === 0) {
      const mesh = buildPartMesh(input, item);
      const g = mesh ? toBufferGeometry(mesh.mesh) : box(sample);
      this.built.set(sample.geometryHash, g);
      return { geometry: g, final: true };
    }
    this.request(sample, item, input);
    // meanwhile the part without its cuts
    const base = buildPartMesh({ ...input, ops: [] }, item);
    return { geometry: base ? toBufferGeometry(base.mesh) : box(sample), final: false };
  }

  private request(
    sample: ResolvedPart,
    item: CatalogItem | undefined,
    input: { catalogItemId: string; dims: ResolvedPart['dims']; ops: ResolvedPart['ops'] },
  ): void {
    const hash = sample.geometryHash;
    if (this.pending.has(hash)) return;
    const pool = this.pool();
    if (!pool) return;
    this.pending.add(hash);
    void pool
      .run((api) => api.meshPart({ ...input, ops: [...input.ops] }, item), { timeoutMs: 30_000 })
      .then((r) => {
        if (this.disposed || !r) return;
        this.built.set(hash, toBufferGeometry(r.mesh.mesh));
        this.onReady(hash);
      })
      .catch(() => undefined) // the uncut shape stays: a failed cut must not break drawing
      .finally(() => this.pending.delete(hash));
  }

  /** Forgets a shape nobody draws any more. */
  drop(hash: string): void {
    this.built.get(hash)?.dispose();
    this.built.delete(hash);
  }

  dispose(): void {
    this.disposed = true;
    for (const g of this.built.values()) g.dispose();
    this.built.clear();
  }
}

function box(p: ResolvedPart): BufferGeometry {
  const { min, max } = p.localBounds;
  const g = new BoxGeometry(max.x - min.x, max.y - min.y, max.z - min.z);
  g.translate((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
  return g;
}
