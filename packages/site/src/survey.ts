import type { SurveyCall, Vec2 } from '@homecad/core';

const MM_PER_FT = 304.8;

export type Bearing = NonNullable<SurveyCall['bearing']>;

/** Unit of a distance in a call. `ft` is the survey foot of old plats: the international foot here. */
export type SurveyUnit = 'ft' | 'm' | 'mm' | 'in';
const MM: Record<SurveyUnit, number> = { ft: MM_PER_FT, m: 1000, mm: 1, in: 25.4 };

/**
 * Reads a bearing as plats write it: `N12-30-15E`, `N 12°30'15" E`, `S 45° W`, `N45.5E`, `due east` words are not accepted.
 * `deg` must be 0 to 90 and `min` and `sec` less than 60.
 */
export function parseBearing(
  text: string,
): { ok: true; bearing: Bearing } | { ok: false; message: string } {
  const t = text
    .trim()
    .toUpperCase()
    .replace(/[°º]/g, ' ')
    .replace(/['′]/g, ' ')
    .replace(/["″]/g, ' ')
    .replace(/-/g, ' ');
  const m = /^([NS])\s*([\d.]+)(?:\s+([\d.]+))?(?:\s+([\d.]+))?\s*([EW])$/.exec(
    t
      .replace(/\s+/g, ' ')
      .replace(/([NS]) /, '$1')
      .replace(/ ([EW])$/, '$1'),
  );
  if (!m) return { ok: false, message: `Not a bearing: '${text}' (try N12-30-15E)` };
  const degRaw = Number(m[2]);
  let deg = Math.floor(degRaw);
  let min = m[3] !== undefined ? Number(m[3]) : (degRaw - deg) * 60;
  let sec = m[4] !== undefined ? Number(m[4]) : 0;
  if (m[3] === undefined && min !== Math.floor(min)) {
    sec = (min - Math.floor(min)) * 60;
    min = Math.floor(min);
  }
  if (min >= 60 || sec >= 60 || deg > 90 || (deg === 90 && (min > 0 || sec > 0)))
    return {
      ok: false,
      message: `Not a bearing: '${text}' (degrees 0 to 90, minutes and seconds under 60)`,
    };
  deg = Math.max(0, deg);
  return {
    ok: true,
    bearing: {
      ns: m[1] as 'N' | 'S',
      deg,
      min: Math.floor(min),
      sec: Math.round(sec * 1e6) / 1e6,
      ew: m[5] as 'E' | 'W',
    },
  };
}

/** Clockwise from north, in radians (0 north, π/2 east). */
export function azimuth(b: Bearing): number {
  const a = ((b.deg + b.min / 60 + b.sec / 3600) * Math.PI) / 180;
  if (b.ns === 'N') return b.ew === 'E' ? a : 2 * Math.PI - a;
  return b.ew === 'E' ? Math.PI - a : Math.PI + a;
}

export function formatBearing(b: Bearing): string {
  return `${b.ns} ${b.deg}°${String(b.min).padStart(2, '0')}'${String(Math.round(b.sec * 100) / 100).padStart(2, '0')}" ${b.ew}`;
}

/**
 * One line of a plat: `N12-30-15E 125.40'` (a line), or `CURVE R=100 L=50 RIGHT` / `CURVE R=100 CH=49.5 N10E LEFT` (a curve,
 * with an arc length `L`, or a chord `CH` and its bearing). Distances take `'`, `ft`, `m`, `mm` or `in` (default: `unit`).
 */
export function parseCall(
  text: string,
  unit: SurveyUnit = 'ft',
): { ok: true; call: SurveyCall } | { ok: false; message: string } {
  const t = text.trim();
  const dist = (s: string): { mm: number } | null => {
    const m = /^([\d.]+)\s*(ft|'|m|mm|in|")?$/i.exec(s.trim());
    if (!m) return null;
    const u = (m[2] ?? '').toLowerCase();
    const which: SurveyUnit =
      u === "'" || u === 'ft'
        ? 'ft'
        : u === '"' || u === 'in'
          ? 'in'
          : u === 'm'
            ? 'm'
            : u === 'mm'
              ? 'mm'
              : unit;
    return { mm: Number(m[1]) * MM[which] };
  };
  if (/^c(urve)?\b/i.test(t)) {
    const body = t.replace(/^c(urve)?\b\.?/i, '').trim();
    const r = /R\s*=\s*([^\s]+)/i.exec(body);
    const l = /\bL\s*=\s*([^\s]+)/i.exec(body);
    const ch = /CH\s*=\s*([^\s]+)/i.exec(body);
    const dir = /\b(LEFT|RIGHT|L|R)\s*$/i.exec(body);
    const bearingText = /\b([NS]\s*[\d.\-°'" ]+\s*[EW])\b/i.exec(
      body.replace(/R\s*=\s*[^\s]+/i, '').replace(/CH\s*=\s*[^\s]+/i, ''),
    );
    const radius = r ? dist(r[1]!) : null;
    if (!radius || !dir)
      return {
        ok: false,
        message: "A curve needs a radius and a direction: CURVE R=100' L=50' RIGHT",
      };
    const direction = dir[1]!.toUpperCase().startsWith('L') ? 'L' : 'R';
    const arc = l ? dist(l[1]!) : null;
    const chord = ch ? dist(ch[1]!) : null;
    if (!arc && !chord)
      return { ok: false, message: 'A curve needs an arc length (L=) or a chord (CH=)' };
    const cb = bearingText ? parseBearing(bearingText[1]!) : null;
    if (cb && !cb.ok) return cb;
    return {
      ok: true,
      call: {
        kind: 'curve',
        curve: {
          radius: radius.mm,
          direction,
          ...(arc ? { arcLength: arc.mm } : {}),
          ...(chord ? { chordLength: chord.mm } : {}),
          ...(cb && cb.ok ? { chordBearing: cb.bearing } : {}),
        },
      },
    };
  }
  const m = /^([NS][^EW]*[EW])\s+(.+)$/i.exec(t);
  if (!m) return { ok: false, message: `Not a call: '${text}' (try N12-30-15E 125.40')` };
  const b = parseBearing(m[1]!);
  if (!b.ok) return b;
  const d = dist(m[2]!);
  if (!d || d.mm <= 0) return { ok: false, message: `Not a distance: '${m[2]}'` };
  return { ok: true, call: { kind: 'line', bearing: b.bearing, distance: d.mm } };
}

export interface Traverse {
  /** The corners, starting at the point of beginning; the closing point is not repeated. */
  readonly polygon: Vec2[];
  /** How far the last point is from the first, mm. */
  readonly closureError: number;
  /** Perimeter over the closure error (1:5,000 is the usual minimum); `Infinity` when it closes exactly. */
  readonly precisionRatio: number;
  readonly perimeter: number;
}

/**
 * Walks the calls from the point of beginning (x east, y north). Curves are drawn as arcs (tangent to the line before them
 * unless a chord bearing is given). The closure error is measured on the corners, as a surveyor does.
 */
export function traverse(calls: readonly SurveyCall[], pob: Vec2 = { x: 0, y: 0 }): Traverse {
  const corners: Vec2[] = [{ ...pob }];
  const outline: Vec2[] = [{ ...pob }];
  let at = { ...pob };
  let heading = 0;
  let perimeter = 0;
  for (const call of calls) {
    if (call.kind === 'line' && call.bearing && call.distance) {
      heading = azimuth(call.bearing);
      const next = {
        x: at.x + Math.sin(heading) * call.distance,
        y: at.y + Math.cos(heading) * call.distance,
      };
      perimeter += call.distance;
      corners.push(next);
      outline.push(next);
      at = next;
    } else if (call.kind === 'curve' && call.curve) {
      const { radius, direction } = call.curve;
      const sign = direction === 'R' ? 1 : -1;
      let arc = call.curve.arcLength;
      if (!arc && call.curve.chordLength)
        arc = 2 * radius * Math.asin(Math.min(1, call.curve.chordLength / (2 * radius)));
      if (!arc) continue;
      const theta = arc / radius;
      const chordHeading = call.curve.chordBearing
        ? azimuth(call.curve.chordBearing)
        : heading + (sign * theta) / 2;
      const chord = 2 * radius * Math.sin(theta / 2);
      const startHeading = chordHeading - (sign * theta) / 2;
      const next = {
        x: at.x + Math.sin(chordHeading) * chord,
        y: at.y + Math.cos(chordHeading) * chord,
      };
      // points along the arc: the centre is `radius` to the side the curve turns toward
      const cx = at.x + Math.sin(startHeading + (sign * Math.PI) / 2) * radius;
      const cy = at.y + Math.cos(startHeading + (sign * Math.PI) / 2) * radius;
      const steps = Math.max(2, Math.ceil(theta / (Math.PI / 36)));
      for (let k = 1; k < steps; k++) {
        const h = startHeading + (sign * theta * k) / steps;
        outline.push({
          x: cx + Math.sin(h - (sign * Math.PI) / 2) * radius,
          y: cy + Math.cos(h - (sign * Math.PI) / 2) * radius,
        });
      }
      heading = startHeading + sign * theta;
      perimeter += arc;
      corners.push(next);
      outline.push(next);
      at = next;
    }
  }
  const first = corners[0]!;
  const last = corners[corners.length - 1]!;
  const closureError = Math.hypot(last.x - first.x, last.y - first.y);
  // when the walk comes back to the start, the last point repeats the first: drop it
  const closing = closureError < 1e-6 || closureError < 0.05 * perimeter;
  const polygon = closing ? outline.slice(0, -1) : outline;
  return {
    polygon,
    closureError,
    precisionRatio: closureError < 1e-9 ? Infinity : perimeter / closureError,
    perimeter,
  };
}
