/**
 * Conversion constants. Internal units are millimetres, radians, mm², mm³ (ADR-0003).
 * Imperial exists only at the I/O boundary, i.e. in this package.
 */
export const MM_PER_INCH = 25.4;
export const MM_PER_FOOT = 304.8;
export const MM_PER_YARD = 914.4;

export const MM2_PER_SQFT = MM_PER_FOOT ** 2; // 92_903.04
export const MM2_PER_SQIN = MM_PER_INCH ** 2;
export const MM2_PER_SQYD = MM_PER_YARD ** 2;
export const MM2_PER_SQM = 1_000_000;
export const MM2_PER_ACRE = 43_560 * MM2_PER_SQFT;
export const MM2_PER_HECTARE = 10_000 * MM2_PER_SQM;

export const MM3_PER_CUIN = MM_PER_INCH ** 3;
export const MM3_PER_CUFT = MM_PER_FOOT ** 3;
export const MM3_PER_CUYD = 27 * MM3_PER_CUFT;
export const MM3_PER_US_GALLON = 231 * MM3_PER_CUIN; // exact: 231 in³
export const MM3_PER_LITRE = 1_000_000;
export const MM3_PER_CUM = 1_000_000_000;

export const RAD_PER_DEG = Math.PI / 180;

export type LengthUnit = 'mm' | 'cm' | 'm' | 'in' | 'ft' | 'yd';

export const MM_PER_UNIT: Readonly<Record<LengthUnit, number>> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: MM_PER_INCH,
  ft: MM_PER_FOOT,
  yd: MM_PER_YARD,
};

/** Tolerances from ADR-0003. */
export const EPS_LENGTH = 0.01; // mm
export const EPS_ANGLE = 1e-6; // rad

export const inches = (n: number): number => n * MM_PER_INCH;
export const feet = (n: number): number => n * MM_PER_FOOT;
export const feetInches = (ft: number, inch: number): number =>
  ft * MM_PER_FOOT + inch * MM_PER_INCH;
export const toInches = (mm: number): number => mm / MM_PER_INCH;
export const toFeet = (mm: number): number => mm / MM_PER_FOOT;
