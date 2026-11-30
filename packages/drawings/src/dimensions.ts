import { worldTransformOf } from '@homecad/assemblies';
import {
  mat4TransformPoint,
  transformPoint,
  type Annotation,
  type GeomRef,
  type ProjectDocument,
  type Vec3,
} from '@homecad/core';
import type { ResolvedPart } from '@homecad/geometry';
import { formatLength, type FormatLengthOptions } from '@homecad/units';
import type { DrawItem, Vec2 } from './model';

const xy = (v: Vec3): Vec2 => ({ x: v.x, y: v.y });

/**
 * Where a reference points in the plan, or `null` when what it points at is gone or has no such feature
 * (the dimension is then "broken" and drawn as a red question mark).
 */
export function anchorOf(
  doc: ProjectDocument,
  parts: readonly ResolvedPart[],
  ref: GeomRef,
): Vec2 | null {
  if ('point' in ref) return xy(ref.point);
  const a = doc.assemblies[ref.entityId];
  if (a && !ref.roleKey) {
    const t = worldTransformOf(doc, a);
    if (a.type === 'wall') {
      const length = (a.params as { length?: number }).length ?? 0;
      const at = (d: number): Vec2 => xy(transformPoint(t, { x: d, y: 0, z: 0 }));
      if (ref.feature === 'start') return at(0);
      if (ref.feature === 'end') return at(length);
      if (ref.feature === 'mid' || ref.feature === 'center') return at(length / 2);
      return null;
    }
    if (a.type === 'opening') {
      const offset = (a.params as { offset?: number }).offset ?? 0;
      if (ref.feature === 'center' || ref.feature === 'mid')
        return xy(transformPoint(t, { x: offset, y: 0, z: 0 }));
      return null;
    }
    // any other assembly: the middle of its parts
    if (ref.feature === 'center' || ref.feature === 'mid') {
      const own = parts.filter((p) => p.assemblyId === a.id);
      if (own.length === 0) return null;
      const lo = { x: Infinity, y: Infinity };
      const hi = { x: -Infinity, y: -Infinity };
      for (const p of own) {
        lo.x = Math.min(lo.x, p.bbox.min.x);
        lo.y = Math.min(lo.y, p.bbox.min.y);
        hi.x = Math.max(hi.x, p.bbox.max.x);
        hi.y = Math.max(hi.y, p.bbox.max.y);
      }
      return { x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2 };
    }
    return null;
  }
  const id = ref.roleKey ? `${ref.entityId}#${ref.roleKey}` : ref.entityId;
  const part = parts.find((p) => p.id === id);
  if (!part) return null;
  if (ref.feature === 'center' || ref.feature === 'mid')
    return {
      x: (part.bbox.min.x + part.bbox.max.x) / 2,
      y: (part.bbox.min.y + part.bbox.max.y) / 2,
    };
  if ((ref.feature === 'start' || ref.feature === 'end') && part.dims.kind === 'linear') {
    const x = ref.feature === 'start' ? 0 : part.dims.length;
    return xy(mat4TransformPoint(part.worldTransform, { x, y: 0, z: 0 }));
  }
  return null;
}

export interface ResolvedDimension {
  readonly id: string;
  readonly a: Vec2;
  readonly b: Vec2;
  /** Which way the measurement runs: a unit vector. */
  readonly dir: Vec2;
  readonly value: number;
  readonly text: string;
  readonly offset: number;
}
export interface BrokenDimension {
  readonly id: string;
  readonly broken: true;
  /** What could still be placed, so the "?" lands near the dimension. */
  readonly near: Vec2 | null;
}

