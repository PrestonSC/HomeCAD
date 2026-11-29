export interface StairCalc {
  /** Number of risers (steps up, including the top one onto the deck or landing). */
  readonly risers: number;
  /** Number of treads: one fewer than risers when the top step is the landing. */
  readonly treads: number;
  /** Height of every riser, mm. */
  readonly riser: number;
  /** Depth of every tread, mm. */
  readonly tread: number;
  /** Horizontal distance from the first riser to the top riser, mm. */
  readonly totalRun: number;
  /** Slope of the stringer, radians. */
  readonly angle: number;
}

/**
 * Splits a rise into equal risers no taller than `maxRiser`: `ceil(totalRise / maxRiser)` of them, each `totalRise / risers`.
 * A 30" rise with a 7-3/4" maximum is 4 risers of 7-1/2" and 3 treads (the top riser lands on the deck).
 */
export function stairCalc(totalRise: number, maxRiser: number, minTread: number): StairCalc {
  if (!(totalRise > 0) || !(maxRiser > 0) || !(minTread > 0))
    throw new RangeError('rise, riser and tread must be positive');
  const risers = Math.max(1, Math.ceil(totalRise / maxRiser - 1e-9));
  const riser = totalRise / risers;
  const treads = risers - 1;
  const totalRun = treads * minTread;
  return {
    risers,
    treads,
    riser,
    tread: minTread,
    totalRun,
    angle: Math.atan2(totalRise, totalRun || minTread),
  };
}
