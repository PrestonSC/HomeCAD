import type { Vec3 } from '@homecad/core';

const MM: Record<string, number> = { ft: 304.8, m: 1000, mm: 1, in: 25.4 };

export interface SurveyCsv {
  readonly points: Vec3[];
  /** Lines that were skipped, with the reason: a header is not one of them. */
  readonly skipped: ReadonlyArray<{
    readonly line: number;
    readonly text: string;
    readonly reason: string;
  }>;
}

/**
 * Survey shots from text, one point a line: `x,y,z`, or `northing,easting,elevation` when the header says so (a header
 * line that names `northing` first). Separators: comma, tab, semicolon or spaces. A leading point name column (a name, then
 * three numbers) is accepted. Lengths in `unit` (default feet) are converted to millimetres.
 */
export function parseSurveyCsv(text: string, unit: keyof typeof MM = 'ft'): SurveyCsv {
  const factor = MM[unit] ?? MM['ft']!;
  const points: Vec3[] = [];
  const skipped: Array<{ line: number; text: string; reason: string }> = [];
  let northingFirst = false;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    const cells = line
      .split(/[,;\t]|\s{1,}/)
      .map((c) => c.trim())
      .filter((c) => c !== '');
    const nums = cells.map(Number);
    const last3 = nums.slice(-3);
    if (last3.length < 3 || !last3.every(Number.isFinite)) {
      // text before any point is a header; its column names say whether northing comes first
      if (points.length === 0 && /[A-Za-z]/.test(line)) {
        northingFirst = /north.*east/i.test(line);
        return;
      }
      skipped.push({ line: i + 1, text: line, reason: 'Needs three numbers: x, y, z' });
      return;
    }
    const [a, b, z] = last3 as [number, number, number];
    points.push(
      northingFirst
        ? { x: b * factor, y: a * factor, z: z * factor }
        : { x: a * factor, y: b * factor, z: z * factor },
    );
  });
  return { points, skipped };
}