/** A dimension's two ends and value, measured now. */
export function resolveDimension(
  doc: ProjectDocument,
  parts: readonly ResolvedPart[],
  ann: Annotation,
  format: FormatLengthOptions = {},
): ResolvedDimension | BrokenDimension {
  const refs = ann.refs ?? [];
  const pts = refs.map((r) => anchorOf(doc, parts, r));
  const [a, b] = pts;
  if (refs.length < 2 || !a || !b)
    return {
      id: ann.id,
      broken: true,
      // with nothing left to place it by: where it was saved, else the plan's origin, so it is never silently lost
      near: a ?? b ?? (ann.position ? xy(ann.position) : { x: 0, y: 0 }),
    };
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let dir: Vec2;
  if (ann.style === 'aligned') {
    const len = Math.hypot(dx, dy) || 1;
    dir = { x: dx / len, y: dy / len };
  } else
    dir =
      Math.abs(dx) >= Math.abs(dy)
        ? { x: Math.sign(dx) || 1, y: 0 }
        : { x: 0, y: Math.sign(dy) || 1 };
  const value = Math.abs(dx * dir.x + dy * dir.y);
  return {
    id: ann.id,
    a,
    b,
    dir,
    value,
    text: ann.textOverride ?? formatLength(value, { style: 'drafting', ...format }),
    offset: ann.offset ?? 450,
  };
}

export const isBroken = (d: ResolvedDimension | BrokenDimension): d is BrokenDimension =>
  'broken' in d;

/** The lines of one dimension: extension lines, the dimension line with ticks, and the text above it. */
export function dimensionItems(
  d: ResolvedDimension | BrokenDimension,
  textSize: number,
): DrawItem[] {
  if (isBroken(d)) {
    if (!d.near) return [];
    return [
      {
        t: 'text',
        at: d.near,
        text: '?',
        size: textSize * 1.5,
        rotation: 0,
        anchor: 'middle',
        color: '#d00',
        ref: d.id,
      },
    ];
  }
  const n = { x: -d.dir.y, y: d.dir.x }; // the side the dimension line sits on
  const o = d.offset;
  const side = o >= 0 ? 1 : -1;
  const gap = 60 * side;
  const lineA = { x: d.a.x + n.x * o, y: d.a.y + n.y * o };
  // the far end sits where the same offset line meets the measuring direction
  const along = (d.b.x - d.a.x) * d.dir.x + (d.b.y - d.a.y) * d.dir.y;
  const lineB = { x: lineA.x + d.dir.x * along, y: lineA.y + d.dir.y * along };
  const reach = (p: Vec2): Vec2 => ({
    x: p.x + n.x * (o + (o >= 0 ? 90 : -90)),
    y: p.y + n.y * (o + (o >= 0 ? 90 : -90)),
  });
  // extension lines run from near the measured point to just past the dimension line, along the offset direction
  const extA: Vec2 = { x: d.a.x + n.x * gap, y: d.a.y + n.y * gap };
  const extB: Vec2 = { x: d.b.x + n.x * gap, y: d.b.y + n.y * gap };
  const mid = { x: (lineA.x + lineB.x) / 2, y: (lineA.y + lineB.y) / 2 };
  const tick = 90;
  const tickAt = (p: Vec2): DrawItem => ({
    t: 'poly',
    pts: [
      { x: p.x - (d.dir.x + n.x) * tick * 0.5, y: p.y - (d.dir.y + n.y) * tick * 0.5 },
      { x: p.x + (d.dir.x + n.x) * tick * 0.5, y: p.y + (d.dir.y + n.y) * tick * 0.5 },
    ],
    closed: false,
    stroke: { cls: 'profile' },
    zOrder: 5,
    ref: d.id,
  });
  const line = (pts: Vec2[], cls: 'dim' | 'profile' = 'dim'): DrawItem => ({
    t: 'poly',
    pts,
    closed: false,
    stroke: { cls },
    zOrder: 5,
    ref: d.id,
  });
  const angle = Math.atan2(d.dir.y, d.dir.x);
  const upright =
    angle > Math.PI / 2 + 1e-6 || angle <= -Math.PI / 2 + 1e-6 ? angle + Math.PI : angle;
  return [
    line([extA, reach(d.a)]),
    line([extB, reach(d.b)]),
    line([lineA, lineB]),
    tickAt(lineA),
    tickAt(lineB),
    {
      t: 'text',
      at: { x: mid.x + n.x * textSize * 0.4 * side, y: mid.y + n.y * textSize * 0.4 * side },
      text: d.text,
      size: textSize,
      rotation: upright,
      anchor: 'middle',
      ref: d.id,
    },
  ];
}
