import {
  Part,
  quatRotationZ,
  quatYaw,
  type PartDims,
  type ProjectSettings,
  type Transform,
} from '@homecad/core';
import { formatLength, parseLength } from '@homecad/units';
import type { z } from 'zod';

export type Widget = 'text' | 'multiline' | 'checkbox' | 'select' | 'length' | 'angle' | 'readonly';

export interface FieldSpec {
  readonly key: string;
  readonly label: string;
  readonly widget: Widget;
}

/** Strips `optional`/`nullable`/`default` wrappers to reach the real type. */
function unwrap(schema: z.ZodType): z.ZodType {
  let s = schema;
  for (let i = 0; i < 8; i++) {
    const t = s.def.type as string;
    if (t === 'optional' || t === 'nullable' || t === 'default')
      s = (s as unknown as { unwrap(): z.ZodType }).unwrap();
    else break;
  }
  return s;
}

/** The widget a zod type calls for, unless the UI metadata says otherwise (`overrides`). */
export function widgetFor(schema: z.ZodType): Widget {
  switch (unwrap(schema).def.type as string) {
    case 'string':
      return 'text';
    case 'number':
      return 'text';
    case 'boolean':
      return 'checkbox';
    case 'enum':
      return 'select';
    default:
      return 'readonly';
  }
}

/** Display metadata for fields that need more than their type tells us (ui-ux.md §6). */
export const UI_META: Readonly<Record<string, { label: string; widget?: Widget }>> = {
  name: { label: 'Name' },
  notes: { label: 'Notes', widget: 'multiline' },
  hidden: { label: 'Hidden' },
  locked: { label: 'Locked' },
};

/**
 * The generic fields every entity shares, built from the zod schema: which keys exist and what type each is comes from
 * `Part.shape`; labels and exceptions from `UI_META`. A new boolean or string field added to the schema and to `UI_META`
 * appears without writing any form code.
 */
export function baseFields(): FieldSpec[] {
  const shape = Part.shape as Record<string, z.ZodType>;
  return Object.entries(UI_META).flatMap(([key, meta]) => {
    const schema = shape[key];
    if (!schema) return [];
    return [{ key, label: meta.label, widget: meta.widget ?? widgetFor(schema) }];
  });
}

// ───────────────────────────── values ─────────────────────────────

export type UnitSettings = Pick<ProjectSettings, 'unitSystem' | 'imperialPrecision'>;

export const showLength = (mm: number, u: UnitSettings): string =>
  formatLength(mm, { system: u.unitSystem, precision: u.imperialPrecision });

export function readLength(
  text: string,
  u: UnitSettings,
): { ok: true; mm: number } | { ok: false; message: string } {
  const r = parseLength(text, { defaultUnit: u.unitSystem === 'metric' ? 'mm' : 'in' });
  return r.ok ? { ok: true, mm: r.value } : { ok: false, message: r.error.message };
}

export const AXES = ['x', 'y', 'z'] as const;
export type Axis = (typeof AXES)[number];

export const withPosition = (t: Transform, axis: Axis, mm: number): Transform => ({
  ...t,
  position: { ...t.position, [axis]: mm },
});

export const yawDegrees = (t: Transform): number =>
  Math.round(((quatYaw(t.rotation) * 180) / Math.PI) * 1000) / 1000;

/** Turning about the vertical axis is the rotation people edit by hand; other angles come from tools. */
export const withYawDegrees = (t: Transform, deg: number): Transform => ({
  ...t,
  rotation: quatRotationZ((deg * Math.PI) / 180),
});

export function readAngle(
  text: string,
): { ok: true; deg: number } | { ok: false; message: string } {
  const n = Number(text.replace(/°\s*$/, '').trim());
  return text.trim() !== '' && Number.isFinite(n)
    ? { ok: true, deg: n }
    : { ok: false, message: 'Enter a number of degrees' };
}

/** A one-line description of a part's size for the read-only fields. */
export function describeDims(dims: PartDims, u: UnitSettings): string {
  switch (dims.kind) {
    case 'linear':
      return `Length ${showLength(dims.length, u)}`;
    case 'sheet':
    case 'cutUnit':
      return `${dims.kind === 'sheet' ? 'Sheet' : 'Cut piece'}, ${dims.outline.outer.length} corners`;
    case 'unit':
      return 'Whole unit';
    case 'bulk':
      return 'Bulk volume';
    case 'coverage':
      return 'Surface coverage';
  }
}
