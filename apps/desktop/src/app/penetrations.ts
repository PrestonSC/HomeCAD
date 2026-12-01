import {
  checkBore,
  type BoreCheck,
  type EngineResult,
  type FramingKind,
} from '@homecad/assemblies';
import type { CatalogItem, PartOp, ProjectDocument, Vec3 } from '@homecad/core';
import { geometryHashOf, type ResolvedPart } from '@homecad/geometry';
import { worldPoints } from './plumbing';

const IN = 25.4;
/** Outside diameters, mm, of what is run: a bored hole is this and a little. */
export const RUN_OD: Readonly<Record<string, number>> = {
  '1/2': 16,
  '3/4': 22,
  '1': 28,
  '1-1/4': 35,
  '1-1/2': 48,
  '2': 60,
  '3': 89,
  '4': 114,
  '6': 152,
  '8': 203,
  '10': 254,
  '12': 305,
};

export interface FramingProblem {
  readonly severity: 'warning' | 'info';
  readonly code: string;
  readonly message: string;
  readonly entityId: string;
}

/** A board or truss that a run can pass through, in the world. */
export interface Member {
  readonly id: string;
  readonly kind: FramingKind;
  readonly origin: Vec3;
  /** The member's own axes in the world: x along its length, y across its width, z through its thickness. */
  readonly ax: Vec3;
  readonly ay: Vec3;
  readonly az: Vec3;
  readonly length: number;
  /** The profile's extent along its own y (the depth of a joist on edge, the width of a stud) and along z. */
  readonly width: number;
  readonly thickness: number;
  readonly zMin: number;
  readonly zMax: number;
  readonly label: string;
  readonly bearing?: boolean;
}

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

/** Every joist and stud the floors and walls made, as members a run can be tested against. */
export function framingMembers(
  doc: ProjectDocument,
  result: Pick<EngineResult, 'parts'>,
  item: (id: string) => CatalogItem | undefined,
): Member[] {
  const out: Member[] = [];
  for (const p of result.parts) {
    if (!p.assemblyId || p.dims.kind !== 'linear') continue;
    const asm = doc.assemblies[p.assemblyId];
    const isJoist = asm?.type === 'floor' && /#joists\//.test(p.id);
    const isStud = asm?.type === 'wall' && /#studs\//.test(p.id);
    if (!isJoist && !isStud) continue;
    const it = item(p.catalogItemId);
    const prof = it?.profile;
    if (!prof) continue;
    const m = p.worldTransform;
    const ax = { x: m[0]!, y: m[1]!, z: m[2]! };
    const truss = it.tags?.includes('floortruss');
    const width =
      prof.type === 'rect'
        ? prof.width
        : prof.type === 'polygon'
          ? Math.max(...prof.points.map((q) => q.x)) * 2
          : 0;
    const thickness =
      prof.type === 'rect'
        ? prof.thickness
        : prof.type === 'polygon'
          ? Math.max(...prof.points.map((q) => q.y)) * 2
          : 0;
    if (width <= 0) continue;
    out.push({
      id: p.id,
      kind: isStud ? 'stud' : truss ? 'truss' : prof.type === 'polygon' ? 'ijoist' : 'solid',
      origin: { x: m[12]!, y: m[13]!, z: m[14]! },
      ax,
      ay: { x: m[4]!, y: m[5]!, z: m[6]! },
      az: { x: m[8]!, y: m[9]!, z: m[10]! },
      length: p.dims.length,
      width,
      thickness,
      zMin: p.bbox.min.z,
      zMax: p.bbox.max.z,
      label: isStud
        ? 'wall'
        : truss
          ? 'floor truss'
          : prof.type === 'polygon'
            ? 'I-joist'
            : 'joist',
      bearing: isStud ? /exterior|bearing/i.test(asm?.name ?? '') : false,
    });
  }
  return out;
}

export interface Crossing {
  readonly member: Member;
  readonly check: BoreCheck;
  /** The hole as a part op, in the member's own frame (null for an open-web truss, which is passed through, not cut). */
  readonly op: PartOp | null;
}

