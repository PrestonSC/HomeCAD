import type { CatalogItem } from '@homecad/core';
import { buildPartMesh } from './build-part-mesh';
import type { MeshData } from './mesh';
import type { ResolvedPart } from './resolved-part';

type Lookup = (catalogItemId: string) => CatalogItem | undefined;

/** sRGB `#rrggbb` to the linear values glTF wants. */
function linear(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex) ?? /^#?([0-9a-f]{3})$/i.exec(hex);
  const h = m ? (m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!) : '808080';
  const ch = (i: number): number => {
    const s = parseInt(h.slice(i, i + 2), 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return [ch(0), ch(2), ch(4)];
}

/** UTF-8 bytes of a string (the domain packages have no `TextEncoder`). */
function utf8(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else
      out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

const pad4 = (n: number): number => (n + 3) & ~3;

export interface GltfStats {
  readonly parts: number;
  readonly meshes: number;
  readonly triangles: number;
  /** Parts left out: not drawn, or without a shape. */
  readonly skipped: number;
}

/**
 * A binary glTF 2.0 (`.glb`) of the parts. Parts with the same shape share one mesh, and each part is a node that places it
 * (instancing). The model is millimetres, Z up; a root node scales it to metres and turns it to glTF's Y up, so it opens at the right
 * size and the right way up in Blender and other viewers. Cuts that need the geometry engine (`ops`) are not applied.
 */
export function exportGlb(
  parts: readonly ResolvedPart[],
  lookup: Lookup,
): { bytes: Uint8Array; stats: GltfStats } {
  const meshes: MeshData[] = [];
  const meshIndex = new Map<string, number>();
  const materials: Array<{ color: string; roughness: number; metalness: number }> = [];
  const materialIndex = new Map<string, number>();
  const prim: Array<{ mesh: number; material: number }> = [];
  const primIndex = new Map<string, number>();
  const nodes: Array<{ matrix: number[]; mesh: number; name: string }> = [];
  let skipped = 0;
  let triangles = 0;

  for (const p of parts) {
    if (!p.drawn) {
      skipped++;
      continue;
    }
    let mi = meshIndex.get(p.geometryHash);
    if (mi === undefined) {
      const built = buildPartMesh(
        { catalogItemId: p.catalogItemId, dims: p.dims, ops: p.ops },
        lookup(p.catalogItemId),
      );
      if (!built) {
        skipped++;
        continue;
      }
      mi = meshes.push(built.mesh) - 1;
      meshIndex.set(p.geometryHash, mi);
    }
    const mk = `${p.color}/${p.roughness}/${p.metalness}`;
    let mat = materialIndex.get(mk);
    if (mat === undefined) {
      mat = materials.push({ color: p.color, roughness: p.roughness, metalness: p.metalness }) - 1;
      materialIndex.set(mk, mat);
    }
    const key = `${mi}/${mat}`;
    let pi = primIndex.get(key);
    if (pi === undefined) {
      pi = prim.push({ mesh: mi, material: mat }) - 1;
      primIndex.set(key, pi);
    }
    triangles += meshes[mi]!.indices.length / 3;
    nodes.push({ matrix: Array.from(p.worldTransform), mesh: pi, name: p.id });
  }

  // binary buffer: per mesh, positions, normals, indices
  const chunks: Uint8Array[] = [];
  const views: Array<{ byteOffset: number; byteLength: number; target: number }> = [];
  const accessors: Array<Record<string, unknown>> = [];
  let offset = 0;
  const addView = (data: Uint8Array, target: number): number => {
    const bytes = new Uint8Array(pad4(data.byteLength));
    bytes.set(data);
    chunks.push(bytes);
    views.push({ byteOffset: offset, byteLength: data.byteLength, target });
    offset += bytes.byteLength;
    return views.length - 1;
  };
  const meshAccessors = meshes.map((m) => {
    const pos = m.positions;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3)
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k]!, pos[i + k]!);
        max[k] = Math.max(max[k]!, pos[i + k]!);
      }
    const count = pos.length / 3;
    const a = accessors.length;
    accessors.push({
      bufferView: addView(new Uint8Array(pos.buffer, pos.byteOffset, pos.byteLength), 34962),
      componentType: 5126,
      count,
      type: 'VEC3',
      min,
      max,
    });
    accessors.push({
      bufferView: addView(
        new Uint8Array(m.normals.buffer, m.normals.byteOffset, m.normals.byteLength),
        34962,
      ),
      componentType: 5126,
      count,
      type: 'VEC3',
    });
    accessors.push({
      bufferView: addView(
        new Uint8Array(m.indices.buffer, m.indices.byteOffset, m.indices.byteLength),
        34963,
      ),
      componentType: 5125,
      count: m.indices.length,
      type: 'SCALAR',
    });
    return a;
  });

  const gltfMeshes = prim.map((pr, i) => ({
    name: `shape-${pr.mesh}`,
    primitives: [
      {
        attributes: { POSITION: meshAccessors[pr.mesh]!, NORMAL: meshAccessors[pr.mesh]! + 1 },
        indices: meshAccessors[pr.mesh]! + 2,
        material: pr.material,
      },
    ],
    extras: { index: i },
  }));
  const root = {
    name: 'HomeCAD',
    // millimetres to metres, and Z up to Y up (a quarter turn about x, so z becomes y and y becomes −z)
    scale: [0.001, 0.001, 0.001],
    rotation: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2],
    children: nodes.map((_, i) => i + 1),
  };
  const json = {
    asset: { version: '2.0', generator: 'HomeCAD' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [root, ...nodes.map((n) => ({ name: n.name, mesh: n.mesh, matrix: n.matrix }))],
    meshes: gltfMeshes,
    materials: materials.map((m) => {
      const c = linear(m.color);
      return {
        pbrMetallicRoughness: {
          baseColorFactor: [c[0], c[1], c[2], 1],
          roughnessFactor: m.roughness,
          metallicFactor: m.metalness,
        },
      };
    }),
    accessors,
    bufferViews: views.map((v) => ({ buffer: 0, ...v })),
    buffers: [{ byteLength: offset }],
  };
  let jsonBytes = utf8(JSON.stringify(json));
  const jsonPadded = new Uint8Array(pad4(jsonBytes.byteLength)).fill(0x20);
  jsonPadded.set(jsonBytes);
  jsonBytes = jsonPadded;
  const total = 12 + 8 + jsonBytes.byteLength + 8 + offset;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // 'glTF'
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonBytes.byteLength, true);
  dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
  out.set(jsonBytes, 20);
  let at = 20 + jsonBytes.byteLength;
  dv.setUint32(at, offset, true);
  dv.setUint32(at + 4, 0x004e4942, true); // 'BIN'
  at += 8;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return { bytes: out, stats: { parts: nodes.length, meshes: meshes.length, triangles, skipped } };
}

