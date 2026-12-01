import { BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments } from 'three';

const SKETCH = 0x2563eb;

/** The project's sketches as plain lines over the floor, never picked. */
export class SketchLayer {
  readonly group = new Group();
  private lines: LineSegments | null = null;
  /** How many line segments are showing. */
  count = 0;

  constructor() {
    this.group.name = 'sketch';
  }

  update(segments: readonly number[]): void {
    if (this.lines) {
      this.group.remove(this.lines);
      this.lines.geometry.dispose();
      (this.lines.material as LineBasicMaterial).dispose();
      this.lines = null;
    }
    this.count = segments.length / 6;
    if (segments.length === 0) return;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(segments), 3));
    const m = new LineBasicMaterial({ color: SKETCH, depthTest: false, transparent: true });
    this.lines = new LineSegments(g, m);
    this.lines.renderOrder = 4;
    this.lines.frustumCulled = false;
    this.group.add(this.lines);
  }

  dispose(): void {
    this.update([]);
  }
}
