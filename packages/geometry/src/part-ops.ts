import type { PartDims, PartOp, Vec3 } from '@homecad/core';
import type { ManifoldToplevel, Manifold } from 'manifold-3d/manifold';
import type { PartMesh } from './build-part-mesh';
import type { Box3 } from './resolved-part';
import {
  extrude,
  faceAreas,
  featureEdges,
  MeshBuilder,
  meshBounds,
  meshVolume,
  type MeshData,
} from './mesh';
import { circleRing, type Polygon } from './polygon';

/** The WebAssembly module, loaded by the caller (in a worker). Keeping the loading out of here keeps this package pure. */
export type Wasm = ManifoldToplevel;

export interface ApplyResult {
  readonly part: PartMesh;
  /** Ops that were applied. */
  readonly applied: number;
  /** Ops this builder cannot apply (yet), with the reason. The base solid is returned for those. */
  readonly skipped: ReadonlyArray<{ readonly op: PartOp; readonly reason: string }>;
}

const EPS = 1; // mm: tool solids stick out this far beyond the part so no sliver of a coplanar face is left behind

// ───────────────────────────── MeshData ⇄ Manifold ─────────────────────────────

/** Welds the per-face vertices of a mesh (to 1 µm) and hands it to manifold. */
export function toManifold(wasm: Wasm, m: MeshData): Manifold {
  const index = new Map<string, number>();
  const verts: number[] = [];
  const remap = new Uint32Array(m.positions.length / 3);
  for (let i = 0; i < remap.length; i++) {
    const x = m.positions[i * 3]!;
    const y = m.positions[i * 3 + 1]!;
    const z = m.positions[i * 3 + 2]!;
    const key = `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
    let at = index.get(key);
    if (at === undefined) {
      at = verts.length / 3;
      index.set(key, at);
      verts.push(x, y, z);
    }
    remap[i] = at;
  }
  const tri = new Uint32Array(m.indices.length);
  for (let i = 0; i < tri.length; i++) tri[i] = remap[m.indices[i]!]!;
  const mesh = new wasm.Mesh({
    numProp: 3,
    vertProperties: Float32Array.from(verts),
    triVerts: tri,
  });
  return wasm.Manifold.ofMesh(mesh);
}

/** Manifold's triangles back to a `MeshData` with a flat normal per triangle. */
export function fromManifold(solid: Manifold): MeshData {
  const mesh = solid.getMesh();
  const b = new MeshBuilder();
  const v = mesh.vertProperties;
  const np = mesh.numProp;
  const p = (i: number): Vec3 => ({ x: v[i * np]!, y: v[i * np + 1]!, z: v[i * np + 2]! });
  for (let t = 0; t < mesh.triVerts.length; t += 3)
    b.triangle(p(mesh.triVerts[t]!), p(mesh.triVerts[t + 1]!), p(mesh.triVerts[t + 2]!));
  return b.build();
}

// ───────────────────────────── tool solids ─────────────────────────────

function boxTool(
  wasm: Wasm,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): Manifold {
  return wasm.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
}

/** An extruded polygon as a manifold: the shape in two axes, extruded between `w0` and `w1` along the third. */
function prismTool(
  wasm: Wasm,
  poly: Polygon,
  w0: number,
  w1: number,
  map: (u: number, v: number, w: number) => Vec3,
): Manifold {
  const b = new MeshBuilder();
  extrude(b, poly, w1 - w0, (u, v, w) => map(u, v, w + w0));
  return toManifold(wasm, b.build());
}

const rotZ = (n: Vec3, a: number): Vec3 => ({
  x: n.x * Math.cos(a) - n.y * Math.sin(a),
  y: n.x * Math.sin(a) + n.y * Math.cos(a),
  z: n.z,
});
const rotY = (n: Vec3, a: number): Vec3 => ({
  x: n.x * Math.cos(a) + n.z * Math.sin(a),
  y: n.y,
  z: -n.x * Math.sin(a) + n.z * Math.cos(a),
});

/** Keeps the side of the plane the normal points *away* from. */
function cutAway(solid: Manifold, normal: Vec3, offset: number): Manifold {
  return solid.trimByPlane([-normal.x, -normal.y, -normal.z], -offset);
}

/**
 * An end cut: the plane's normal is the end's outward direction turned by the angles; the plane passes through the corner of
 * the end face that sticks out least, so the board keeps its length at the long point and only the wedge is removed.
 */
function endCut(
  solid: Manifold,
  box: Box3,
  end: 'start' | 'end',
  miter: number,
  bevel: number,
): Manifold {
  const x = end === 'start' ? box.min.x : box.max.x;
  const n0: Vec3 = { x: end === 'start' ? -1 : 1, y: 0, z: 0 };
  const n = rotY(rotZ(n0, miter), bevel);
  let offset = Infinity;
  for (const y of [box.min.y, box.max.y])
    for (const z of [box.min.z, box.max.z]) offset = Math.min(offset, n.x * x + n.y * y + n.z * z);
  return cutAway(solid, n, offset);
}

const FACE_NORMAL = {
  top: [0, 0, 1],
  bottom: [0, 0, -1],
  right: [0, 1, 0],
  left: [0, -1, 0],
  end: [1, 0, 0],
  start: [-1, 0, 0],
} as const;

/** A box for a notch, dado or rabbet: `depth` into the part from `face`, `width` long starting `at` along the chosen axis, spanning the rest. */
function slotTool(
  wasm: Wasm,
  box: Box3,
  face: keyof typeof FACE_NORMAL,
  at: number,
  width: number,
  depth: number,
  along: 'length' | 'width',
): Manifold {
  const lo = { x: box.min.x - EPS, y: box.min.y - EPS, z: box.min.z - EPS };
  const hi = { x: box.max.x + EPS, y: box.max.y + EPS, z: box.max.z + EPS };
  const [nx, ny, nz] = FACE_NORMAL[face];
  // the depth axis is the face normal's
  if (nz !== 0) {
    const z0 = nz > 0 ? box.max.z - depth : box.min.z - EPS;
    const z1 = nz > 0 ? box.max.z + EPS : box.min.z + depth;
    return along === 'length'
      ? boxTool(wasm, box.min.x + at, lo.y, z0, box.min.x + at + width, hi.y, z1)
      : boxTool(wasm, lo.x, box.min.y + at, z0, hi.x, box.min.y + at + width, z1);
  }
  if (ny !== 0) {
    const y0 = ny > 0 ? box.max.y - depth : box.min.y - EPS;
    const y1 = ny > 0 ? box.max.y + EPS : box.min.y + depth;
    return along === 'length'
      ? boxTool(wasm, box.min.x + at, y0, lo.z, box.min.x + at + width, y1, hi.z)
      : boxTool(wasm, lo.x, y0, box.min.z + at, hi.x, y1, box.min.z + at + width);
  }
  const x0 = nx > 0 ? box.max.x - depth : box.min.x - EPS;
  const x1 = nx > 0 ? box.max.x + EPS : box.min.x + depth;
  return boxTool(wasm, x0, box.min.y + at, lo.z, x1, box.min.y + at + width, hi.z);
}

function holeTool(
  wasm: Wasm,
  box: Box3,
  op: Extract<PartOp, { op: 'hole' }>,
  tol: number,
): Manifold {
  const ring: Polygon = {
    outer: circleRing(
      { x: op.center.x, y: op.center.y },
      op.diameter / 2,
      Math.min(tol, op.diameter * 0.01),
    ),
  };
  const [nx, ny, nz] = FACE_NORMAL[op.face];
  const through = (lo: number, hi: number): number => hi - lo + 2 * EPS;
  // the 2D centre is measured from the start of the part along its length, and from the centre line across it
  if (nz !== 0) {
    const d = op.depth ?? through(box.min.z, box.max.z);
    const z0 = nz > 0 ? box.max.z - d : box.min.z - EPS;
    const z1 = nz > 0 ? box.max.z + EPS : box.min.z + d;
    return prismTool(wasm, shift(ring, box.min.x, 0), z0, z1, (u, v, w) => ({ x: u, y: v, z: w }));
  }
  if (ny !== 0) {
    const d = op.depth ?? through(box.min.y, box.max.y);
    const y0 = ny > 0 ? box.max.y - d : box.min.y - EPS;
    const y1 = ny > 0 ? box.max.y + EPS : box.min.y + d;
    // shape in (z, x), depth along y: an even permutation of the axes, so the solid is not turned inside out
    const around = circleRing(
      { x: op.center.y, y: box.min.x + op.center.x },
      op.diameter / 2,
      Math.min(tol, op.diameter * 0.01),
    );
    return prismTool(wasm, { outer: around }, y0, y1, (u, v, w) => ({ x: v, y: w, z: u }));
  }
  const d = op.depth ?? through(box.min.x, box.max.x);
  const x0 = nx > 0 ? box.max.x - d : box.min.x - EPS;
  const x1 = nx > 0 ? box.max.x + EPS : box.min.x + d;
  return prismTool(wasm, ring, x0, x1, (u, v, w) => ({ x: w, y: u, z: v }));
}

const shift = (poly: Polygon, dx: number, dy: number): Polygon => ({
  outer: poly.outer.map((p) => ({ x: p.x + dx, y: p.y + dy })),
});

/** The triangle a rafter's birdsmouth removes: a plumb cut and a seat cut, taken out of the bottom edge across the full width. */
function birdsmouthTool(
  wasm: Wasm,
  box: Box3,
  op: Extract<PartOp, { op: 'birdsmouth' }>,
): Manifold | null {
  const theta = op.plumbAngle;
  if (!(theta > 1e-6 && theta < Math.PI / 2 - 1e-6)) return null;
  const zb = box.min.z;
  const px = box.min.x + op.at;
  // the plumb cut runs up into the board from the bottom edge; the seat cut meets it at a right angle and runs back out to the bottom edge
  const qx = px - op.seatDepth * Math.sin(theta);
  const qz = zb + op.seatDepth * Math.cos(theta);
  const run = (qz - zb) / Math.sin(theta);
  const rx = qx - run * Math.cos(theta);
  // shape coordinates are (z, x), depth along y
  const tri: Polygon = {
    outer: [
      { x: zb, y: px },
      { x: zb, y: rx },
      { x: qz, y: qx },
    ],
  };
  return prismTool(wasm, tri, box.min.y - EPS, box.max.y + EPS, (u, v, w) => ({
    x: v,
    y: w,
    z: u,
  }));
}

/** A triangle off one long edge, through the whole thickness: the notch of a cut stair stringer. */
function wedgeTool(wasm: Wasm, box: Box3, op: Extract<PartOp, { op: 'wedge' }>): Manifold | null {
  if (!(op.depth > 0) || Math.abs(op.to - op.from) < 1e-6) return null;
  const y = op.edge === 'y+' ? box.max.y : box.min.y;
  const inward = op.edge === 'y+' ? -1 : 1;
  const x0 = box.min.x;
  // the triangle is wound counter-clockwise whichever way round it is given
  const pts = [
    { x: x0 + op.from, y },
    { x: x0 + op.to, y },
    { x: x0 + op.apexAt, y: y + inward * op.depth },
  ];
  const area2 =
    (pts[1]!.x - pts[0]!.x) * (pts[2]!.y - pts[0]!.y) -
    (pts[1]!.y - pts[0]!.y) * (pts[2]!.x - pts[0]!.x);
  if (area2 < 0) pts.reverse();
  // stick out past the edge a little so the cut leaves no skin
  const grown = pts.map((q, i) => (i < 2 ? { x: q.x, y: q.y - inward * EPS } : q));
  return prismTool(wasm, { outer: grown }, box.min.z - EPS, box.max.z + EPS, (u, v, w) => ({
    x: u,
    y: v,
    z: w,
  }));
}

function taperTools(wasm: Wasm, box: Box3, op: Extract<PartOp, { op: 'taper' }>): Manifold[] {
  const x0 = box.min.x + op.from;
  const x1 = box.min.x + op.to;
  const big = Math.max(Math.abs(box.min.y), Math.abs(box.max.y)) + EPS;
  const tools: Manifold[] = [];
  for (const s of [1, -1]) {
    const pts = [
      { x: box.min.x - EPS, y: (s * op.startWidth) / 2 },
      { x: x0, y: (s * op.startWidth) / 2 },
      { x: x1, y: (s * op.endWidth) / 2 },
      { x: box.max.x + EPS, y: (s * op.endWidth) / 2 },
      { x: box.max.x + EPS, y: s * big },
      { x: box.min.x - EPS, y: s * big },
    ];
    tools.push(
      prismTool(wasm, { outer: pts }, box.min.z - EPS, box.max.z + EPS, (u, v, w) => ({
        x: u,
        y: v,
        z: w,
      })),
    );
  }
  return tools;
}

// ───────────────────────────── applying ops ─────────────────────────────

/**
 * Applies a part's cuts to its base solid with manifold and measures the result. Ops run in order, each on what the previous
 * left. The result is manifold by construction. An op that cannot be applied is reported in `skipped` and leaves the solid as it was.
 * Everything manifold allocates is freed, so this can run thousands of times in a worker.
 */
export function applyOps(
  wasm: Wasm,
  base: PartMesh,
  part: { readonly dims: PartDims; readonly ops: readonly PartOp[] },
  options: { readonly chordTolerance?: number } = {},
): ApplyResult {
  if (part.ops.length === 0) return { part: base, applied: 0, skipped: [] };
  const tol = options.chordTolerance ?? 2;
  const box = base.bbox;
  const skipped: Array<{ op: PartOp; reason: string }> = [];
  const garbage: Array<{ delete(): void }> = [];
  const keep = <T extends { delete(): void }>(x: T): T => (garbage.push(x), x);

  let solid = keep(toManifold(wasm, base.mesh));
  let applied = 0;
  const replace = (next: Manifold): void => {
    solid = keep(next);
  };
  const minus = (tool: Manifold): void => replace(solid.subtract(keep(tool)));

  try {
    for (const op of part.ops) {
      switch (op.op) {
        case 'miter':
        case 'bevel': {
          // the angle runs across the width (about the vertical axis) or across the thickness (about the width axis)
          const about =
            op.axis === 'width' ? { miter: op.angle, bevel: 0 } : { miter: 0, bevel: op.angle };
          replace(endCut(solid, box, op.end, about.miter, about.bevel));
          break;
        }
        case 'compound':
          replace(endCut(solid, box, op.end, op.miter, op.bevel));
          break;
        case 'notch':
        case 'dado':
          minus(slotTool(wasm, box, op.face, op.at, op.width, op.depth, op.along ?? 'length'));
          break;
        case 'rabbet':
          minus(slotTool(wasm, box, op.face, op.at, op.width, op.depth, op.along ?? 'width'));
          break;
        case 'birdsmouth': {
          const tool = birdsmouthTool(wasm, box, op);
          if (tool) minus(tool);
          else skipped.push({ op, reason: 'the plumb angle must be between 0° and 90°' });
          break;
        }
        case 'wedge': {
          const tool = wedgeTool(wasm, box, op);
          if (tool) minus(tool);
          else skipped.push({ op, reason: 'the wedge has no size' });
          break;
        }
        case 'hole':
          minus(holeTool(wasm, box, op, tol));
          break;
        case 'taper': {
          for (const tool of taperTools(wasm, box, op)) minus(tool);
          break;
        }
        case 'cutPlane': {
          const n = op.plane.normal;
          const len = Math.hypot(n.x, n.y, n.z);
          if (len < 1e-9) {
            skipped.push({ op, reason: 'the cut plane has no direction' });
            break;
          }
          const u = { x: n.x / len, y: n.y / len, z: n.z / len };
          replace(
            cutAway(
              solid,
              u,
              u.x * op.plane.origin.x + u.y * op.plane.origin.y + u.z * op.plane.origin.z,
            ),
          );
          break;
        }
        case 'subtractSolid':
          skipped.push({ op, reason: 'stored solids are not supported yet' });
          break;
      }
      if (!skipped.some((x) => x.op === op)) applied++;
      if (solid.status() !== 'NoError') {
        skipped.push({ op, reason: `the result was not a valid solid (${solid.status()})` });
        break;
      }
    }
    const mesh = fromManifold(solid);
    return {
      part: {
        ...base,
        mesh,
        featureEdges: featureEdges(mesh),
        bbox: meshBounds(mesh),
        volume: meshVolume(mesh),
        faceAreas: faceAreas(mesh),
        pendingOps: skipped.length,
      },
      applied,
      skipped,
    };
  } finally {
    for (const g of garbage) g.delete();
  }
}
