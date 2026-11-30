import { displayLayer, rectOutline } from '../lib/display';
import { TRANSFORM_IDENTITY, transformPoint, type Diagnostic, type PartDims } from '@homecad/core';
import { z } from 'zod';
import { coursePieces, type Piece } from '../lib/masonry';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;
const FT = 304.8;
const Pt = z.object({ x: z.number(), y: z.number() });

/**
 * A segmental (dry-stacked) retaining wall along a straight line. Frame: the wall runs along +x from x = 0; its exposed face is
 * on the −y side, the retained earth on +y; z = 0 is the top of the ground at the foot of the wall (the assembly's placement
 * sets where that is in the site). Each course steps back from the one below, the lowest courses are buried, and the wall's
 * bottom steps down or up with the ground along its length.
 */
export const RetainingWallParams = z.object({
  path: z.array(Pt).length(2),
  /** Top of the wall above the origin (above the ground at its foot). */
  height: z
    .number()
    .positive()
    .default(3 * FT),
  unitItem: z.string().default('masonry.retaining-block.12in'),
  capItem: z.string().nullable().default('masonry.retaining-block.cap'),
  /** How far each course steps back from the one below. */
  setbackPerCourse: z
    .number()
    .min(0)
    .default(0.5 * IN),
  /** Courses below the ground at the foot (at least 1; the rule of thumb is 6" or one tenth of the height). */
  buriedCourses: z.number().int().min(1).default(1),
  base: z
    .object({
      item: z.string().default('aggregate.crusher-run'),
      thickness: z
        .number()
        .positive()
        .default(6 * IN),
      /** How far the base reaches past the front and back of the blocks. */
      extra: z
        .number()
        .min(0)
        .default(6 * IN),
    })
    .default({ item: 'aggregate.crusher-run', thickness: 6 * IN, extra: 6 * IN }),
  drainage: z
    .object({
      aggregateItem: z.string().default('aggregate.drain-rock-washed'),
      width: z
        .number()
        .positive()
        .default(12 * IN),
      pipeItem: z.string().nullable().default('aggregate.drainpipe.perforated-4in'),
      fabricItem: z.string().nullable().default('aggregate.geotextile.nonwoven'),
      /** Topsoil on top of the drain rock. */
      topsoil: z
        .number()
        .min(0)
        .default(8 * IN),
    })
    .nullable()
    .default({
      aggregateItem: 'aggregate.drain-rock-washed',
      width: 12 * IN,
      pipeItem: 'aggregate.drainpipe.perforated-4in',
      fabricItem: 'aggregate.geotextile.nonwoven',
      topsoil: 8 * IN,
    }),
  geogrid: z
    .object({
      item: z.string().default('aggregate.geogrid.retaining'),
      /** A layer every this many courses; 0 picks 2 for a wall over 3 ft and none below. */
      everyNCourses: z.number().int().min(0).default(0),
      /** How far it reaches back; 0 picks 0.6 of the height, at least 3 ft. */
      embedLength: z.number().min(0).default(0),
    })
    .nullable()
    .default({ item: 'aggregate.geogrid.retaining', everyNCourses: 0, embedLength: 0 }),
  /**
   * Whether the foot of the wall follows the ground. Turn it off for a wall that holds a bank back from a level place (a pool, a
   * patio cut into a slope): its foot then sits at the origin's level, whatever the earth is doing behind it.
   */
  followGround: z.boolean().default(true),
  /** Exposed height above which the wall needs an engineer: 4 ft by default. */
  engineerAbove: z
    .number()
    .positive()
    .default(4 * FT),
});
export type RetainingWallParams = z.infer<typeof RetainingWallParams>;

const rotZ = (a: number) => ({ x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) });
const bulk = (mm3: number): PartDims => ({ kind: 'bulk', volume: { mode: 'explicit', mm3 } });

