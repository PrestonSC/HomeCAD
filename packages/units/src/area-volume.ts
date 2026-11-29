import {
  MM2_PER_ACRE,
  MM2_PER_HECTARE,
  MM2_PER_SQFT,
  MM2_PER_SQIN,
  MM2_PER_SQM,
  MM2_PER_SQYD,
  MM3_PER_CUFT,
  MM3_PER_CUIN,
  MM3_PER_CUM,
  MM3_PER_CUYD,
  MM3_PER_LITRE,
  MM3_PER_US_GALLON,
} from './constants';
import { formatNumber } from './number-format';

export type AreaUnit = 'sqin' | 'sqft' | 'sqyd' | 'acre' | 'sqm' | 'ha' | 'auto';
export type VolumeUnit = 'cuin' | 'cuft' | 'cuyd' | 'gal' | 'l' | 'm3' | 'auto';

export interface FormatAreaOptions {
  readonly system?: 'imperial' | 'metric';
  readonly unit?: AreaUnit;
  readonly decimals?: number;
}
export interface FormatVolumeOptions {
  readonly system?: 'imperial' | 'metric';
  readonly unit?: VolumeUnit;
  readonly decimals?: number;
}

const AREA: Record<Exclude<AreaUnit, 'auto'>, { per: number; label: string }> = {
  sqin: { per: MM2_PER_SQIN, label: 'sq in' },
  sqft: { per: MM2_PER_SQFT, label: 'sq ft' },
  sqyd: { per: MM2_PER_SQYD, label: 'sq yd' },
  acre: { per: MM2_PER_ACRE, label: 'acres' },
  sqm: { per: MM2_PER_SQM, label: 'm²' },
  ha: { per: MM2_PER_HECTARE, label: 'ha' },
};
const VOLUME: Record<Exclude<VolumeUnit, 'auto'>, { per: number; label: string }> = {
  cuin: { per: MM3_PER_CUIN, label: 'cu in' },
  cuft: { per: MM3_PER_CUFT, label: 'cu ft' },
  cuyd: { per: MM3_PER_CUYD, label: 'cu yd' },
  gal: { per: MM3_PER_US_GALLON, label: 'gal' },
  l: { per: MM3_PER_LITRE, label: 'L' },
  m3: { per: MM3_PER_CUM, label: 'm³' },
};

export function pickAreaUnit(
  mm2: number,
  system: 'imperial' | 'metric',
): Exclude<AreaUnit, 'auto'> {
  const a = Math.abs(mm2);
  if (system === 'metric') return a >= MM2_PER_HECTARE ? 'ha' : 'sqm';
  if (a >= MM2_PER_ACRE) return 'acre';
  return a < MM2_PER_SQFT ? 'sqin' : 'sqft';
}

export function pickVolumeUnit(
  mm3: number,
  system: 'imperial' | 'metric',
): Exclude<VolumeUnit, 'auto'> {
  const v = Math.abs(mm3);
  if (system === 'metric') return v >= MM3_PER_CUM ? 'm3' : 'l';
  if (v >= MM3_PER_CUYD) return 'cuyd';
  return v < MM3_PER_CUFT ? 'cuin' : 'cuft';
}

export function formatArea(mm2: number, options: FormatAreaOptions = {}): string {
  const requested = options.unit ?? 'auto';
  const unit = requested === 'auto' ? pickAreaUnit(mm2, options.system ?? 'imperial') : requested;
  const { per, label } = AREA[unit];
  return `${formatNumber(mm2 / per, options.decimals ?? 2)} ${label}`;
}

export function formatVolume(mm3: number, options: FormatVolumeOptions = {}): string {
  const requested = options.unit ?? 'auto';
  const unit = requested === 'auto' ? pickVolumeUnit(mm3, options.system ?? 'imperial') : requested;
  const { per, label } = VOLUME[unit];
  return `${formatNumber(mm3 / per, options.decimals ?? 2)} ${label}`;
}
