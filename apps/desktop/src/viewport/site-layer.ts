import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Texture,
} from 'three';
import type { ImageDrawing, SiteDrawing } from './site-drawing';

const BOUNDARY = 0xd97706;
const BUILDABLE = 0x16a34a;
const UNDERLAY = 0x6b7280;
const CONTOUR = 0x8b5e34;
const SPOT = 0xb45309;
const NORTH = 0xdc2626;

/** The lot, the ground and the north arrow: plain lines and one surface, kept apart from the parts so they are never picked. */
export class SiteLayer {
  readonly group = new Group();
  private readonly owned: Array<{ dispose(): void }> = [];

  /** Set by the viewport: a picture that finishes loading needs a new frame. */
  onChange: (() => void) | null = null;
  private generation = 0;
  /** How many pictures of the current drawing have loaded and are showing. */
  loaded = 0;
  private readonly bitmaps = new Map<string, Promise<ImageBitmap | null>>();

  constructor() {
    this.group.name = 'site';
  }

  /** A picture lying on the ground, under the linework. It is decoded once per file and shown when it is ready. */
  private addImage(img: ImageDrawing): void {
    const w = img.width * img.scale;
    const h = img.height * img.scale;
    const g = new PlaneGeometry(w, h);
    g.translate(w / 2, h / 2, 0);
    const m = new MeshBasicMaterial({
      transparent: true,
      opacity: img.opacity,
      depthWrite: false,
      side: DoubleSide,
    });
    const mesh = new Mesh(g, m);
    mesh.position.set(img.x, img.y, 3);
    mesh.renderOrder = -1;
    mesh.frustumCulled = false;
    mesh.visible = false;
    this.group.add(mesh);
    this.owned.push(g, m);
    let bitmap = this.bitmaps.get(img.key);
    if (!bitmap) {
      bitmap = createImageBitmap(new Blob([img.bytes as BlobPart], { type: img.mime })).catch(
        () => null,
      );
      this.bitmaps.set(img.key, bitmap);
    }
    const mine = this.generation;
    void bitmap.then((bm) => {
      if (!bm || mine !== this.generation) return;
      const t = new Texture(bm);
      t.colorSpace = SRGBColorSpace;
      t.flipY = true;
      t.needsUpdate = true;
      m.map = t;
      m.needsUpdate = true;
      mesh.visible = true;
      this.owned.push(t);
      this.loaded++;
      this.onChange?.();
    });
  }

