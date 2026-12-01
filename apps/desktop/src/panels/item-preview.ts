import { buildModel, hasModel, paletteFrom } from '@homecad/assemblies';
import {
  quatRotate,
  type CatalogItem,
  type PartDims,
  type Transform,
  type Vec3,
} from '@homecad/core';
import { buildPartMesh } from '@homecad/geometry';

export interface PreviewTri {
  readonly a: Vec3;
  readonly b: Vec3;
  readonly c: Vec3;
  readonly color: string;
}

type Lookup = (id: string) => CatalogItem | undefined;

interface Piece {
  readonly catalogItemId: string;
  readonly dims: PartDims;
  readonly transform: Transform;
  readonly color?: string | undefined;
}

/** A picture's worth of pieces for an item: a model's many parts, or the one solid the catalog describes. Empty for things with no shape (paint, concrete by the yard). */
export function previewPieces(item: CatalogItem): Piece[] {
  const at: Transform = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
  const base = item.appearance?.color;
  if (item.kind === 'unit' && item.unit) {
    const s = item.unit.size;
    if (hasModel(item.unit.model)) {
      const palette = paletteFrom(base ?? '#b0b0b0', (item.appearance?.metalness ?? 0) > 0.15);
      return buildModel(item.unit.model!, { w: s.x, d: s.y, h: s.z }, palette).map((p) => ({
        catalogItemId: p.catalogItemId,
        dims: p.dims,
        transform: p.transform,
        color: p.finish?.[0]?.color,
      }));
    }
    return [{ catalogItemId: item.id, dims: { kind: 'unit' }, transform: at, color: base }];
  }
  if (item.kind === 'linear') {
    const v = item.variants.find((x) => x.default) ?? item.variants[0];
    const length = Math.min(Math.max(v?.length ?? 1200, 200), 2400);
    return [
      { catalogItemId: item.id, dims: { kind: 'linear', length }, transform: at, color: base },
    ];
  }
  if (item.kind === 'sheet' && item.sheet) {
    const w = Math.min(item.sheet.width, 1220);
    const l = Math.min(item.sheet.length, 2440);
    return [
      {
        catalogItemId: item.id,
        dims: {
          kind: 'sheet',
          outline: {
            outer: [
              { x: 0, y: 0 },
              { x: w, y: 0 },
              { x: w, y: l },
              { x: 0, y: l },
            ],
          },
        } as PartDims,
        transform: at,
        color: base,
      },
    ];
  }
  return [];
}

/** Every triangle of an item's pieces in one frame, with its colour (the piece's own, else the catalog's). */
export function previewTriangles(item: CatalogItem, lookup: Lookup, cap = 60_000): PreviewTri[] {
  const out: PreviewTri[] = [];
  for (const p of previewPieces(item)) {
    const owner = lookup(p.catalogItemId);
    const built = buildPartMesh({ catalogItemId: p.catalogItemId, dims: p.dims, ops: [] }, owner);
    if (!built) continue;
    const color = p.color ?? owner?.appearance?.color ?? item.appearance?.color ?? '#b0b0b0';
    const { positions, indices } = built.mesh;
    const pt = (i: number): Vec3 => {
      const v = quatRotate(p.transform.rotation, {
        x: positions[i * 3]!,
        y: positions[i * 3 + 1]!,
        z: positions[i * 3 + 2]!,
      });
      return {
        x: v.x + p.transform.position.x,
        y: v.y + p.transform.position.y,
        z: v.z + p.transform.position.z,
      };
    };
    for (let t = 0; t < indices.length && out.length < cap; t += 3)
      out.push({ a: pt(indices[t]!), b: pt(indices[t + 1]!), c: pt(indices[t + 2]!), color });
  }
  return out;
}

const hex = (c: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(c);
  const n = m ? parseInt(m[1]!, 16) : 0xb0b0b0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export interface ProjectedTri {
  readonly pts: [number, number, number, number, number, number];
  readonly fill: string;
  readonly depth: number;
}

/**
 * The triangles seen from a point on a sphere round them (yaw about z, pitch above the horizon), fitted into `size` pixels, back to
 * front, each shaded by how squarely it faces the light. A painter's-algorithm picture: enough to see what a thing is.
 */
export function projectPreview(
  tris: readonly PreviewTri[],
  yaw: number,
  pitch: number,
  size: number,
  margin = 10,
): ProjectedTri[] {
  if (tris.length === 0) return [];
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  // z up: turn about z, then tip toward the viewer; screen x right, screen y down; depth grows away
  const rot = (v: Vec3): { x: number; y: number; d: number } => {
    const x1 = v.x * cy - v.y * sy;
    const y1 = v.x * sy + v.y * cy;
    return { x: x1, y: -(v.z * cp - y1 * sp), d: y1 * cp + v.z * sp };
  };
  const proj = tris.map((t) => ({ a: rot(t.a), b: rot(t.b), c: rot(t.c), t }));
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of proj)
    for (const q of [p.a, p.b, p.c]) {
      minX = Math.min(minX, q.x);
      maxX = Math.max(maxX, q.x);
      minY = Math.min(minY, q.y);
      maxY = Math.max(maxY, q.y);
    }
  const scale = (size - 2 * margin) / Math.max(1e-6, maxX - minX, maxY - minY);
  const ox = (size - (maxX - minX) * scale) / 2 - minX * scale;
  const oy = (size - (maxY - minY) * scale) / 2 - minY * scale;
  const light = { x: -0.4, y: -0.5, z: 0.75 };
  const ll = Math.hypot(light.x, light.y, light.z);
  return proj
    .map(({ a, b, c, t }): ProjectedTri => {
      const u = { x: t.b.x - t.a.x, y: t.b.y - t.a.y, z: t.b.z - t.a.z };
      const v = { x: t.c.x - t.a.x, y: t.c.y - t.a.y, z: t.c.z - t.a.z };
      let n = { x: u.y * v.z - u.z * v.y, y: u.z * v.x - u.x * v.z, z: u.x * v.y - u.y * v.x };
      const nl = Math.hypot(n.x, n.y, n.z) || 1;
      n = { x: n.x / nl, y: n.y / nl, z: n.z / nl };
      const lambert = Math.abs((n.x * light.x + n.y * light.y + n.z * light.z) / ll);
      const k = 0.45 + 0.55 * lambert;
      const [r, g, bl] = hex(t.color);
      return {
        pts: [
          a.x * scale + ox,
          a.y * scale + oy,
          b.x * scale + ox,
          b.y * scale + oy,
          c.x * scale + ox,
          c.y * scale + oy,
        ],
        fill: `rgb(${Math.min(255, Math.round(r * k))},${Math.min(255, Math.round(g * k))},${Math.min(255, Math.round(bl * k))})`,
        depth: (a.d + b.d + c.d) / 3,
      };
    })
    .sort((p, q) => q.depth - p.depth);
}
