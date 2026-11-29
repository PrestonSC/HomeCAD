import { BatchTable, type Batch, type ResolvedPart, type SyncStats } from '@homecad/geometry';
import {
  BoxGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshStandardMaterial,
  type BufferGeometry,
} from 'three';

interface Entry {
  mesh: InstancedMesh;
  generation: number;
  geometry: BufferGeometry;
  material: MeshStandardMaterial;
}

/**
 * The three.js side of the batch table: one `InstancedMesh` per batch, sharing the table's matrix buffers directly, so a
 * change to a few parts uploads a few matrices. Geometry and materials are cached and shared between batches.
 */
export class SceneBatches {
  readonly group = new Group();
  readonly table = new BatchTable();
  private readonly entries = new Map<string, Entry>();
  private readonly geometries = new Map<string, { geometry: BufferGeometry; users: number }>();
  private readonly materials = new Map<string, { material: MeshStandardMaterial; users: number }>();

  constructor() {
    this.group.name = 'parts';
  }

  /** Brings the scene in line with `parts`. Returns what changed so the caller knows whether to redraw. */
  sync(parts: readonly ResolvedPart[]): SyncStats {
    const stats = this.table.sync(parts);

    for (const [key, entry] of [...this.entries]) {
      if (this.table.batches.has(key)) continue;
      this.group.remove(entry.mesh);
      entry.mesh.dispose();
      this.release(key, entry);
      this.entries.delete(key);
    }

    for (const batch of this.table.batches.values()) {
      let entry = this.entries.get(batch.key);
      if (!entry) {
        entry = this.create(batch);
        this.entries.set(batch.key, entry);
        this.group.add(entry.mesh);
      }
      this.upload(batch, entry);
    }
    return stats;
  }

  /** The part under an instance, for picking (P2-06). */
  partAt(mesh: InstancedMesh, instance: number): string | undefined {
    const key = (mesh.userData as { batchKey?: string }).batchKey;
    return key === undefined ? undefined : this.table.batches.get(key)?.ids[instance];
  }

  get drawCalls(): number {
    return this.entries.size;
  }

  dispose(): void {
    for (const [key, entry] of this.entries) {
      entry.mesh.dispose();
      this.release(key, entry);
    }
    this.entries.clear();
    this.group.clear();
  }

  // ───────────────────────────── internals ─────────────────────────────

  private create(batch: Batch): Entry {
    const geometry = this.acquireGeometry(batch);
    const material = this.acquireMaterial(batch);
    const mesh = new InstancedMesh(geometry, material, batch.capacity);
    mesh.userData = { batchKey: batch.key };
    mesh.frustumCulled = false; // bounds of thousands of moving instances are not worth tracking yet
    mesh.instanceMatrix = this.attribute(batch);
    mesh.count = batch.count;
    return { mesh, generation: batch.generation, geometry, material };
  }

  private attribute(batch: Batch): InstancedBufferAttribute {
    const a = new InstancedBufferAttribute(batch.matrices, 16);
    a.setUsage(35048); // DynamicDrawUsage
    return a;
  }

  private upload(batch: Batch, entry: Entry): void {
    const mesh = entry.mesh;
    if (entry.generation !== batch.generation) {
      // the buffer was replaced by a bigger one: a new instanced mesh capacity is needed
      mesh.instanceMatrix.dispose();
      mesh.instanceMatrix = this.attribute(batch);
      entry.generation = batch.generation;
      this.table.clearDirty(batch);
    } else if (batch.dirtyEnd > batch.dirtyStart) {
      const attr = mesh.instanceMatrix;
      attr.clearUpdateRanges();
      attr.addUpdateRange(batch.dirtyStart * 16, (batch.dirtyEnd - batch.dirtyStart) * 16);
      attr.needsUpdate = true;
      this.table.clearDirty(batch);
    }
    mesh.count = batch.count;
  }

  private acquireGeometry(batch: Batch): BufferGeometry {
    const hit = this.geometries.get(batch.geometryHash);
    if (hit) {
      hit.users++;
      return hit.geometry;
    }
    const { min, max } = batch.localBounds;
    const geometry = new BoxGeometry(max.x - min.x, max.y - min.y, max.z - min.z);
    geometry.translate((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
    this.geometries.set(batch.geometryHash, { geometry, users: 1 });
    return geometry;
  }

  private acquireMaterial(batch: Batch): MeshStandardMaterial {
    const key = `${batch.color}/${batch.roughness}/${batch.metalness}`;
    const hit = this.materials.get(key);
    if (hit) {
      hit.users++;
      return hit.material;
    }
    const material = new MeshStandardMaterial({
      color: batch.color,
      roughness: batch.roughness,
      metalness: batch.metalness,
    });
    this.materials.set(key, { material, users: 1 });
    return material;
  }

  private release(_key: string, entry: Entry): void {
    for (const [k, g] of this.geometries)
      if (g.geometry === entry.geometry && --g.users === 0) {
        g.geometry.dispose();
        this.geometries.delete(k);
      }
    for (const [k, m] of this.materials)
      if (m.material === entry.material && --m.users === 0) {
        m.material.dispose();
        this.materials.delete(k);
      }
  }
}
