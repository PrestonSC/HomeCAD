import { parseCoordinate, parseLength } from '@homecad/units';

/** What a tool is waiting to be told. */
export type Expected = 'length' | 'angle' | 'point' | 'size' | 'count' | 'spacing';

export type Entry =
  | { readonly kind: 'length'; readonly mm: number }
  | { readonly kind: 'angle'; readonly degrees: number }
  /** `@3',4'` is relative to the last point; `3',4'` is absolute. Values are millimetres: 2 (x, y) or 3 (x, y, z). */
  | { readonly kind: 'point'; readonly relative: boolean; readonly values: readonly number[] }
  | { readonly kind: 'count'; readonly n: number };

export type EntryResult =
  { readonly ok: true; readonly entry: Entry } | { readonly ok: false; readonly message: string };

export interface EntryUnits {
  readonly unitSystem: 'imperial' | 'metric';
}

const fail = (message: string): EntryResult => ({ ok: false, message });

/**
 * Reads what was typed into the command line, given what the tool is waiting for. Lengths take everything `parseLength` does
 * (`12' 6-1/2"`, `3.2m`, `450mm`, `8' - 3/4"`); a bare number is inches in an imperial project and millimetres in a metric one.
 * Points are `x,y` or `x,y,z`, with a leading `@` for "from the last point". Sizes are `w,h`.
 */
export function parseEntry(text: string, expected: Expected, units: EntryUnits): EntryResult {
  const t = text.trim();
  if (t === '') return fail('Type a value and press Enter');
  const defaultUnit = units.unitSystem === 'metric' ? 'mm' : 'in';

  switch (expected) {
    case 'angle': {
      const n = Number(t.replace(/°\s*$/, '').trim());
      return Number.isFinite(n)
        ? { ok: true, entry: { kind: 'angle', degrees: n } }
        : fail('Enter an angle in degrees, like 45');
    }
    case 'count': {
      const n = Number(t);
      return Number.isInteger(n) && n >= 1 && n <= 10_000
        ? { ok: true, entry: { kind: 'count', n } }
        : fail('Enter a whole number, 1 or more');
    }
    case 'length':
    case 'spacing': {
      // a point typed where a length is wanted (`@3',4'`) is allowed: tools use its distance or its parts
      if (t.includes(',')) return point(t, defaultUnit, 2);
      const r = parseLength(t, { defaultUnit });
      return r.ok ? { ok: true, entry: { kind: 'length', mm: r.value } } : fail(r.error.message);
    }
    case 'size': {
      const r = point(t, defaultUnit, 2);
      return r.ok && r.entry.kind === 'point' && r.entry.values.length === 2 && !r.entry.relative
        ? r
        : fail("Enter a width and a height, like 4',8'");
    }
    case 'point':
      return point(t, defaultUnit, 3);
  }
}

function point(text: string, defaultUnit: 'in' | 'mm', maxValues: number): EntryResult {
  const r = parseCoordinate(text, { defaultUnit });
  if (!r.ok) return fail(r.error.message);
  if (r.value.values.length > maxValues)
    return fail(`Expected ${maxValues === 2 ? 'x,y' : 'x,y or x,y,z'}`);
  return { ok: true, entry: { kind: 'point', relative: r.value.relative, values: r.value.values } };
}

/** Whether a key press should start typing into the command line (digits, signs, units, the `@` of a relative point). */
export const startsNumericEntry = (key: string): boolean =>
  key.length === 1 && /[0-9.'"@\-+*/,(]/.test(key);
