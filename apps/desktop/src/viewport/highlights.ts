import type { BatchTable } from '@homecad/geometry';
import {
  BoxGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  type BufferGeometry,
} from 'three';

/** More than this many outlines would cost more than they tell; the rest are still selected, just not outlined. */
export const MAX_OUTLINES = 4000;

const SELECTED = 0x2f6bff;
const HOVER = 0xffb020;

/** Outlines around selected parts (blue) and the part under the cursor (amber), drawn over everything so they are never hidden. */
export class Highlights {
  readonly group = new Group();
  private readonly selectedMaterial = new LineBasicMaterial({
    color: SELECTED,
    depthTest: false,
    transparent: true,
  });
  private readonly hoverMaterial = new LineBasicMaterial({
    color: HOVER,
    depthTest: false,
    transparent: true,
  });
  private readonly edges = new Map<string, EdgesGeometry>();
  private shown: LineSegments[] = [];

  constructor() {
    this.group.name = 'highlights';
    this.group.renderOrder = 10;
  }

  /** Number of outlines currently drawn (for tests and the status line). */
  get count(): number {
    return this.shown.length;
  }

  update(table: BatchTable, selected: ReadonlySet<string>, hover: ReadonlySet<string>): void {
    for (const l of this.shown) this.group.remove(l);
    this.shown = [];
    let n = 0;
    const add = (id: string, material: LineBasicMaterial): void => {
      const at = table.locate(id);
      if (!at || n >= MAX_OUTLINES) return;
      const line = new LineSegments(
        this.edgesFor(at.batch.geometryHash, at.batch.localBounds),
        material,
      );
      line.matrixAutoUpdate = false;
      line.matrix.fromArray(at.batch.matrices, at.index * 16);
      line.matrixWorldNeedsUpdate = true;
      line.renderOrder = 10;
      line.frustumCulled = false;
      this.group.add(line);
      this.shown.push(line);
      n++;
    };
    for (const id of selected) add(id, this.selectedMaterial);
    for (const id of hover) if (!selected.has(id)) add(id, this.hoverMaterial);
  }

  private edgesFor(
    hash: string,
    b: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } },
  ): BufferGeometry {
    let g = this.edges.get(hash);
    if (!g) {
      const box = new BoxGeometry(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
      box.translate((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
      g = new EdgesGeometry(box);
      box.dispose();
      this.edges.set(hash, g);
    }
    return g;
  }

  dispose(): void {
    for (const l of this.shown) this.group.remove(l);
    this.shown = [];
    for (const g of this.edges.values()) g.dispose();
    this.edges.clear();
    this.selectedMaterial.dispose();
    this.hoverMaterial.dispose();
  }
}