/**
 * Role keys: `course/<n>/unit/<i>` and `course/<n>/cut/<i>` (n from the lowest course of the wall; courses are numbered from the
 * ground up, so a buried course has a negative n written `-1`), `cap/<i>`, `base`, `drain`, `pipe/<i>`, `fabric`, `geogrid/<n>`.
 */
export function generateRetainingWall(p: RetainingWallParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const unit = ctx.catalog.get(p.unitItem)?.unit?.size;
  if (!unit) {
    diagnostics.push({
      severity: 'error',
      code: 'RETAINING_NO_UNIT',
      message: `“${p.unitItem}” is not a unit in the catalog, so there is nothing to stack`,
    });
    return { parts, diagnostics };
  }
  const [a, b] = p.path;
  const len = Math.hypot(b!.x - a!.x, b!.y - a!.y);
  if (len < 1) return { parts, diagnostics };
  const dir = { x: (b!.x - a!.x) / len, y: (b!.y - a!.y) / len };
  const at = (u: number, y: number) => ({
    x: a!.x + dir.x * u - dir.y * y,
    y: a!.y + dir.y * u + dir.x * y,
  });
  const angle = Math.atan2(dir.y, dir.x);
  const courseH = unit.z; // dry-stacked: no joint
  const depth = unit.y;

  // the ground along the foot of the wall, relative to z = 0 at the origin
  const originZ = ctx.world.position.z;
  const ground = (u: number): number => {
    if (!p.followGround) return 0;
    const q = at(u, -depth / 2);
    const w = transformPoint(ctx.world, { x: q.x, y: q.y, z: 0 });
    return ctx.site.elevationAt(w.x, w.y) - originZ;
  };
  const topCourse = Math.max(1, Math.round(p.height / courseH)); // courses end here (exclusive)
  const baseCourseAt = (u: number): number =>
    Math.min(topCourse - 1, Math.floor((ground(u) - p.buriedCourses * courseH) / courseH + 1e-6));
  // sample the ground in steps no bigger than a unit, so the stepping follows the slope
  const step = Math.min(unit.x / 2, 200);
  const samples = Math.max(2, Math.ceil(len / step));
  const baseAt: number[] = [];
  for (let i = 0; i <= samples; i++) baseAt.push(baseCourseAt((i / samples) * len));
  const baseOf = (u0: number, u1: number): number => {
    let m = Infinity;
    for (let i = Math.floor((u0 / len) * samples); i <= Math.ceil((u1 / len) * samples); i++)
      m = Math.min(m, baseAt[Math.min(samples, Math.max(0, i))]!);
    return m;
  };
  const lowest = Math.min(...baseAt);
  let exposedMax = 0;
  for (let i = 0; i <= samples; i++)
    exposedMax = Math.max(exposedMax, topCourse * courseH - ground((i / samples) * len));
  if (exposedMax > p.engineerAbove + 1)
    diagnostics.push({
      severity: 'warning',
      code: 'RETAINING_ENGINEER_REQUIRED',
      message: `The wall stands ${(exposedMax / FT).toFixed(1)} ft above the ground at its foot. Over ${(p.engineerAbove / FT).toFixed(0)} ft it needs an engineer's design and a permit`,
    });

  // ── the courses
  const yFace = (course: number): number => -depth / 2 + p.setbackPerCourse * (course - lowest);
  const emit = (
    prefix: string,
    course: number,
    piece: Piece,
    i: number,
    itemId: string,
    size: { x: number; y: number; z: number },
    y: number,
  ): void => {
    const whole = piece.full;
    const key = `${prefix}/${course}/${whole ? 'unit' : 'cut'}/${i}`;
    const z = course * courseH;
    if (whole) {
      const c = at((piece.a + piece.b) / 2, y);
      parts.push({
        roleKey: key,
        catalogItemId: itemId,
        transform: { position: { x: c.x, y: c.y, z }, rotation: rotZ(angle) },
        dims: { kind: 'unit' },
        layer: 'masonry',
      });
      return;
    }
    const w = size.y;
    const corners = [
      at(piece.a, y - w / 2),
      at(piece.b, y - w / 2),
      at(piece.b, y + w / 2),
      at(piece.a, y + w / 2),
    ];
    parts.push({
      roleKey: key,
      catalogItemId: itemId,
      transform: { position: { x: 0, y: 0, z }, rotation: TRANSFORM_IDENTITY.rotation },
      dims: { kind: 'cutUnit', outline: { outer: corners } },
      layer: 'masonry',
    });
  };

  if (ctx.lod === 'massing') {
    for (let c = lowest; c < topCourse; c++) {
      const y = yFace(c) + depth / 2;
      const corners = [
        at(0, y - depth / 2),
        at(len, y - depth / 2),
        at(len, y + depth / 2),
        at(0, y + depth / 2),
      ];
      parts.push({
        roleKey: `course/${c}/cut/0`,
        catalogItemId: p.unitItem,
        transform: {
          position: { x: 0, y: 0, z: c * courseH },
          rotation: TRANSFORM_IDENTITY.rotation,
        },
        dims: { kind: 'cutUnit', outline: { outer: corners } },
        layer: 'masonry',
      });
    }
    diagnostics.push({
      severity: 'info',
      code: 'RETAINING_MASSING',
      message:
        'Shown as one block per course: switch to a finer level of detail for unit counts and a material list',
    });
    return { parts, diagnostics };
  }

  for (let c = lowest; c < topCourse; c++) {
    const y = yFace(c) + depth / 2;
    const all = coursePieces({
      bond: 'running',
      course: c,
      from: 0,
      to: len,
      length: unit.x,
      thickness: depth,
      joint: 0,
    });
    all
      .filter((piece) => c >= baseOf(piece.a, piece.b))
      .forEach((piece, i) => emit('course', c, piece, i, p.unitItem, unit, y));
  }

  // ── cap, on the top course, flush with its front
  const capSize = p.capItem ? ctx.catalog.get(p.capItem)?.unit?.size : undefined;
  if (p.capItem && capSize) {
    const y = yFace(topCourse - 1) + capSize.y / 2;
    coursePieces({
      bond: 'stack',
      course: 0,
      from: 0,
      to: len,
      length: capSize.x,
      thickness: capSize.y,
      joint: 0,
    }).forEach((piece, i) => {
      const whole = piece.full;
      const z = topCourse * courseH;
      if (whole) {
        const c = at((piece.a + piece.b) / 2, y);
        parts.push({
          roleKey: `cap/${i}`,
          catalogItemId: p.capItem!,
          transform: { position: { x: c.x, y: c.y, z }, rotation: rotZ(angle) },
          dims: { kind: 'unit' },
          layer: 'masonry',
        });
      } else {
        const w = capSize.y;
        const corners = [
          at(piece.a, y - w / 2),
          at(piece.b, y - w / 2),
          at(piece.b, y + w / 2),
          at(piece.a, y + w / 2),
        ];
        parts.push({
          roleKey: `cap/${i}`,
          catalogItemId: p.capItem!,
          transform: { position: { x: 0, y: 0, z }, rotation: TRANSFORM_IDENTITY.rotation },
          dims: { kind: 'cutUnit', outline: { outer: corners } },
          layer: 'masonry',
        });
      }
    });
  }

  // ── base, drainage, geogrid
  const wallHeightAt = (u: number): number => topCourse * courseH - baseCourseAt(u) * courseH;
  let meanHeight = 0;
  for (let i = 0; i < samples; i++) meanHeight += wallHeightAt(((i + 0.5) / samples) * len);
  meanHeight /= samples;
  const frontY = yFace(lowest);
  const baseWidth = depth + 2 * p.base.extra;
  parts.push({
    roleKey: 'base',
    catalogItemId: p.base.item,
    transform: {
      position: { x: 0, y: 0, z: lowest * courseH - p.base.thickness },
      rotation: TRANSFORM_IDENTITY.rotation,
    },
    dims: bulk(len * baseWidth * p.base.thickness),
    layer: 'base',
  });
  parts.push(
    displayLayer(
      'base',
      'gravel',
      rectOutline(0, frontY - p.base.extra, len, frontY + depth + p.base.extra),
      lowest * courseH - p.base.thickness,
      p.base.thickness,
      'base',
    ),
  );
  const dr = p.drainage;
  if (dr) {
    const rock = Math.max(0, meanHeight - dr.topsoil);
    parts.push({
      roleKey: 'drain',
      catalogItemId: dr.aggregateItem,
      transform: {
        position: { x: 0, y: 0, z: lowest * courseH },
        rotation: TRANSFORM_IDENTITY.rotation,
      },
      dims: bulk(len * dr.width * rock),
      layer: 'drainage',
    });
    const pipe = dr.pipeItem ? ctx.catalog.get(dr.pipeItem)?.unit?.size : undefined;
    if (dr.pipeItem && pipe) {
      const n = Math.max(1, Math.ceil(len / pipe.y - 1e-9));
      for (let i = 0; i < n; i++) {
        const u = Math.min(len, (i + 0.5) * pipe.y);
        const c = at(u, frontY + depth + dr.width / 2);
        parts.push({
          roleKey: `pipe/${i}`,
          catalogItemId: dr.pipeItem,
          transform: {
            position: { x: c.x, y: c.y, z: lowest * courseH + 25 },
            rotation: rotZ(angle + Math.PI / 2),
          },
          dims: { kind: 'unit' },
          layer: 'drainage',
        });
      }
    }
    if (dr.fabricItem)
      parts.push({
        roleKey: 'fabric',
        catalogItemId: dr.fabricItem,
        transform: {
          position: { x: 0, y: 0, z: lowest * courseH },
          rotation: TRANSFORM_IDENTITY.rotation,
        },
        dims: { kind: 'coverage', area: len * (meanHeight + dr.width) },
        layer: 'drainage',
      });
  }
  const gg = p.geogrid;
  if (gg) {
    const every = gg.everyNCourses > 0 ? gg.everyNCourses : exposedMax > 3 * FT ? 2 : 0;
    if (every > 0) {
      const embed = gg.embedLength > 0 ? gg.embedLength : Math.max(0.6 * exposedMax, 3 * FT);
      for (let c = lowest + every; c < topCourse; c += every)
        parts.push({
          roleKey: `geogrid/${c}`,
          catalogItemId: gg.item,
          transform: {
            position: { x: 0, y: 0, z: c * courseH },
            rotation: TRANSFORM_IDENTITY.rotation,
          },
          dims: { kind: 'coverage', area: len * (embed + depth) },
          layer: 'reinforcement',
        });
    }
  }
  return { parts, diagnostics };
}

export const retainingWallDefinition: AssemblyDefinition<RetainingWallParams> = {
  type: 'retainingWall',
  version: 1,
  paramsSchema: RetainingWallParams as z.ZodType<RetainingWallParams, unknown>,
  migrations: [],
  defaults: () =>
    RetainingWallParams.parse({
      path: [
        { x: 0, y: 0 },
        { x: 9144, y: 0 },
      ],
    }),
  generate: generateRetainingWall,
  footprint: (p) => {
    const [a, b] = p.path;
    const len = Math.hypot(b!.x - a!.x, b!.y - a!.y);
    if (len < 1) return undefined;
    const d = { x: (b!.x - a!.x) / len, y: (b!.y - a!.y) / len };
    const w = 12 * IN;
    return {
      outer: [
        { x: a!.x + d.y * 0, y: a!.y },
        { x: b!.x, y: b!.y },
        { x: b!.x - d.y * w, y: b!.y + d.x * w },
        { x: a!.x - d.y * w, y: a!.y + d.x * w },
      ],
    };
  },
};
