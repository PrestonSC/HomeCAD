export interface SunPosition {
  /** Degrees clockwise from true north (0 north, 90 east). */
  readonly azimuth: number;
  /** Degrees above the horizon (negative at night). */
  readonly elevation: number;
}

const RAD = Math.PI / 180;

/**
 * Where the sun is, from the NOAA solar position equations (accurate to about a tenth of a degree for the present day). `time` is
 * an ISO 8601 time with a zone (`2026-06-21T12:00:00Z`) or milliseconds since 1970; latitude and longitude in degrees, east
 * positive. Refraction is not applied.
 */
export function sunPosition(time: string | number, lat: number, lon: number): SunPosition {
  const ms = typeof time === 'number' ? time : Date.parse(time);
  if (!Number.isFinite(ms)) throw new RangeError(`Not a time: ${String(time)}`);
  const jd = ms / 86_400_000 + 2440587.5;
  const T = (jd - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C =
    Math.sin(M * RAD) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
    Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * T) +
    Math.sin(3 * M * RAD) * 0.000289;
  const trueLong = L0 + C;
  const omega = 125.04 - 1934.136 * T;
  const lambda = trueLong - 0.00569 - 0.00478 * Math.sin(omega * RAD);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(omega * RAD);
  const decl = Math.asin(Math.sin(eps * RAD) * Math.sin(lambda * RAD));
  const y = Math.tan((eps * RAD) / 2) ** 2;
  const eqTime =
    (4 *
      (y * Math.sin(2 * L0 * RAD) -
        2 * e * Math.sin(M * RAD) +
        4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD) -
        0.5 * y * y * Math.sin(4 * L0 * RAD) -
        1.25 * e * e * Math.sin(2 * M * RAD))) /
    RAD;
  const minutesUtc = (((ms % 86_400_000) + 86_400_000) % 86_400_000) / 60_000;
  const solarTime = (((minutesUtc + eqTime + 4 * lon) % 1440) + 1440) % 1440;
  let hourAngle = solarTime / 4 - 180;
  if (hourAngle < -180) hourAngle += 360;
  const ha = hourAngle * RAD;
  const phi = lat * RAD;
  const cosZenith = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha);
  const zenith = Math.acos(Math.min(1, Math.max(-1, cosZenith)));
  const elevation = 90 - zenith / RAD;
  const denom = Math.cos(phi) * Math.sin(zenith);
  let azimuth: number;
  if (Math.abs(denom) < 1e-9) azimuth = lat >= 0 ? 180 : 0;
  else {
    const cosAz = (Math.sin(phi) * Math.cos(zenith) - Math.sin(decl)) / denom;
    const a = Math.acos(Math.min(1, Math.max(-1, cosAz))) / RAD;
    azimuth = hourAngle > 0 ? (a + 180) % 360 : (540 - a) % 360;
  }
  return { azimuth, elevation };
}

/**
 * The direction light travels from the sun, in the project's frame (x east, y north, z up, rotated by the project's true-north
 * angle): the vector from the scene to the sun. `trueNorthAngle` is radians the project's +y is rotated from true north.
 */
export function sunDirection(
  sun: SunPosition,
  trueNorthAngle = 0,
): { x: number; y: number; z: number } {
  const az = sun.azimuth * RAD - trueNorthAngle;
  const el = sun.elevation * RAD;
  return { x: Math.sin(az) * Math.cos(el), y: Math.cos(az) * Math.cos(el), z: Math.sin(el) };
}

/**
 * The instant for a wall-clock hour on a date at a place, taking the time zone to be the one nearest the longitude
 * (15° a zone, no daylight saving): `date` is `YYYY-MM-DD`, `hour` is 0 to 24 and may have a fraction.
 */
export function localHourToUtcMs(date: string, hour: number, lon: number): number {
  const day = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(day)) throw new RangeError(`Not a date: ${date}`);
  return day + (hour - Math.round(lon / 15)) * 3_600_000;
}
