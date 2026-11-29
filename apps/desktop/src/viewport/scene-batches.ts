import type { GeometryCache } from './geometry-cache';
import { BatchTable, type Batch, type ResolvedPart, type SyncStats } from '@homecad/geometry';
import {
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshStandardMaterial,
  type BufferGeometry,
} from 'three';

interface Entry {
  /** Small number the picker writes into the id buffer to say which batch this is. */
  number: number;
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
  private readonly numbers = new Map<number, string>();
  private readonly freeNumbers: number[] = [];
  private nextNumber = 0;
  private readonly geometries = new Map<
    string,
    { geometry: BufferGeometry; users: number; final: boolean }
  >();
  private readonly materials = new Map<string, { material: MeshStandardMaterial; users: number }>();

  constructor(private readonly shapes: GeometryCache) {
    this.group.name = 'parts';
  }

  /** The exact shape of `hash` has arrived: batches drawing its stand-in switch to it. */
  refreshShape(hash: string): void {
    const g = this.geometries.get(hash);
    if (!g || g.final) return;
    const sample = [...this.table.batches.values()].find((b) => b.geometryHash === hash)?.sample;
    if (!sample) return;
    const next = this.shapes.shapeFor(sample);
    if (!next.final) return;
    for (const e of this.entries.values())
      if (e.mesh.geometry === g.geometry) e.mesh.geometry = next.geometry;
    g.geometry.dispose();
    this.geometries.set(hash, { geometry: next.geometry, users: g.users, final: true });
    for (const e of this.entries.values())
      if (e.mesh.geometry === next.geometry) e.geometry = next.geometry;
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
      this.numbers.delete(entry.number);
      this.freeNumbers.push(entry.number);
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

  /** The part in a picked instance, from the numbers the picker read back. */
  partIdAt(batchNumber: number, instance: number): string | null {
    const key = this.numbers.get(batchNumber);
    return (key !== undefined && this.table.batches.get(key)?.ids[instance]) || null;
  }

  forEachMesh(fn: (mesh: InstancedMesh, batchNumber: number) => void): void {
    for (const e of this.entries.values()) fn(e.mesh, e.number);
  }

  get maxBatchNumber(): number {
    return this.nextNumber;
  }

  /** Shapes still showing their uncut stand-in while the worker builds the exact one. */
  get pendingShapes(): number {
    let n = 0;
    for (const g of this.geometries.values()) if (!g.final) n++;
    return n;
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
    const number = this.freeNumbers.pop() ?? this.nextNumber++;
    this.numbers.set(number, batch.key);
    return { number, mesh, generation: batch.generation, geometry, material };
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
    const shape = this.shapes.shapeFor(batch.sample);
    this.geometries.set(batch.geometryHash, {
      geometry: shape.geometry,
      users: 1,
      final: shape.final,
    });
    return shape.geometry;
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
      if (g.geometry === entry.mesh.geometry && --g.users === 0) {
        this.shapes.drop(k);
        this.geometries.delete(k);
      }
    for (const [k, m] of this.materials)
      if (m.material === entry.material && --m.users === 0) {
        m.material.dispose();
        this.materials.delete(k);
      }
  }
}
