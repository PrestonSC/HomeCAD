import { TRANSFORM_IDENTITY, type Diagnostic, type PartDims } from '@homecad/core';
import {
  bounds,
  clipSegment,
  difference,
  offsetPolygons,
  polygonArea,
  type Polygon,
} from '@homecad/geometry';
import { z } from 'zod';
import { fillSheets } from '../lib/fill';
import { floorTrussMembers } from '../lib/truss';
import { Kit } from '../furnishing/kit';
import { gridIndex, layoutOnCenter, placeLinear } from '../lib/layout';
import { DECK_JOIST_TABLE, maxSpan, nominalOf, spanGroupFor } from '../lib/span-tables';
import { longestStock, profileSize, splitAtSupports, splitRun } from '../lib/stock';
import type {
  AssemblyDefinition,
  GeneratedPart,
  GeneratedSurface,
  GenContext,
  GenResult,
} from '../types';

const IN = 25.4;
const Pt = z.object({ x: z.number(), y: z.number() });
const Poly = z.object({ outer: z.array(Pt).min(3) });

/**
 * A framed floor. Frame: z = 0 is the top of the subfloor, with the framing below it. Joists run along `direction` (radians from +x)
 * between rim joists round the outline.
 */
export const FloorParams = z.object({
  outline: Poly,
  joistItem: z.string().default('lumber.spf.2x10'),
  spacing: z.number().positive().default(406.4),
  direction: z.number().default(Math.PI / 2),
  rimItem: z.string().optional(),
  blocking: z.enum(['none', 'midspan', 'rows']).default('none'),
  blockingRows: z.array(z.number()).default([]),
  beams: z
    .array(
      z.object({
        line: z.tuple([Pt, Pt]),
        item: z.string().default('lumber.spf.2x12'),
        plies: z.number().int().min(1).max(4).default(3),
        /** Joists run over it (`dropped`) or stop at it on hangers (`flush`). */
        mode: z.enum(['dropped', 'flush']).default('dropped'),
      }),
    )
    .default([]),
  /** Where a beam has something under it to rest on: splices fall at multiples of this along the beam. */
  supportSpacing: z
    .number()
    .positive()
    .default(96 * IN),
  subfloor: z
    .object({
      item: z.string().default('sheet.osb.23_32-tg'),
      glued: z.boolean().default(true),
      stagger: z.boolean().default(true),
    })
    .default({ item: 'sheet.osb.23_32-tg', glued: true, stagger: true }),
  /** Holes in the floor (a stairwell). */
  openings: z.array(Poly).default([]),
});
export type FloorParams = z.infer<typeof FloorParams>;

const at = (x: number, y: number, z: number) => ({
  position: { x, y, z },
  rotation: TRANSFORM_IDENTITY.rotation,
});

/**
 * Role keys: `rim/<edge>/<i>`, `joists/<n>[/<piece>]` (`n` is the grid number across the joists; `joists/end` the last one), `beams/<b>/ply/<k>/<i>`, `hangers/<n>/<end>`,
 * `blocking/<span>/<bay>` or `blocking/row/<r>/<bay>`, `header/<o>/<l|h>/<ply>`, `trimmer/<o>/<l|r>/<ply>`, `subfloor/<row>/<col>`.
 */
