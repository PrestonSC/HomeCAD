import type { Box3, ResolvedPart } from './resolved-part';

/** All parts that share one mesh and one look: drawn as a single instanced draw call. */
export interface Batch {
  readonly key: string;
  readonly geometryHash: string;
  readonly localBounds: Box3;
  /** One of the parts in the batch: enough to build the shape they share. */
  readonly sample: ResolvedPart;
  readonly color: string;
  readonly roughness: number;
  readonly metalness: number;
  /** Number of live instances. */
  count: number;
  /** Instance slots allocated; `matrices` holds `capacity × 16` floats. */
  capacity: number;
  /** Column-major world matrices, one per slot, for the first `count` slots. */
  matrices: Float32Array;
  /** `ids[i]` is the part in slot `i`: the picking side table. */
  ids: string[];
  /** Incremented whenever `matrices` is replaced by a bigger buffer. */
  generation: number;
  /** Slots `[dirtyStart, dirtyEnd)` changed since `clearDirty()`; `dirtyEnd <= dirtyStart` means none. */
  dirtyStart: number;
  dirtyEnd: number;
}

export interface SyncStats {
  added: number;
  removed: number;
  /** Same batch, new position. */
  moved: number;
  /** Changed batch (new size, cuts or material). */
  rebatched: number;
  unchanged: number;
  createdBatches: number;
  removedBatches: number;
  reallocatedBatches: number;
  /** Matrices written to GPU-bound buffers: the work an update actually costs. */
  matricesWritten: number;
}

interface Slot {
  batch: Batch;
  index: number;
  part: ResolvedPart;
}

const MIN_CAPACITY = 16;
export const GROWTH = 1.5;

export const batchKeyOf = (p: ResolvedPart): string => `${p.geometryHash}|${p.materialKey}`;

function markDirty(b: Batch, index: number): void {
  if (b.dirtyEnd <= b.dirtyStart) {
    b.dirtyStart = index;
    b.dirtyEnd = index + 1;
  } else {
    b.dirtyStart = Math.min(b.dirtyStart, index);
    b.dirtyEnd = Math.max(b.dirtyEnd, index + 1);
  }
}

/**
 * Keeps the parts grouped into instanced batches and brings them up to date from a new list of parts by diffing, not
 * rebuilding: only added, removed and moved parts touch the buffers, removals fill the hole with the last instance, and a
 * buffer grows by 1.5× only when it is full. Pure data (no three.js), so it is tested with plain arrays.
 */
export class BatchTable {
  private readonly batchesByKey = new Map<string, Batch>();
  private readonly slots = new Map<string, Slot>();

  get batches(): ReadonlyMap<string, Batch> {
    return this.batchesByKey;
  }

  get partCount(): number {
    return this.slots.size;
  }

  /** Where a part lives, for picking and highlighting. */
  locate(id: string): { batch: Batch; index: number } | undefined {
    const s = this.slots.get(id);
    return s && { batch: s.batch, index: s.index };
  }

  /** Brings the table in line with `parts` and says how much work that took. */
  sync(parts: readonly ResolvedPart[]): SyncStats {
    const stats: SyncStats = {
      added: 0,
      removed: 0,
      moved: 0,
      rebatched: 0,
      unchanged: 0,
      createdBatches: 0,
      removedBatches: 0,
      reallocatedBatches: 0,
      matricesWritten: 0,
    };
    const seen = new Set<string>();
    const emptied = new Set<Batch>();
    const reallocated = new Set<Batch>();

    for (const part of parts) {
      seen.add(part.id);
      const slot = this.slots.get(part.id);
      if (!slot) {
        this.insert(part, stats, reallocated);
        stats.added++;
        continue;
      }
      if (slot.part === part) {
        stats.unchanged++;
        continue;
      }
      if (slot.batch.key === batchKeyOf(part)) {
        slot.part = part;
        if (this.writeMatrix(slot.batch, slot.index, part)) {
          stats.moved++;
          stats.matricesWritten++;
        } else stats.unchanged++;
        continue;
      }
      this.detach(slot, emptied, stats);
      this.insert(part, stats, reallocated);
      stats.rebatched++;
    }

    if (this.slots.size !== seen.size) {
      const stale: Slot[] = [];
      for (const [id, slot] of this.slots) if (!seen.has(id)) stale.push(slot);
      // highest slot first: removing the tail needs no copying, and a hole is only ever filled by a part that stays
      stale.sort((a, b) => b.index - a.index);
      for (const slot of stale) {
        this.detach(slot, emptied, stats);
        stats.removed++;
      }
    }

    for (const b of emptied) {
      if (b.count === 0 && this.batchesByKey.get(b.key) === b) {
        this.batchesByKey.delete(b.key);
        stats.removedBatches++;
      }
    }
    stats.reallocatedBatches = reallocated.size;
    return stats;
  }

  clearDirty(batch: Batch): void {
    batch.dirtyStart = 0;
    batch.dirtyEnd = 0;
  }

  // ───────────────────────────── internals ─────────────────────────────

  private insert(part: ResolvedPart, stats: SyncStats, reallocated: Set<Batch>): void {
    const key = batchKeyOf(part);
    let b = this.batchesByKey.get(key);
    if (!b) {
      b = {
        key,
        geometryHash: part.geometryHash,
        localBounds: part.localBounds,
        sample: part,
        color: part.color,
        roughness: part.roughness,
        metalness: part.metalness,
        count: 0,
        capacity: MIN_CAPACITY,
        matrices: new Float32Array(MIN_CAPACITY * 16),
        ids: [],
        generation: 0,
        dirtyStart: 0,
        dirtyEnd: 0,
      };
      this.batchesByKey.set(key, b);
      stats.createdBatches++;
    }
    if (b.count === b.capacity) {
      const capacity = Math.ceil(b.capacity * GROWTH);
      const next = new Float32Array(capacity * 16);
      next.set(b.matrices.subarray(0, b.count * 16));
      b.matrices = next;
      b.capacity = capacity;
      b.generation++;
      // the whole buffer is new, so all of it must be uploaded
      b.dirtyStart = 0;
      b.dirtyEnd = b.count;
      reallocated.add(b);
    }
    const index = b.count++;
    b.ids[index] = part.id;
    this.writeMatrix(b, index, part, true);
    stats.matricesWritten++;
    this.slots.set(part.id, { batch: b, index, part });
  }

  /** Removes a part's slot by moving the batch's last instance into the hole. */
  private detach(slot: Slot, emptied: Set<Batch>, stats: SyncStats): void {
    const { batch: b, index } = slot;
    const last = b.count - 1;
    if (index !== last) {
      b.matrices.copyWithin(index * 16, last * 16, last * 16 + 16);
      const movedId = b.ids[last]!;
      b.ids[index] = movedId;
      this.slots.get(movedId)!.index = index;
      markDirty(b, index);
      stats.matricesWritten++;
    }
    b.ids.length = last;
    b.count = last;
    this.slots.delete(slot.part.id);
    if (b.dirtyEnd > b.count) b.dirtyEnd = b.count;
    if (b.count === 0) emptied.add(b);
  }

  private writeMatrix(b: Batch, index: number, part: ResolvedPart, force = false): boolean {
    const m = part.worldTransform;
    const o = index * 16;
    let changed = force;
    for (let i = 0; i < 16; i++) {
      const v = Math.fround(m[i]!);
      if (!changed && b.matrices[o + i] !== v) changed = true;
    }
    if (!changed) return false;
    for (let i = 0; i < 16; i++) b.matrices[o + i] = m[i]!;
    markDirty(b, index);
    return true;
  }
}
