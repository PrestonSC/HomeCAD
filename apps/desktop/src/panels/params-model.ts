import type { z } from 'zod';

export type LeafKind =
  'length' | 'angle' | 'number' | 'text' | 'item' | 'bool' | 'select' | 'color';

export interface Leaf {
  /** Where it lives in the params: `['joists', 'spacing']`. */
  readonly path: readonly string[];
  readonly label: string;
  readonly kind: LeafKind;
  readonly value: unknown;
  readonly options?: readonly string[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Schema = any;

const NOT_A_LENGTH =
  /(^|[a-z])(count|plies|rows|edgeIndex|perJoistCrossing|compaction|percent)$|^(count|plies|rows|compaction)$/i;
// `meets` is the id of the wall at the other end of a joint: nothing to type
const SKIP = new Set(['outline', 'path', 'gates', 'base', 'border', 'patternOrigin', 'meets']);

/** Settings that are about how pieces join, rarely changed by hand: shown under "Advanced", out of the way. */
export const isAdvanced = (leaf: { readonly path: readonly string[] }): boolean =>
  ['ends', 'tees', 'joins'].includes(leaf.path[0] ?? '');

const humanize = (key: string): string =>
  key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

function unwrap(s: Schema): Schema {
  let cur = s;
  for (let i = 0; i < 8; i++) {
    const t = cur?.def?.type;
    if (t === 'default' || t === 'optional' || t === 'nullable' || t === 'readonly')
      cur = cur.def.innerType;
    else break;
  }
  return cur;
}

/**
 * The values of an assembly's params that a person can edit, found by walking the generator's own schema alongside the values:
 * numbers (lengths, angles, counts), switches, choices (enums and the kind of a union) and catalog item ids. Lists and shapes
 * (outlines, paths, gates) are left to their own editors.
 */
export function leavesOf(schema: z.ZodType, params: unknown): Leaf[] {
  const out: Leaf[] = [];
  walk(unwrap(schema), params, [], out);
  return out;
}

function walk(schema: Schema, value: unknown, path: string[], out: Leaf[]): void {
  const s = unwrap(schema);
  const type = s?.def?.type;
  if (type === 'object') {
    const obj = (value ?? {}) as Record<string, unknown>;
    for (const [key, child] of Object.entries(s.def.shape as Record<string, Schema>)) {
      if (SKIP.has(key)) continue;
      leaf(child, obj[key], [...path, key], out);
    }
  } else if (type === 'union' && s.def.discriminator) {
    const disc = s.def.discriminator as string;
    const obj = (value ?? {}) as Record<string, unknown>;
    const options = (s.def.options as Schema[]).map((o) => ({
      o,
      lit: unwrap(o.def.shape[disc]).def.values?.[0] as string,
    }));
    const current = options.find((x) => x.lit === obj[disc]) ?? options[0];
    if (!current) return;
    out.push({
      path: [...path, disc],
      label: path.length === 0 ? humanize(disc) : humanize(path.at(-1)!),
      kind: 'select',
      value: obj[disc],
      options: options.map((x) => x.lit),
    });
    for (const [key, child] of Object.entries(current.o.def.shape as Record<string, Schema>)) {
      if (key === disc || SKIP.has(key)) continue;
      leaf(child, obj[key], [...path, key], out);
    }
  }
}

function leaf(schema: Schema, value: unknown, path: string[], out: Leaf[]): void {
  const s = unwrap(schema);
  const type = s?.def?.type;
  const key = path.at(-1)!;
  const label =
    path.length > 1 ? `${humanize(path[0]!)} ${humanize(key).toLowerCase()}` : humanize(key);
  if (type === 'object' || (type === 'union' && s.def.discriminator)) {
    // a nullable group that is switched off shows nothing; one that is on shows its fields
    if (value !== null && value !== undefined) walk(s, value, path, out);
    return;
  }
  if (type === 'number') {
    const kind: LeafKind = /angle/i.test(key)
      ? 'angle'
      : NOT_A_LENGTH.test(key)
        ? 'number'
        : 'length';
    out.push({ path, label, kind, value });
  } else if (type === 'boolean') out.push({ path, label, kind: 'bool', value });
  else if (type === 'enum')
    out.push({ path, label, kind: 'select', value, options: s.options as string[] });
  else if (type === 'string')
    out.push({
      path,
      label,
      kind: /(^item$|Item$)/.test(key) ? 'item' : /colou?r$/i.test(key) ? 'color' : 'text',
      value,
    });
  else if (type === 'union') {
    // `'auto' | number`: shown as text so either can be typed
    out.push({ path, label, kind: 'text', value });
  }
}

/** The `assembly.updateParams` patch that sets one value: the whole top-level entry, with the change inside it. */
export function patchFor(
  params: Record<string, unknown>,
  path: readonly string[],
  value: unknown,
): Record<string, unknown> {
  const [head, ...rest] = path;
  if (head === undefined) return {};
  if (rest.length === 0) return { [head]: value };
  const copy = structuredClone(params[head]) as Record<string, unknown>;
  let at = copy;
  for (const k of rest.slice(0, -1)) {
    at[k] = { ...((at[k] as Record<string, unknown>) ?? {}) };
    at = at[k] as Record<string, unknown>;
  }
  at[rest.at(-1)!] = value;
  return { [head]: copy };
}

/** A rectangle's width and depth, when the outline is an axis-aligned rectangle; otherwise `null`. */
export function rectSize(
  outline: unknown,
): { w: number; h: number; x0: number; y0: number } | null {
  const ring = (outline as { outer?: Array<{ x: number; y: number }> } | undefined)?.outer;
  if (!ring || ring.length !== 4) return null;
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const ok = ring.every((p) => (p.x === x0 || p.x === x1) && (p.y === y0 || p.y === y1));
  return ok && x1 > x0 && y1 > y0 ? { w: x1 - x0, h: y1 - y0, x0, y0 } : null;
}

export const rectOutline = (x0: number, y0: number, w: number, h: number) => ({
  outer: [
    { x: x0, y: y0 },
    { x: x0 + w, y: y0 },
    { x: x0 + w, y: y0 + h },
    { x: x0, y: y0 + h },
  ],
});

/** Total length of a polyline, mm. */
export function pathLength(path: unknown): number {
  const pts = (path as Array<{ x: number; y: number; z?: number }> | undefined) ?? [];
  let sum = 0;
  for (let i = 1; i < pts.length; i++)
    sum += Math.hypot(
      pts[i]!.x - pts[i - 1]!.x,
      pts[i]!.y - pts[i - 1]!.y,
      (pts[i]!.z ?? 0) - (pts[i - 1]!.z ?? 0),
    );
  return sum;
}