export function generateFloor(p: FloorParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const item = (id: string) => ctx.catalog.get(id);
  const jItem = item(p.joistItem);
  // an open-web floor truss (tagged `floortruss`): its depth is the profile's width
  const trussDepth =
    jItem?.tags?.includes('floortruss') && jItem.profile?.type === 'rect' ? jItem.profile.width : 0;
  const trussColor = jItem?.appearance?.color ?? '#d9b98a';
  const [jw, jt] = profileSize(jItem);
  const rimId = p.rimItem ?? p.joistItem;
  const [, rt] = profileSize(item(rimId));
  const sub = item(p.subfloor.item)?.sheet;
  const subT = sub?.thickness ?? 18.3;
  const zJoistTop = -subT;
  const zJoistC = zJoistTop - jw / 2;
  const jMax = longestStock(jItem);

  const th = p.direction;
  const ex = { x: Math.cos(th), y: Math.sin(th) };
  const ey = { x: -Math.sin(th), y: Math.cos(th) };
  const P = (u: number, v: number, z: number) => ({
    x: ex.x * u + ey.x * v,
    y: ex.y * u + ey.y * v,
    z,
  });
  const toUV = (q: { x: number; y: number }) => ({
    x: q.x * ex.x + q.y * ex.y,
    y: q.x * ey.x + q.y * ey.y,
  });
  const ring = p.outline.outer;
  const signed = ring.reduce(
    (s, a, i) => s + (a.x * ring[(i + 1) % ring.length]!.y - ring[(i + 1) % ring.length]!.x * a.y),
    0,
  );
  const ccw = signed >= 0 ? [...ring] : [...ring].reverse();
  const outlineUV: Polygon = { outer: ccw.map(toUV) };
  const b = bounds(outlineUV.outer);
  const framing = offsetPolygons([outlineUV], -rt)[0] ?? outlineUV;
  const holesUV: Polygon[] = p.openings.map((o) => ({ outer: o.outer.map(toUV) }));

  // ── rim ──
  ccw.forEach((a, e) => {
    const c = ccw[(e + 1) % ccw.length]!;
    const len = Math.hypot(c.x - a.x, c.y - a.y);
    if (len < 1) return;
    const ux = (c.x - a.x) / len;
    const uy = (c.y - a.y) / len;
    // inside is to the left of a counter-clockwise edge
    const nx = -uy;
    const ny = ux;
    const max = longestStock(item(rimId));
    splitRun(len, max, 0).forEach(([s, t], i) => {
      parts.push({
        roleKey: `rim/${e}/${i}`,
        catalogItemId: rimId,
        transform: placeLinear(
          { x: a.x + ux * s + nx * (rt / 2), y: a.y + uy * s + ny * (rt / 2), z: zJoistC },
          { x: a.x + ux * t + nx * (rt / 2), y: a.y + uy * t + ny * (rt / 2), z: zJoistC },
          { roll: Math.PI / 2 },
        ).transform,
        dims: { kind: 'linear', length: t - s },
        layer: 'framing',
      });
    });
  });

  // ── beams (in the joist frame: a line across the joists) ──
  const beamUs: Array<{
    u: number;
    plies: number;
    thick: number;
    mode: 'dropped' | 'flush';
    item: string;
    from: number;
    to: number;
    bw: number;
  }> = [];
  p.beams.forEach((beam, bi) => {
    const a = toUV(beam.line[0]);
    const c = toUV(beam.line[1]);
    const [bw, bt] = profileSize(item(beam.item));
    const u = (a.x + c.x) / 2;
    if (Math.abs(a.x - c.x) > 1)
      diagnostics.push({
        severity: 'warning',
        code: 'FLOOR_BEAM_ANGLE',
        message:
          'A beam should run across the joists: this one is at an angle, and is laid square to them',
      });
    const from = Math.min(a.y, c.y);
    const to = Math.max(a.y, c.y);
    beamUs.push({
      u,
      plies: beam.plies,
      thick: bt,
      mode: beam.mode,
      item: beam.item,
      from,
      to,
      bw,
    });
    const max = longestStock(item(beam.item));
    const zc = beam.mode === 'dropped' ? zJoistTop - jw - bw / 2 : zJoistC;
    for (let k = 0; k < beam.plies; k++) {
      const du = (k - (beam.plies - 1) / 2) * bt;
      const supports = Array.from(
        { length: Math.floor((to - from) / p.supportSpacing) + 1 },
        (_, i) => i * p.supportSpacing,
      );
      const { pieces } = splitAtSupports(
        to - from,
        supports,
        max,
        (k % 2) * Math.min(max / 3, 900),
      );
      pieces.forEach(([s, e], i) => {
        parts.push({
          roleKey: `beams/${bi}/ply/${k}/${i}`,
          catalogItemId: beam.item,
          transform: placeLinear(P(u + du, from + s, zc), P(u + du, from + e, zc), {
            roll: Math.PI / 2,
          }).transform,
          dims: { kind: 'linear', length: e - s },
          layer: 'framing',
        });
      });
    }
  });
  if (beamUs.length > 0)
    diagnostics.push({
      severity: 'info',
      code: 'FLOOR_BEAM_SUPPORTS',
      message: `Beams are spliced assuming a post or wall under them every ${Math.round(p.supportSpacing / 304.8)} ft: add the supports`,
    });

  // ── joists ──
  const fb = bounds(framing.outer);
  const W = fb.y1 - fb.y0;
  const positions = layoutOnCenter(Math.max(0, W - jt), p.spacing);
  const spanSupports = [fb.x0, ...beamUs.map((x) => x.u), fb.x1].sort((x, y) => x - y);
  const group = spanGroupFor(p.joistItem);
  const size = nominalOf(p.joistItem);
  const allowed = size ? maxSpan(DECK_JOIST_TABLE, group, size, p.spacing) : undefined;
  const longest = Math.max(...spanSupports.slice(1).map((s, i) => s - spanSupports[i]!));
  // engineered joists: a rule of thumb for a residential floor (40 psf live, L/480), 1.72 ft of span an inch of depth for an I-joist and 1.65 for a
  // floor truss at 16 in, scaled for the spacing; the manufacturer's table governs
  const engineered =
    jItem?.tags?.includes('joist') &&
    jItem.profile &&
    (trussDepth > 0 || jItem.profile.type === 'polygon');
  if (engineered && jItem?.profile) {
    const prof = jItem.profile;
    const depthIn =
      (trussDepth > 0
        ? trussDepth
        : prof.type === 'polygon'
          ? Math.max(...prof.points.map((q) => q.x)) * 2
          : 0) / IN;
    const scale = p.spacing <= 305 ? 1.1 : p.spacing <= 410 ? 1 : p.spacing <= 490 ? 0.93 : 0.85;
    const max = depthIn * (trussDepth > 0 ? 1.65 : 1.72) * 304.8 * scale;
    diagnostics.push(
      longest > max * 1.05
        ? {
            severity: 'warning',
            code: 'JOIST_SPAN_EXCEEDED',
            message: `${Math.round(longest / 304.8)} ft is more than a ${depthIn.toFixed(depthIn % 1 ? 1 : 0)}" ${trussDepth > 0 ? 'floor truss' : 'I-joist'} usually spans at ${Math.round(p.spacing / IN)}" (about ${Math.round(max / 304.8)} ft): use a deeper joist, a closer spacing or a beam. The manufacturer's span table governs`,
          }
        : {
            severity: 'info',
            code: 'JOIST_SPAN_ENGINEERED',
            message: `Engineered joists: check the ${Math.round(longest / 304.8)} ft span against the manufacturer's table (about ${Math.round(max / 304.8)} ft is usual at this depth and spacing)`,
          },
    );
  } else if (allowed === undefined)
    diagnostics.push({
      severity: 'info',
      code: 'JOIST_SPAN_UNCHECKED',
      message: `No span table for ${p.joistItem}: the joist span was not checked`,
    });
  else if (longest > allowed * 1.15 + 1)
    diagnostics.push({
      severity: 'warning',
      code: 'JOIST_SPAN_EXCEEDED',
      message: `Joists span ${Math.round(longest / IN)}" and a ${size} at ${Math.round(p.spacing / IN)}" is rated for about ${Math.round((allowed * 1.15) / IN)}" in a floor (the table is for decks and unverified)`,
    });
  const joistVs: number[] = [];
  positions.forEach((pos, i) => {
    const v = fb.y0 + jt / 2 + pos;
    joistVs.push(v);
    const onGrid = Math.abs(pos - Math.round(pos / p.spacing) * p.spacing) < 1;
    const key = onGrid || i === 0 ? `joists/${gridIndex(pos, p.spacing)}` : 'joists/end';
    for (const [sa, sb] of clipSegment(framing, { x: fb.x0 - 1, y: v }, { x: fb.x1 + 1, y: v })) {
      // runs between the rims, minus any stairwell it crosses, and on hangers at flush beams
      let runs: Array<[number, number]> = [[sa.x, sb.x]];
      for (const h of holesUV) {
        const hb = bounds(h.outer);
        if (v > hb.y0 - 1 && v < hb.y1 + 1)
          runs = runs.flatMap(([f, t]) => cutRun(f, t, hb.x0 - 2 * jt, hb.x1 + 2 * jt));
      }
      for (const bm of beamUs.filter((x) => x.mode === 'flush'))
        runs = runs.flatMap(([f, t]) =>
          cutRun(f, t, bm.u - (bm.plies * bm.thick) / 2, bm.u + (bm.plies * bm.thick) / 2),
        );
      runs.forEach(([f, t], ri) => {
        if (t - f < 20) return;
        const sups = beamUs.filter((x) => x.mode === 'dropped').map((x) => x.u - f);
        const { pieces } = splitAtSupports(t - f, sups, jMax);
        pieces.forEach(([s, e], k) => {
          const base = `${key}${runs.length > 1 ? `.${ri}` : ''}${pieces.length > 1 ? `/${k}` : ''}`;
          parts.push({
            roleKey: base,
            catalogItemId: p.joistItem,
            transform: placeLinear(P(f + s, v, zJoistC), P(f + e, v, zJoistC), {
              roll: Math.PI / 2,
            }).transform,
            dims: { kind: 'linear', length: e - s },
            layer: 'framing',
          });
          // an open-web truss is counted as one piece and drawn from its chords and webs
          if (trussDepth > 0 && ctx.lod !== 'massing') {
            const a0 = P(f, v, zJoistC);
            const a1 = P(f, v + 1, zJoistC);
            const nrm = { x: a1.x - a0.x, y: a1.y - a0.y, z: a1.z - a0.z };
            const kit = new Kit();
            floorTrussMembers(e - s, trussDepth, 38.1 * 2.3).forEach((mb) =>
              kit.bar(
                `ft-${mb.role}`,
                'wood',
                trussColor,
                P(f + s + mb.a.y, v, zJoistC - trussDepth / 2 + mb.a.z),
                P(f + s + mb.b.y, v, zJoistC - trussDepth / 2 + mb.b.z),
                89,
                38.1,
                nrm,
              ),
            );
            kit.parts.forEach((q, i) =>
              parts.push({
                ...q,
                roleKey: q.roleKey.replace('display/', `display/${base}/`) + `.${i}`,
              }),
            );
          }
        });
        const hanger = ctx.catalog.get(`hardware.hanger.${size ?? ''}`)
          ? `hardware.hanger.${size}`
          : undefined;
        if (hanger && beamUs.some((x) => x.mode === 'flush') && ctx.mode === 'full')
          for (const [end, uu] of [
            ['a', f],
            ['b', t],
          ] as const)
            if (
              beamUs.some(
                (x) =>
                  x.mode === 'flush' && Math.abs(Math.abs(uu - x.u) - (x.plies * x.thick) / 2) < 1,
              )
            )
              parts.push({
                roleKey: `hangers/${gridIndex(pos, p.spacing)}${key === 'joists/end' ? 'e' : ''}/${end}${ri}`,
                catalogItemId: hanger,
                transform: { position: P(uu, v, zJoistC), rotation: TRANSFORM_IDENTITY.rotation },
                dims: { kind: 'unit' },
                layer: 'hardware',
              });
      });
    }
  });

  // ── stairwells: headers across the cut joists, trimmers beside ──
  holesUV.forEach((h, o) => {
    const hb = bounds(h.outer);
    for (const [name, u] of [
      ['l', hb.x0 - jt / 2],
      ['h', hb.x1 + jt / 2],
    ] as const)
      for (let ply = 0; ply < 2; ply++)
        parts.push({
          roleKey: `header/${o}/${name}/${ply}`,
          catalogItemId: p.joistItem,
          transform: placeLinear(
            P(u + (ply ? jt : 0) * (name === 'l' ? -1 : 1), hb.y0, zJoistC),
            P(u + (ply ? jt : 0) * (name === 'l' ? -1 : 1), hb.y1, zJoistC),
            { roll: Math.PI / 2 },
          ).transform,
          dims: { kind: 'linear', length: hb.y1 - hb.y0 },
          layer: 'framing',
        });
    for (const [name, v] of [
      ['l', hb.y0 - jt / 2],
      ['r', hb.y1 + jt / 2],
    ] as const)
      for (let ply = 0; ply < 2; ply++)
        parts.push({
          roleKey: `trimmer/${o}/${name}/${ply}`,
          catalogItemId: p.joistItem,
          transform: placeLinear(
            P(hb.x0 - jt, v + (ply ? jt : 0) * (name === 'l' ? -1 : 1), zJoistC),
            P(hb.x1 + jt, v + (ply ? jt : 0) * (name === 'l' ? -1 : 1), zJoistC),
            { roll: Math.PI / 2 },
          ).transform,
          dims: { kind: 'linear', length: hb.x1 - hb.x0 + 2 * jt },
          layer: 'framing',
        });
  });

  // ── blocking ──
  if (p.blocking !== 'none' && ctx.mode === 'full' && ctx.lod !== 'massing') {
    const rows =
      p.blocking === 'rows'
        ? p.blockingRows.map((r) => fb.x0 + r)
        : spanSupports.slice(1).map((s, i) => (s + spanSupports[i]!) / 2);
    rows.forEach((u, r) => {
      for (let k = 0; k < joistVs.length - 1; k++) {
        const len = joistVs[k + 1]! - joistVs[k]! - jt;
        if (len < 20) continue;
        parts.push({
          roleKey: `blocking/${p.blocking === 'rows' ? 'row/' : ''}${r}/${k}`,
          catalogItemId: p.joistItem,
          transform: placeLinear(
            P(u, joistVs[k]! + jt / 2, zJoistC),
            P(u, joistVs[k + 1]! - jt / 2, zJoistC),
            { roll: Math.PI / 2 },
          ).transform,
          dims: { kind: 'linear', length: len },
          layer: 'framing',
        });
      }
    });
  }

  // ── subfloor: sheets across the joists (their long side along v), turned with the joist frame ──
  if (sub) {
    const region = holesUV.length ? difference([outlineUV], holesUV) : [outlineUV];
    const turn = { x: 0, y: 0, z: Math.sin(th / 2), w: Math.cos(th / 2) };
    for (const reg of region)
      for (const c of fillSheets(
        reg,
        { width: sub.width, length: sub.length },
        { stagger: p.subfloor.stagger, origin: { x: b.x0, y: b.y0 } },
      )) {
        const dims: PartDims = {
          kind: 'sheet',
          outline: {
            outer: c.outline.outer.map((q) => ({ x: q.x, y: q.y })),
            ...(c.outline.holes
              ? { holes: c.outline.holes.map((h) => h.map((q) => ({ x: q.x, y: q.y }))) }
              : {}),
          },
        };
        parts.push({
          roleKey: `subfloor/${c.row}/${c.col}`,
          catalogItemId: p.subfloor.item,
          transform: { position: { x: 0, y: 0, z: -subT }, rotation: turn },
          dims,
          fastening: {
            rules: [
              { catalogItemId: 'fastener.screw.wood-8-2_0in', pattern: 'perSqFt', value: 1.5 },
            ],
          } as never,
          layer: 'subfloor',
        });
      }
  } else
    diagnostics.push({
      severity: 'error',
      code: 'FLOOR_NO_SUBFLOOR',
      message: `${p.subfloor.item} is not a sheet: choose a subfloor panel`,
    });
  void polygonArea;
  void at;
  // the walking surface: the top of the subfloor, facing up
  const surfaces: GeneratedSurface[] = [
    {
      id: 'top',
      label: 'Floor',
      kind: 'floor',
      side: 'top',
      outline: { outer: p.outline.outer.map((q) => ({ x: q.x, y: q.y })) },
      transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
    },
  ];
  return { parts, diagnostics, surfaces };
}

/** A run from `f` to `t` with `[a, b]` taken out of it: zero, one or two runs. */
function cutRun(f: number, t: number, a: number, b: number): Array<[number, number]> {
  if (b <= f || a >= t) return [[f, t]];
  const out: Array<[number, number]> = [];
  if (a > f) out.push([f, a]);
  if (b < t) out.push([b, t]);
  return out;
}

export const floorDefinition: AssemblyDefinition<FloorParams> = {
  type: 'floor',
  version: 1,
  paramsSchema: FloorParams as z.ZodType<FloorParams, unknown>,
  migrations: [],
  defaults: (ctx) =>
    FloorParams.parse({
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: 7315.2, y: 0 },
          { x: 7315.2, y: 4876.8 },
          { x: 0, y: 4876.8 },
        ],
      },
      spacing: ctx.settings.defaults.joistSpacing ?? 406.4,
    }),
  generate: generateFloor,
  footprint: (p) => p.outline,
};