/** Where a straight run from a to b (a hole of this diameter) goes through members, and what the code says of each hole. */
export function crossingsOf(
  members: readonly Member[],
  a: Vec3,
  b: Vec3,
  hole: number,
): Crossing[] {
  const out: Crossing[] = [];
  const d = unit(sub(b, a));
  const h = Math.hypot(b.x - a.x, b.y - a.y);
  // a run going mostly up or down passes through floors and ceilings, not the sides of joists and studs
  if (h < 50 || Math.abs(b.z - a.z) > h) return out;
  for (const m of members) {
    const end = {
      x: m.origin.x + m.ax.x * m.length,
      y: m.origin.y + m.ax.y * m.length,
      z: m.origin.z + m.ax.z * m.length,
    };
    const vertical = Math.abs(m.ax.z) > 0.7;
    let P: Vec3;
    if (vertical) {
      // a stud: a point in plan; the run passes through it when it goes by closer than the stud's half width and the hole's
      const px = m.origin.x;
      const py = m.origin.y;
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const t = Math.max(
        0,
        Math.min(1, ((px - a.x) * abx + (py - a.y) * aby) / (abx * abx + aby * aby || 1)),
      );
      const cx = a.x + abx * t;
      const cy = a.y + aby * t;
      if (Math.hypot(px - cx, py - cy) > Math.max(m.width, m.thickness) / 2 + hole / 2 - 4)
        continue;
      const z = a.z + (b.z - a.z) * t;
      if (z + hole / 2 < m.zMin || z - hole / 2 > m.zMax) continue;
      P = { x: cx, y: cy, z };
    } else {
      const ex = end.x - m.origin.x;
      const ey = end.y - m.origin.y;
      const den = (b.x - a.x) * ey - (b.y - a.y) * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((m.origin.x - a.x) * ey - (m.origin.y - a.y) * ex) / den;
      const u = ((m.origin.x - a.x) * (b.y - a.y) - (m.origin.y - a.y) * (b.x - a.x)) / den;
      if (!(t > 1e-6 && t < 1 - 1e-6 && u > 0 && u < 1)) continue;
      P = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
      if (P.z + hole / 2 < m.zMin || P.z - hole / 2 > m.zMax) continue;
    }
    const rel = sub(P, m.origin);
    const along = dot(rel, m.ax);
    // the hole goes through the member's thickness (z) or its width (y), whichever the run is closer to
    const viaZ = Math.abs(dot(d, m.az)) >= Math.abs(dot(d, m.ay));
    if (Math.abs(dot(d, m.ax)) > 0.7) continue; // along the member, in the bay: nothing cut
    const seen = viaZ ? m.width : m.thickness;
    const offset = viaZ ? dot(rel, m.ay) : dot(rel, m.az);
    const check = checkBore({
      kind: m.kind,
      depth: seen,
      hole,
      offset,
      fromSupport: Math.min(along, m.length - along),
      span: m.length,
      ...(m.bearing !== undefined ? { bearing: m.bearing } : {}),
    });
    out.push({
      member: m,
      check,
      op:
        m.kind === 'truss'
          ? null
          : {
              op: 'hole',
              face: viaZ ? 'top' : 'right',
              center: { x: along, y: offset },
              diameter: hole,
            },
    });
  }
  return out;
}

function holeFor(run: { type: string; params: Record<string, unknown> }): number {
  const size = String(run.params['size'] ?? '');
  return run.type === 'cableRun' ? 20 : (RUN_OD[size] ?? 20) + (run.type === 'ductRun' ? 0 : 8);
}

/**
 * What each run does to the framing it passes through: the problems (against the residential code and the usual makers' rules), and the holes to
 * cut in each member, to draw them. Open-web trusses are passed through and not cut.
 */
export function analyseFraming(
  doc: ProjectDocument,
  result: Pick<EngineResult, 'parts'>,
  item: (id: string) => CatalogItem | undefined,
): { problems: FramingProblem[]; holes: Map<string, PartOp[]> } {
  const problems: FramingProblem[] = [];
  const holes = new Map<string, PartOp[]>();
  const runs = Object.values(doc.assemblies).filter(
    (a) => a.type === 'pipeRun' || a.type === 'cableRun' || a.type === 'ductRun',
  );
  if (runs.length === 0) return { problems, holes };
  const members = framingMembers(doc, result, item);
  if (members.length === 0) return { problems, holes };
  for (const run of runs) {
    const hole = holeFor(run);
    const pts = worldPoints(doc, run);
    const bad = new Map<string, { code: string; message: string; n: number }>();
    let allowed = 0;
    let trussOpen = 0;
    for (let i = 0; i + 1 < pts.length; i++)
      for (const c of crossingsOf(members, pts[i]!, pts[i + 1]!, hole)) {
        if (c.op) holes.set(c.member.id, [...(holes.get(c.member.id) ?? []), c.op]);
        if (c.check.ok) {
          if (c.member.kind === 'truss') trussOpen++;
          else allowed++;
          continue;
        }
        const code =
          c.member.kind === 'stud'
            ? 'FRAMING_STUD_BORE'
            : c.check.problem === 'location'
              ? 'FRAMING_BORE_LOCATION'
              : 'FRAMING_BORE_TOO_LARGE';
        const key = `${code}|${c.member.label}|${c.check.problem}|${Math.round(c.member.width)}`;
        const prev = bad.get(key);
        if (prev) prev.n++;
        else bad.set(key, { code, message: c.check.message, n: 1 });
      }
    for (const v of bad.values())
      problems.push({
        severity: 'warning',
        code: v.code,
        message: `${run.name}: ${v.message}${v.n > 1 ? ` (${v.n} places)` : ''}`,
        entityId: run.id,
      });
    if (allowed + trussOpen > 0 && bad.size === 0)
      problems.push({
        severity: 'info',
        code: trussOpen > 0 && allowed === 0 ? 'FRAMING_TRUSS_WEB' : 'FRAMING_HOLES',
        message:
          trussOpen > 0 && allowed === 0
            ? `${run.name} passes through ${trussOpen} open web panel${trussOpen === 1 ? '' : 's'} of the floor trusses: no cutting needed`
            : `${run.name} is bored through ${allowed + trussOpen} framing member${allowed + trussOpen === 1 ? '' : 's'} with holes the code allows (${(hole / IN).toFixed(2).replace(/\.?0+$/, '')} in)`,
        entityId: run.id,
      });
  }
  return { problems, holes };
}

export function penetrationProblems(
  doc: ProjectDocument,
  result: Pick<EngineResult, 'parts'>,
  item: (id: string) => CatalogItem | undefined,
): FramingProblem[] {
  return analyseFraming(doc, result, item).problems;
}

/** The result with the holes cut in the joists and studs the runs pass through (drawn only: the material list is the same). */
export function withHoles(
  result: EngineResult,
  holes: ReadonlyMap<string, readonly PartOp[]>,
): EngineResult {
  if (holes.size === 0) return result;
  const parts = result.parts.map((p: ResolvedPart) => {
    const extra = holes.get(p.id);
    if (!extra) return p;
    const ops = [...p.ops, ...extra];
    return { ...p, ops, geometryHash: geometryHashOf(p.catalogItemId, p.dims, ops) };
  });
  return { ...result, parts };
}
