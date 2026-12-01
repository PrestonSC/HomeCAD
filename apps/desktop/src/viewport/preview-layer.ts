import type { Preview } from '../tools/tool';
import {
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';

const PREVIEW = 0xffa31a;
const SNAP = 0x16a34a;
const GUIDE = 0x7c3aed;

/** Edges of a box under a column-major matrix, as 12 line segments (24 points) pushed onto `out`. */
export function boxEdges(
  m: readonly number[],
  min: { x: number; y: number; z: number },
  max: { x: number; y: number; z: number },
  out: number[],
): void {
  const c: Array<[number, number, number]> = [];
  for (const x of [min.x, max.x])
    for (const y of [min.y, max.y])
      for (const z of [min.z, max.z])
        c.push([
          m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
          m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
          m[2]! * x + m[6]! * y + m[10]! * z + m[14]!,
        ]);
  // corner index = 4·ix + 2·iy + iz; an edge joins corners differing in one bit
  for (let i = 0; i < 8; i++)
    for (const bit of [1, 2, 4]) if (!(i & bit)) out.push(...c[i]!, ...c[i | bit]!);
}

/** A small cross, so a point is visible whatever the view. */
export function cross(p: { x: number; y: number; z: number }, size: number, out: number[]): void {
  out.push(
    p.x - size,
    p.y,
    p.z,
    p.x + size,
    p.y,
    p.z,
    p.x,
    p.y - size,
    p.z,
    p.x,
    p.y + size,
    p.z,
    p.x,
    p.y,
    p.z - size,
    p.x,
    p.y,
    p.z + size,
  );
}

/**
 * What the active tool is about to do (ghost boxes, rubber-band lines, marked points), the snap marker and the inference
 * guide. All plain lines drawn over the scene; rewritten whenever something changes.
 */
export class PreviewLayer {
  readonly group = new Group();
  private readonly layers: Array<{ lines: LineSegments; geometry: BufferGeometry }> = [];
  /** The see-through tubes of proposed pipes. */
  private readonly tubes = new Group();
  private readonly tubeParts: Array<{ geometry: BufferGeometry; material: MeshBasicMaterial }> = [];

  constructor() {
    this.group.name = 'preview';
    this.group.add(this.tubes);
    for (const color of [PREVIEW, SNAP, GUIDE]) {
      const geometry = new BufferGeometry();
      const lines = new LineSegments(
        geometry,
        new LineBasicMaterial({ color, depthTest: false, transparent: true }),
      );
      lines.frustumCulled = false;
      lines.renderOrder = 20;
      this.group.add(lines);
      this.layers.push({ lines, geometry });
    }
  }

  /** `markerSize` is in mm: about a hundredth of the distance to the camera keeps crosses the same size on screen. */
  update(
    preview: Preview | null,
    snap: {
      point: { x: number; y: number; z: number };
      guide?: readonly [{ x: number; y: number; z: number }, { x: number; y: number; z: number }];
    } | null,
    markerSize: number,
  ): void {
    const main: number[] = [];
    for (const b of preview?.boxes ?? []) boxEdges(b.matrix, b.min, b.max, main);
    for (const [a, b] of preview?.lines ?? []) main.push(a.x, a.y, a.z, b.x, b.y, b.z);
    for (const p of preview?.markers ?? []) cross(p, markerSize, main);
    const snapPts: number[] = [];
    if (snap) cross(snap.point, markerSize * 1.5, snapPts);
    const guide: number[] = [];
    if (snap?.guide)
      guide.push(
        snap.guide[0].x,
        snap.guide[0].y,
        snap.guide[0].z,
        snap.guide[1].x,
        snap.guide[1].y,
        snap.guide[1].z,
      );
    this.setTubes(preview?.pipes ?? []);
    [main, snapPts, guide].forEach((pts, i) => {
      const { geometry } = this.layers[i]!;
      geometry.setAttribute('position', new BufferAttribute(Float32Array.from(pts), 3));
      geometry.computeBoundingSphere();
    });
  }

  private setTubes(pipes: NonNullable<Preview['pipes']>): void {
    for (const t of this.tubeParts) {
      t.geometry.dispose();
      t.material.dispose();
    }
    this.tubeParts.length = 0;
    this.tubes.clear();
    const up = new Vector3(0, 1, 0);
    for (const pipe of pipes) {
      const material = new MeshBasicMaterial({
        color: pipe.color,
        transparent: true,
        opacity: 0.45,
        side: DoubleSide,
        depthWrite: false,
      });
      const add = (geometry: BufferGeometry, place: (m: Mesh) => void): void => {
        const mesh = new Mesh(geometry, material);
        place(mesh);
        mesh.renderOrder = 19;
        this.tubes.add(mesh);
        this.tubeParts.push({ geometry, material });
      };
      pipe.points.forEach((p, i) => {
        // a ball at each bend keeps the corners closed
        add(new SphereGeometry(pipe.radius, 12, 8), (m) => m.position.set(p.x, p.y, p.z));
        const q = pipe.points[i + 1];
        if (!q) return;
        const a = new Vector3(p.x, p.y, p.z);
        const b = new Vector3(q.x, q.y, q.z);
        const len = a.distanceTo(b);
        if (len < 1) return;
        add(new CylinderGeometry(pipe.radius, pipe.radius, len, 12, 1, true), (m) => {
          m.position.copy(a).add(b).multiplyScalar(0.5);
          m.quaternion.copy(new Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()));
        });
      });
    }
  }

  clear(): void {
    this.update(null, null, 1);
  }

  dispose(): void {
    this.setTubes([]);
    for (const { lines, geometry } of this.layers) {
      geometry.dispose();
      (lines.material as LineBasicMaterial).dispose();
    }
  }
}
