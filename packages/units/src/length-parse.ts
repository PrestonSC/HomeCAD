import { MM_PER_UNIT, type LengthUnit } from './constants';
import { err, ok, type ParseError, type Result } from './result';

export interface ParseLengthOptions {
  /** Unit for bare numbers such as `3/4` or `12.5`. Default `in` (the imperial UI default). */
  readonly defaultUnit?: LengthUnit;
}

/**
 * Accepted input (all return millimetres):
 *   12'6"   12' 6-1/2"   12'-6 1/2"   150.5"   6'   6' 0"   0.5"   3/4   -0' 1/2"
 *   3.2m   450mm   45cm   2yd
 *   8' - 3/4"   2 * 3'   (4' + 6")/2   8'/2   -(3' + 1")
 *
 * Rules worth knowing:
 *  - `12'6"`, `12' 6"` and `12'-6"` (hyphen with NO spaces) are feet-and-inches composites.
 *    A minus with spaces on both sides (`12' - 6"`) is subtraction.
 *  - `3/4` and `6-1/2` / `6 1/2` (integer, then adjacent fraction) are fractions/mixed numbers.
 *    `10 - 1/2` (spaces) is subtraction; `10-1/2` (no spaces) is the mixed number 10-1/2.
 *  - A bare number is a scalar until it meets a length: `12' + 6` adds 6 default units.
 */
export function parseLength(
  input: string,
  options: ParseLengthOptions = {},
): Result<number, ParseError> {
  const defaultUnit = options.defaultUnit ?? 'in';
  const p = new Parser(input, defaultUnit);
  try {
    const v = p.parseAll();
    return ok(v.isLength ? v.v : v.v * MM_PER_UNIT[defaultUnit]);
  } catch (e) {
    if (e instanceof Failure) return err({ message: e.message, position: e.position });
    throw e;
  }
}

export interface Coordinate {
  readonly relative: boolean;
  /** 2 or 3 values in millimetres. */
  readonly values: readonly number[];
}

/** `@3',4'` (relative), `3',4'`, `3',4',8'` (absolute 3D). */
export function parseCoordinate(
  input: string,
  options: ParseLengthOptions = {},
): Result<Coordinate, ParseError> {
  const trimmedStart = input.length - input.trimStart().length;
  let body = input.trim();
  let offset = trimmedStart;
  let relative = false;
  if (body.startsWith('@')) {
    relative = true;
    body = body.slice(1);
    offset += 1;
  }
  const parts = body.split(',');
  if (parts.length < 2 || parts.length > 3) {
    return err({ message: 'Expected 2 or 3 comma-separated values', position: offset });
  }
  const values: number[] = [];
  let cursor = offset;
  for (const part of parts) {
    const r = parseLength(part, options);
    if (!r.ok) return err({ message: r.error.message, position: cursor + r.error.position });
    values.push(r.value);
    cursor += part.length + 1;
  }
  return ok({ relative, values });
}

// ───────────────────────────── implementation ─────────────────────────────

class Failure extends Error {
  constructor(
    message: string,
    readonly position: number,
  ) {
    super(message);
  }
}

interface Val {
  /** millimetres when `isLength`, otherwise a plain scalar */
  readonly v: number;
  readonly isLength: boolean;
}

const UNIT_WORDS: ReadonlyArray<readonly [string, LengthUnit]> = [
  ['inches', 'in'],
  ['inch', 'in'],
  ['feet', 'ft'],
  ['foot', 'ft'],
  ['yards', 'yd'],
  ['yard', 'yd'],
  ['mm', 'mm'],
  ['cm', 'cm'],
  ['in', 'in'],
  ['ft', 'ft'],
  ['yd', 'yd'],
  ['m', 'm'],
];

const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';
const isLetter = (c: string | undefined): boolean => c !== undefined && /[A-Za-z]/.test(c);
const isSpace = (c: string | undefined): boolean => c === ' ' || c === '\t';

class Parser {
  private pos = 0;

  constructor(
    private readonly src: string,
    private readonly defaultUnit: LengthUnit,
  ) {}

  parseAll(): Val {
    this.skipWs();
    if (this.pos >= this.src.length) this.fail('Empty input');
    const v = this.addExpr();
    this.skipWs();
    if (this.pos < this.src.length) this.fail(`Unexpected '${this.src[this.pos]}'`);
    return v;
  }

  private fail(message: string, position = this.pos): never {
    throw new Failure(message, position);
  }

  private skipWs(): void {
    while (isSpace(this.src[this.pos])) this.pos++;
  }

  private addExpr(): Val {
    let left = this.mulExpr();
    for (;;) {
      const save = this.pos;
      this.skipWs();
      const c = this.src[this.pos];
      if (c === '+' || c === '-') {
        this.pos++;
        const right = this.mulExpr();
        left = this.combineAdd(left, right, c === '-');
      } else {
        this.pos = save;
        return left;
      }
    }
  }