/**
 * Binary STL of the parts in world space, millimetres, Z up (what a slicer or a CAD program expects). STL has no colours,
 * instances or units: every triangle is written out.
 */
export function exportStl(
  parts: readonly ResolvedPart[],
  lookup: Lookup,
): { bytes: Uint8Array; triangles: number } {
  const cache = new Map<string, MeshData | null>();
  const tris: Array<[number[], number[], number[]]> = [];
  for (const p of parts) {
    if (!p.drawn) continue;
    let mesh = cache.get(p.geometryHash);
    if (mesh === undefined) {
      mesh =
        buildPartMesh(
          { catalogItemId: p.catalogItemId, dims: p.dims, ops: p.ops },
          lookup(p.catalogItemId),
        )?.mesh ?? null;
      cache.set(p.geometryHash, mesh);
    }
    if (!mesh) continue;
    const m = p.worldTransform;
    const at = (i: number): number[] => {
      const x = mesh!.positions[i * 3]!,
        y = mesh!.positions[i * 3 + 1]!,
        z = mesh!.positions[i * 3 + 2]!;
      return [
        m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
        m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
        m[2]! * x + m[6]! * y + m[10]! * z + m[14]!,
      ];
    };
    for (let i = 0; i + 2 < mesh.indices.length; i += 3)
      tris.push([at(mesh.indices[i]!), at(mesh.indices[i + 1]!), at(mesh.indices[i + 2]!)]);
  }
  const out = new Uint8Array(84 + tris.length * 50);
  const dv = new DataView(out.buffer);
  out.set(utf8('HomeCAD binary STL, millimetres, Z up').subarray(0, 80), 0);
  dv.setUint32(80, tris.length, true);
  let o = 84;
  for (const [a, b, c] of tris) {
    const ux = b[0]! - a[0]!,
      uy = b[1]! - a[1]!,
      uz = b[2]! - a[2]!;
    const vx = c[0]! - a[0]!,
      vy = c[1]! - a[1]!,
      vz = c[2]! - a[2]!;
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    for (const v of [nx, ny, nz, ...a, ...b, ...c]) {
      dv.setFloat32(o, v, true);
      o += 4;
    }
    o += 2; // attribute byte count
  }
  return { bytes: out, triangles: tris.length };
}
