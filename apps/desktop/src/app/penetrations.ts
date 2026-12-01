import {
  checkBore,
  worldTransformOf,
  type EngineResult,
  type FramingKind,
} from '@homecad/assemblies';
import type { CatalogItem, ProjectDocument } from '@homecad/core';
import { transformPoint } from '@homecad/core';
import { worldPoints } from './plumbing';

const IN = 25.4;
/** Outside diameters, mm, of what is run: a bored hole is this and a little. */
const OD: Readonly<Record<string, number>> = {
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

interface Member {
  readonly kind: FramingKind;
  readonly a: { x: number; y: number; z: number };
  readonly b: { x: number; y: number; z: number };
  readonly depth: number;
  /** The member's own height range, world z. */
  readonly z0: number;
  readonly z1: number;
  readonly label: string;
  readonly bearing?: boolean;
  readonly length: number;
}

function cross(
  p: { x: number; y: number },
  q: { x: number; y: number },
  r: { x: number; y: number },
  s: { x: number; y: number },
): number | null {
  const d = (q.x - p.x) * (s.y - r.y) - (q.y - p.y) * (s.x - r.x);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((r.x - p.x) * (s.y - r.y) - (r.y - p.y) * (s.x - r.x)) / d;
  const u = ((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / d;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6 ? t : null;
}

/** What each hole bored for a pipe, cable or duct through floor joists and wall studs is, by the residential code and the usual makers' rules. */
export function penetrationProblems(
  doc: ProjectDocument,
  result: EngineResult,
  item: (id: string) => CatalogItem | undefined,
): FramingProblem[] {
  const runs = Object.values(doc.assemblies).filter(
    (a) => a.type === 'pipeRun' || a.type === 'cableRun' || a.type === 'ductRun',
  );
  if (runs.length === 0) return [];
  const members: Member[] = [];
  // floor joists, from the parts the floors made
  for (const p of result.parts) {
    if (!p.assemblyId || p.dims.kind !== 'linear') continue;
    const asm = doc.assemblies[p.assemblyId];
    if (asm?.type !== 'floor' || !/#joists\//.test(p.id)) continue;
    const it = item(p.catalogItemId);
    if (!it?.profile) continue;
    const m = p.worldTransform;
    const a = { x: m[12]!, y: m[13]!, z: m[14]! };
    const L = p.dims.length;
    const b = { x: a.x + m[0]! * L, y: a.y + m[1]! * L, z: a.z + m[2]! * L };
    const truss = it.tags?.includes('floortruss');
    const depth =
      it.profile.type === 'rect'
        ? it.profile.width
        : it.profile.type === 'polygon'
          ? Math.max(...it.profile.points.map((q) => q.x)) * 2
          : 0;
    if (depth <= 0) continue;
    members.push({
      kind: truss ? 'truss' : it.profile.type === 'polygon' ? 'ijoist' : 'solid',
      a,
      b,
      depth,
      z0: a.z - depth / 2,
      z1: a.z + depth / 2,
      label: truss ? 'floor truss' : it.profile.type === 'polygon' ? 'I-joist' : 'joist',
      length: L,
    });
  }
  // walls: the stud depth across the wall
  for (const w of Object.values(doc.assemblies)) {
    if (w.type !== 'wall') continue;
    const len = Number((w.params as { length?: number }).length ?? 0);
    const height = Number((w.params as { height?: number }).height ?? 2400);
    const stud = item(String((w.params as { studItem?: string }).studItem ?? 'lumber.spf.2x4'));
    if (len <= 0 || stud?.profile?.type !== 'rect') continue;
    const t = worldTransformOf(doc, w);
    const a = transformPoint(t, { x: 0, y: 0, z: 0 });
    const b = transformPoint(t, { x: len, y: 0, z: 0 });
    members.push({
      kind: 'stud',
      a,
      b,
      depth: stud.profile.width,
      z0: a.z,
      z1: a.z + height,
      label: 'wall',
      bearing: /exterior|bearing/i.test(w.name ?? ''),
      length: len,
    });
  }
  if (members.length === 0) return [];

  const out: FramingProblem[] = [];
  for (const run of runs) {
    const p = run.params as { system?: string; size?: string };
    const size = String(p.size ?? '');
    const hole = run.type === 'cableRun' ? 20 : (OD[size] ?? 20) + (run.type === 'ductRun' ? 0 : 8);
    const pts = worldPoints(doc, run);
    const bad = new Map<string, { code: string; message: string; n: number }>();
    let allowed = 0;
    let trussOpen = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const h = Math.hypot(b.x - a.x, b.y - a.y);
      // a run going mostly up or down passes through floors and ceilings, not the sides of joists
      if (h < 50 || Math.abs(b.z - a.z) > h) continue;
      for (const m of members) {
        const t = cross(a, b, m.a, m.b);
        if (t === null) continue;
        const z = a.z + (b.z - a.z) * t;
        if (z + hole / 2 < m.z0 || z - hole / 2 > m.z1) continue;
        // where along the member the run crosses it
        const u = cross(m.a, m.b, a, b);
        const along = (u ?? 0.5) * m.length;
        const c = checkBore({
          kind: m.kind,
          depth: m.depth,
          hole,
          fromSupport: Math.min(along, m.length - along),
          span: m.length,
          ...(m.bearing !== undefined ? { bearing: m.bearing } : {}),
        });
        if (c.ok) {
          if (m.kind === 'truss') trussOpen++;
          else allowed++;
          continue;
        }
        const code =
          m.kind === 'stud'
            ? 'FRAMING_STUD_BORE'
            : c.problem === 'location'
              ? 'FRAMING_BORE_LOCATION'
              : 'FRAMING_BORE_TOO_LARGE';
        const key = `${code}|${m.label}|${c.problem}|${Math.round(m.depth)}`;
        const prev = bad.get(key);
        if (prev) prev.n++;
        else bad.set(key, { code, message: c.message, n: 1 });
      }
    }
    for (const v of bad.values())
      out.push({
        severity: 'warning',
        code: v.code,
        message: `${run.name}: ${v.message}${v.n > 1 ? ` (${v.n} places)` : ''}`,
        entityId: run.id,
      });
    if (allowed + trussOpen > 0 && bad.size === 0)
      out.push({
        severity: 'info',
        code: trussOpen > 0 && allowed === 0 ? 'FRAMING_TRUSS_WEB' : 'FRAMING_HOLES',
        message:
          trussOpen > 0 && allowed === 0
            ? `${run.name} passes through ${trussOpen} open web panel${trussOpen === 1 ? '' : 's'} of the floor trusses: no cutting needed`
            : `${run.name} is bored through ${allowed + trussOpen} framing member${allowed + trussOpen === 1 ? '' : 's'} with holes the code allows (${(hole / IN).toFixed(2).replace(/\.?0+$/, '')} in, at the middle of the depth)`,
        entityId: run.id,
      });
  }
  return out;
}
