import { RAD_PER_DEG } from './constants';
import { formatNumber } from './number-format';
import { err, ok, type ParseError, type Result } from './result';

export interface ParseAngleOptions {
  /** Unit for bare numbers. Default degrees. */
  readonly defaultUnit?: 'deg' | 'rad';
}

const NUM = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
// 45 | 45° | 45deg | 1.2rad | 12°30'15" | 12° 30' | 12deg30'15"
const DMS_RE = new RegExp(
  `^([+-]?)${NUM}\\s*(?:°|deg(?:rees?)?)(?:\\s*${NUM}\\s*['′](?:\\s*${NUM}\\s*["″])?)?$`,
  'i',
);
const BARE_RE = new RegExp(`^([+-]?)${NUM}$`);
const RAD_RE = new RegExp(`^([+-]?)${NUM}\\s*rad(?:ians?)?$`, 'i');

/** Parses an angle to radians. */
export function parseAngle(
  input: string,
  options: ParseAngleOptions = {},
): Result<number, ParseError> {
  const s = input.trim();
  if (s === '') return err({ message: 'Empty input', position: 0 });
  let m = DMS_RE.exec(s);
  if (m) {
    const [, sign, d, min, sec] = m;
    const deg = Number(d) + Number(min ?? 0) / 60 + Number(sec ?? 0) / 3600;
    return ok((sign === '-' ? -1 : 1) * deg * RAD_PER_DEG);
  }
  m = RAD_RE.exec(s);
  if (m) return ok((m[1] === '-' ? -1 : 1) * Number(m[2]));
  m = BARE_RE.exec(s);
  if (m) {
    const v = (m[1] === '-' ? -1 : 1) * Number(m[2]);
    return ok(options.defaultUnit === 'rad' ? v : v * RAD_PER_DEG);
  }
  return err({ message: `Cannot parse angle '${s}'`, position: 0 });
}

export interface FormatAngleOptions {
  readonly unit?: 'deg' | 'rad' | 'dms';
  readonly decimals?: number;
}

export function formatAngle(rad: number, options: FormatAngleOptions = {}): string {
  const unit = options.unit ?? 'deg';
  const decimals = options.decimals ?? 2;
  if (unit === 'rad') return `${formatNumber(rad, decimals + 2, false)} rad`;
  const deg = rad / RAD_PER_DEG;
  if (unit === 'deg') return `${formatNumber(deg, decimals, false)}°`;
  // dms: carry-safe rounding to whole seconds
  const totalSec = Math.round(Math.abs(deg) * 3600);
  const d = Math.floor(totalSec / 3600);
  const min = Math.floor((totalSec % 3600) / 60);
  const sec = totalSec % 60;
  return `${deg < 0 && totalSec > 0 ? '-' : ''}${d}°${min}'${sec}"`;
}

// ───────────────────────────── roof pitch / slope ─────────────────────────────

export interface ParsePitchOptions {
  /** Run used for `rise/run` notation. Default 12. */
  readonly run?: number;
}

/**
 * Roof pitch or slope to an angle in radians. Accepts `6/12`, `6:12`, `6 in 12`,
 * bare `6` (rise per 12), `50%` (rise per 100), or any angle (`26.57°`).
 */
export function parsePitch(
  input: string,
  options: ParsePitchOptions = {},
): Result<number, ParseError> {
  const s = input.trim();
  const defaultRun = options.run ?? 12;
  let m = new RegExp(`^${NUM}\\s*(?:/|:|\\s+in\\s+)\\s*${NUM}$`, 'i').exec(s);
  if (m) {
    const run = Number(m[2]);
    if (run === 0)
      return err({ message: 'Run must not be zero', position: s.length - m[2]!.length });
    return ok(Math.atan(Number(m[1]) / run));
  }
  m = new RegExp(`^${NUM}\\s*%$`).exec(s);
  if (m) return ok(Math.atan(Number(m[1]) / 100));
  if (/°|deg|rad|['′"″]/i.test(s)) return parseAngle(s);
  m = new RegExp(`^${NUM}$`).exec(s);
  if (m) return ok(Math.atan(Number(m[1]) / defaultRun));
  return err({ message: `Cannot parse pitch '${s}'`, position: 0 });
}

export interface FormatPitchOptions {
  readonly run?: number;
  readonly decimals?: number;
}

/** `6/12`, `4.5/12`. Angles at or past vertical fall back to degrees. */
export function formatPitch(rad: number, options: FormatPitchOptions = {}): string {
  const run = options.run ?? 12;
  if (Math.abs(rad) >= Math.PI / 2 - 1e-9) return formatAngle(rad);
  return `${formatNumber(Math.tan(rad) * run, options.decimals ?? 2, false)}/${run}`;
}

/** Slope as a percentage of rise over run (`2%`). */
export function formatPercentSlope(rad: number, decimals = 1): string {
  return `${formatNumber(Math.tan(rad) * 100, decimals, false)}%`;
}

/** Slope (rise/run) to an angle, for terrain and drainage. */
export const slopeToAngle = (riseOverRun: number): number => Math.atan(riseOverRun);