  /** `plan`: a top-down drawing, where a ground surface over everything would only hide it (contours and the lot still draw). */
  update(d: SiteDrawing, plan = false): void {
    this.clear();
    this.generation++;
    this.loaded = 0;
    const live = new Set(d.images.map((i) => i.key));
    for (const [key, bm] of this.bitmaps)
      if (!live.has(key)) {
        void bm.then((b) => b?.close());
        this.bitmaps.delete(key);
      }
    for (const img of d.images) this.addImage(img);
    const add = (o: { geometry: BufferGeometry; material: { dispose(): void } }): void => {
      this.owned.push(o.geometry, o.material);
    };
    if (d.terrain && !plan) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(d.terrain.positions, 3));
      g.setIndex(new BufferAttribute(d.terrain.indices, 1));
      g.computeVertexNormals();
      const m = new MeshLambertMaterial({
        color: new Color(0x9fb48a),
        side: DoubleSide,
        transparent: true,
        opacity: d.flatGround ? 0.25 : 0.55,
        depthWrite: false,
      });
      const mesh = new Mesh(g, m);
      mesh.renderOrder = -2;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      add({ geometry: g, material: m });
    }
    if (d.contours.length > 0) {
      const pos: number[] = [];
      for (let i = 0; i < d.contours.length; i += 5)
        pos.push(
          d.contours[i]!,
          d.contours[i + 1]!,
          d.contours[i + 4]! + 5,
          d.contours[i + 2]!,
          d.contours[i + 3]!,
          d.contours[i + 4]! + 5,
        );
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3));
      const m = new LineBasicMaterial({ color: CONTOUR });
      const lines = new LineSegments(g, m);
      lines.frustumCulled = false;
      this.group.add(lines);
      add({ geometry: g, material: m });
    }
    if (d.underlay.length > 0) {
      const pos: number[] = [];
      for (let i = 0; i < d.underlay.length; i += 4)
        pos.push(d.underlay[i]!, d.underlay[i + 1]!, 6, d.underlay[i + 2]!, d.underlay[i + 3]!, 6);
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3));
      const m = new LineBasicMaterial({
        color: UNDERLAY,
        transparent: true,
        opacity: 0.8,
        depthTest: false,
      });
      const lines = new LineSegments(g, m);
      lines.renderOrder = 9;
      lines.frustumCulled = false;
      this.group.add(lines);
      add({ geometry: g, material: m });
    }
    const ring = (pts: ReadonlyArray<{ x: number; y: number }>, color: number): void => {
      const g = new BufferGeometry();
      g.setAttribute(
        'position',
        new BufferAttribute(Float32Array.from(pts.flatMap((p) => [p.x, p.y, 8])), 3),
      );
      const m = new LineBasicMaterial({ color, depthTest: false, transparent: true });
      const loop = new LineLoop(g, m);
      loop.renderOrder = 10;
      loop.frustumCulled = false;
      this.group.add(loop);
      add({ geometry: g, material: m });
    };
    if (d.boundary) ring(d.boundary, BOUNDARY);
    for (const r of d.buildable) ring(r, BUILDABLE);
    if (d.spots.length > 0) {
      const pos: number[] = [];
      for (const p of d.spots)
        pos.push(
          p.x - 120,
          p.y,
          p.z,
          p.x + 120,
          p.y,
          p.z,
          p.x,
          p.y - 120,
          p.z,
          p.x,
          p.y + 120,
          p.z,
          p.x,
          p.y,
          p.z - 120,
          p.x,
          p.y,
          p.z + 120,
        );
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3));
      const m = new LineBasicMaterial({ color: SPOT, depthTest: false, transparent: true });
      const lines = new LineSegments(g, m);
      lines.renderOrder = 10;
      lines.frustumCulled = false;
      this.group.add(lines);
      add({ geometry: g, material: m });
    }
    if (d.north) {
      const { x, y, size, angle } = d.north;
      const rot = (px: number, py: number) => ({
        x: x + px * Math.cos(-angle) - py * Math.sin(-angle),
        y: y + px * Math.sin(-angle) + py * Math.cos(-angle),
      });
      // an arrow pointing north with a crossbar and a small N
      const pts: Array<[number, number]> = [
        [0, 0],
        [0, size],
        [0, size],
        [-size * 0.2, size * 0.7],
        [0, size],
        [size * 0.2, size * 0.7],
        [-size * 0.25, size * 1.15],
        [-size * 0.25, size * 1.4],
        [-size * 0.25, size * 1.4],
        [size * 0.25, size * 1.15],
        [size * 0.25, size * 1.15],
        [size * 0.25, size * 1.4],
      ];
      const g = new BufferGeometry();
      g.setAttribute(
        'position',
        new BufferAttribute(
          Float32Array.from(
            pts.flatMap(([a, b]) => {
              const r = rot(a, b);
              return [r.x, r.y, 10];
            }),
          ),
          3,
        ),
      );
      const m = new LineBasicMaterial({ color: NORTH, depthTest: false, transparent: true });
      const lines = new LineSegments(g, m);
      lines.renderOrder = 10;
      lines.frustumCulled = false;
      this.group.add(lines);
      add({ geometry: g, material: m });
    }
  }

  private clear(): void {
    for (const o of this.owned.splice(0)) o.dispose();
    this.group.clear();
  }

  dispose(): void {
    this.generation++;
    for (const bm of this.bitmaps.values()) void bm.then((b) => b?.close());
    this.bitmaps.clear();
    this.clear();
  }
}
