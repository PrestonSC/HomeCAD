import { MM_PER_INCH, MM_PER_UNIT } from './constants';
import { formatNumber, gcd } from './number-format';

export type LengthStyle =
  /** `12' 3-5/8"`  (default) */
  | 'feet-inches'
  /** `12'-3 5/8"` architectural drafting style; inches always shown */
  | 'drafting'
  /** `147-5/8"` */
  | 'inches';

export interface FormatLengthOptions {
  readonly system?: 'imperial' | 'metric';
  /** Imperial denominator: round to the nearest 1/16, 1/32 or 1/64 inch. Default 16. */
  readonly precision?: 16 | 32 | 64;
  readonly style?: LengthStyle;
  /** Metric output unit. Default `mm`. */
  readonly metricUnit?: 'mm' | 'cm' | 'm';
  /** Metric decimals. Defaults: mm 0, cm 1, m 3. */
  readonly metricDecimals?: number;
}

const DEFAULT_METRIC_DECIMALS = { mm: 0, cm: 1, m: 3 } as const;

export function formatLength(mm: number, options: FormatLengthOptions = {}): string {
  if (!Number.isFinite(mm)) return String(mm);
  return options.system === 'metric' ? formatMetric(mm, options) : formatImperial(mm, options);
}

function formatMetric(mm: number, options: FormatLengthOptions): string {
  const unit = options.metricUnit ?? 'mm';
  const decimals = options.metricDecimals ?? DEFAULT_METRIC_DECIMALS[unit];
  return `${formatNumber(mm / MM_PER_UNIT[unit], decimals, false)} ${unit}`;
}

interface ImperialParts {
  readonly negative: boolean;
  readonly feet: number;
  readonly inches: number; // whole inches 0–11
  readonly fracNum: number; // reduced; 0 when none
  readonly fracDen: number;
  readonly totalWholeInches: number;
}

export function splitImperial(mm: number, precision: 16 | 32 | 64 = 16): ImperialParts {
  // The epsilon keeps exact halves (e.g. 1/32" at 1/16 precision) rounding consistently.
  const units = Math.round((Math.abs(mm) / MM_PER_INCH) * precision + 1e-9);
  const totalWholeInches = Math.floor(units / precision);
  const rem = units % precision;
  const g = rem === 0 ? 1 : gcd(rem, precision);
  return {
    negative: mm < 0 && units > 0,
    feet: Math.floor(totalWholeInches / 12),
    inches: totalWholeInches % 12,
    fracNum: rem / g,
    fracDen: rem === 0 ? 1 : precision / g,
    totalWholeInches,
  };
}

function formatImperial(mm: number, options: FormatLengthOptions): string {
  const style = options.style ?? 'feet-inches';
  const p = splitImperial(mm, options.precision ?? 16);
  const frac = p.fracNum > 0 ? `${p.fracNum}/${p.fracDen}` : '';
  const sign = p.negative ? '-' : '';

  if (style === 'inches') {
    const whole = p.totalWholeInches;
    if (frac) return `${sign}${whole > 0 ? `${whole}-` : ''}${frac}"`;
    return `${sign}${whole}"`;
  }

  if (style === 'drafting') {
    return `${sign}${p.feet}'-${p.inches}${frac ? ` ${frac}` : ''}"`;
  }

  // feet-inches
  const inchPart = p.inches > 0 ? (frac ? `${p.inches}-${frac}` : `${p.inches}`) : frac;
  if (p.feet === 0) return `${sign}${inchPart || '0'}"`;
  return inchPart ? `${sign}${p.feet}' ${inchPart}"` : `${sign}${p.feet}'`;
}

/** `12.375"` — decimal inches, for fields where fractions are unwanted. */
export function formatDecimalInches(mm: number, decimals = 3): string {
  return `${formatNumber(mm / MM_PER_INCH, decimals, false)}"`;
}