  private combineAdd(a: Val, b: Val, subtract: boolean): Val {
    // A bare number meeting a length takes the default unit.
    const toLen = (x: Val): Val =>
      x.isLength ? x : { v: x.v * MM_PER_UNIT[this.defaultUnit], isLength: true };
    if (a.isLength !== b.isLength) {
      a = toLen(a);
      b = toLen(b);
    }
    return { v: subtract ? a.v - b.v : a.v + b.v, isLength: a.isLength };
  }

  private mulExpr(): Val {
    let left = this.unary();
    for (;;) {
      const save = this.pos;
      this.skipWs();
      const c = this.src[this.pos];
      if (c === '*' || c === '/') {
        const at = this.pos;
        this.pos++;
        const right = this.unary();
        if (c === '*') {
          if (left.isLength && right.isLength) this.fail('Cannot multiply two lengths', at);
          left = { v: left.v * right.v, isLength: left.isLength || right.isLength };
        } else {
          if (right.v === 0) this.fail('Division by zero', at);
          if (!left.isLength && right.isLength) this.fail('Cannot divide a number by a length', at);
          left = { v: left.v / right.v, isLength: left.isLength && !right.isLength };
        }
      } else {
        this.pos = save;
        return left;
      }
    }
  }

  private unary(): Val {
    this.skipWs();
    const c = this.src[this.pos];
    if (c === '-') {
      this.pos++;
      const v = this.unary();
      return { v: -v.v, isLength: v.isLength };
    }
    if (c === '+') {
      this.pos++;
      return this.unary();
    }
    return this.primary();
  }

  private primary(): Val {
    this.skipWs();
    if (this.src[this.pos] === '(') {
      const open = this.pos;
      this.pos++;
      const v = this.addExpr();
      this.skipWs();
      if (this.src[this.pos] !== ')') this.fail("Missing closing ')'", open);
      this.pos++;
      return v;
    }
    return this.quantity();
  }

  private quantity(): Val {
    const n = this.number();
    const unit = this.unit();
    if (unit === null) return { v: n, isLength: false };
    let mm = n * MM_PER_UNIT[unit];
    if (unit === 'ft') mm += this.inchContinuation();
    return { v: mm, isLength: true };
  }

  /** After `12'`: optionally `6"`, ` 6-1/2"`, `-6 1/2"`, or a bare number meaning inches. */
  private inchContinuation(): number {
    const save = this.pos;
    let p = this.pos;
    let hadSpace = false;
    while (isSpace(this.src[p])) {
      p++;
      hadSpace = true;
    }
    if (this.src[p] === '-' && !hadSpace) p++; // `12'-6"`
    if (!isDigit(this.src[p]) && !(this.src[p] === '.' && isDigit(this.src[p + 1]))) return 0;
    this.pos = p;
    try {
      const n = this.number();
      const unit = this.unit();
      if (unit === null || unit === 'in') return n * MM_PER_UNIT.in;
    } catch (e) {
      if (!(e instanceof Failure)) throw e;
    }
    this.pos = save; // not a continuation (e.g. `2' 3'`): leave it for the caller
    return 0;
  }

  private number(): number {
    const start = this.pos;
    let p = this.pos;
    while (isDigit(this.src[p])) p++;
    const intEnd = p;
    let isInt = true;
    if (this.src[p] === '.' && isDigit(this.src[p + 1])) {
      isInt = false;
      p++;
      while (isDigit(this.src[p])) p++;
    }
    if (p === start || (intEnd === start && isInt)) this.fail('Expected a number', start);
    let value = parseFloat(this.src.slice(start, p));
    this.pos = p;
    if (!isInt) return value;

    // `3/4` (adjacent fraction)
    if (this.src[p] === '/' && isDigit(this.src[p + 1])) {
      const d = this.digits(p + 1);
      if (d.value === 0) this.fail('Zero denominator', p + 1);
      this.pos = d.end;
      return value / d.value;
    }
    // `6 1/2` or `6-1/2` (mixed number)
    let q = p;
    if (this.src[q] === '-') q++;
    else while (isSpace(this.src[q])) q++;
    if (q > p && isDigit(this.src[q])) {
      const num = this.digits(q);
      if (this.src[num.end] === '/' && isDigit(this.src[num.end + 1])) {
        const den = this.digits(num.end + 1);
        if (den.value === 0) this.fail('Zero denominator', num.end + 1);
        value += num.value / den.value;
        this.pos = den.end;
      }
    }
    return value;
  }

  private digits(from: number): { value: number; end: number } {
    let e = from;
    while (isDigit(this.src[e])) e++;
    return { value: parseInt(this.src.slice(from, e), 10), end: e };
  }

  private unit(): LengthUnit | null {
    let p = this.pos;
    while (isSpace(this.src[p])) p++;
    const c = this.src[p];
    if (c === "'" || c === '′') {
      this.pos = p + 1;
      return 'ft';
    }
    if (c === '"' || c === '″') {
      this.pos = p + 1;
      return 'in';
    }
    for (const [word, unit] of UNIT_WORDS) {
      if (
        this.src.slice(p, p + word.length).toLowerCase() === word &&
        !isLetter(this.src[p + word.length])
      ) {
        this.pos = p + word.length;
        return unit;
      }
    }
    return null;
  }
}
