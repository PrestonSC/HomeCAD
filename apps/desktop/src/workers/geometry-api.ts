import type { CatalogItem } from '@homecad/core';
import type { PartGeometryInput, PartMesh } from '@homecad/geometry';

/** What the geometry worker can do. The real geometry jobs (meshes, booleans) are added here by P3. */
export interface GeometryApi {
  /** Round trip: returns what it was given. */
  echo<T>(value: T): T;
  /** Sums a buffer. The array is *transferred* (not copied) and handed back, so the caller can see transfer work. */
  sumAndReturn(values: Float64Array): { sum: number; values: Float64Array };
  /** Occupies the worker for this long (for testing queues and cancellation). */
  sleep(ms: number): Promise<void>;
  /**
   * Builds a part's mesh, cuts included. `skipped` lists cuts that could not be applied. The mesh buffers are transferred to
   * the caller (not copied).
   */
  meshPart(part: PartGeometryInput, item: CatalogItem | undefined): Promise<MeshPartResult | null>;
  /** Loads manifold-3d (WebAssembly) and checks it with a boolean whose answer is known. */
  manifoldSelfTest(): Promise<ManifoldReport>;
}

export interface MeshPartResult {
  readonly mesh: PartMesh;
  readonly applied: number;
  readonly skipped: ReadonlyArray<{ readonly reason: string }>;
}

export interface ManifoldReport {
  readonly ok: boolean;
  /** A 1000 mm cube minus a 500 mm cube centred on its corner (250 mm overlaps each way): 1000³ − 250³ = 984,375,000 mm³. */
  readonly volume: number;
  readonly expectedVolume: number;
  readonly loadMs: number;
  readonly detail: string;
}
