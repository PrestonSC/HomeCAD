/** One member of a truss, as the centre line in the truss's plane: `y` along the span, `z` up from the top of the plates. */
export interface TrussMember {
  readonly a: { readonly y: number; readonly z: number };
  readonly b: { readonly y: number; readonly z: number };
  readonly role: 'top' | 'bottom' | 'web';
}

export const TRUSS_TYPES = ['fink', 'king', 'queen', 'howe', 'scissor', 'attic', 'mono'] as const;
export type TrussType = (typeof TRUSS_TYPES)[number];

export interface TrussInput {
  readonly type: TrussType;
  /** Bearing to bearing, mm. */
  readonly span: number;
  /** Rise in 12. */
  readonly pitch: number;
  /** Depth of a chord in the truss's plane (3-1/2 in for a 2x4 on edge), mm. */
  readonly chord: number;
  /** How far the top chord runs past the plate at the eave, mm. */
  readonly overhang: number;
}

/**
 * The members of a roof truss, laid out the usual ways: a fink (the W), a king post, a queen post, a howe, a scissor truss (a sloped
 * ceiling), an attic truss (a room in the roof with a flat floor) and a mono truss (a shed roof). The top chord's top surface is the roof;
 * every web ends on a chord's centre line. A gable truss rises to the middle of the span, a mono truss to its high end.
 */
export function trussMembers(t: TrussInput): TrussMember[] {
  const S = t.span;
  const tan = t.pitch / 12;
  const cos = 1 / Math.sqrt(1 + tan * tan);
  const half = t.chord / 2;
  // the top chord's centre line sits half its depth below the roof surface, measured square to the roof
  const top = (y: number): number =>
    t.chord / cos + tan * (t.type === 'mono' ? y : Math.min(y, S - y)) - half / cos;
  const bz = half; // the bottom chord rests on the plates
  const M: TrussMember[] = [];
  const m = (a: [number, number], b: [number, number], role: TrussMember['role']): void => {
    M.push({ a: { y: a[0], z: a[1] }, b: { y: b[0], z: b[1] }, role });
  };
  const yo = -t.overhang;
  if (t.type === 'mono') {
    m([yo, top(yo)], [S, top(S)], 'top');
    m([0, bz], [S, bz], 'bottom');
    m([S, bz], [S, top(S)], 'web');
    m([0, bz], [S / 3, top(S / 3)], 'web');
    m([S / 3, top(S / 3)], [(2 * S) / 3, bz], 'web');
    m([(2 * S) / 3, bz], [S, top(S)], 'web');
    return M;
  }
  const mid = S / 2;
  m([yo, top(yo)], [mid, top(mid)], 'top');
  m([mid, top(mid)], [S + t.overhang, top(S + t.overhang)], 'top');
  if (t.type === 'scissor') {
    // the bottom chords rise towards the middle at half the roof's slope
    const lift = (tan / 2) * mid;
    m([0, bz], [mid, bz + lift], 'bottom');
    m([mid, bz + lift], [S, bz], 'bottom');
    const lo = (y: number): number => bz + (tan / 2) * Math.min(y, S - y);
    m([S / 4, top(S / 4)], [S / 3, lo(S / 3)], 'web');
    m([S / 3, lo(S / 3)], [mid, top(mid)], 'web');
    m([mid, top(mid)], [(2 * S) / 3, lo((2 * S) / 3)], 'web');
    m([(2 * S) / 3, lo((2 * S) / 3)], [(3 * S) / 4, top((3 * S) / 4)], 'web');
    return M;
  }
  m([0, bz], [S, bz], 'bottom');
  switch (t.type) {
    case 'king':
      m([mid, bz], [mid, top(mid)], 'web');
      break;
    case 'queen': {
      for (const y of [S / 3, (2 * S) / 3]) m([y, bz], [y, top(y)], 'web');
      m([S / 3, top(S / 3)], [(2 * S) / 3, top(S / 3)], 'web');
      break;
    }
    case 'howe':
      for (const y of [S / 4, mid, (3 * S) / 4]) m([y, bz], [y, top(y)], 'web');
      m([S / 4, top(S / 4)], [mid, bz], 'web');
      m([(3 * S) / 4, top((3 * S) / 4)], [mid, bz], 'web');
      break;
    case 'attic': {
      // kneewalls either side of a room: a ceiling tie across at 8 ft, braced back to the heels
      const ky = S * 0.24;
      const ceil = Math.min(2438, top(ky) - 100);
      for (const y of [ky, S - ky]) m([y, bz], [y, top(y)], 'web');
      m([ky, ceil], [S - ky, ceil], 'web');
      m([0, bz], [ky, top(ky)], 'web');
      m([S, bz], [S - ky, top(S - ky)], 'web');
      break;
    }
    case 'fink':
    default:
      m([S / 4, top(S / 4)], [S / 3, bz], 'web');
      m([S / 3, bz], [mid, top(mid)], 'web');
      m([mid, top(mid)], [(2 * S) / 3, bz], 'web');
      m([(2 * S) / 3, bz], [(3 * S) / 4, top((3 * S) / 4)], 'web');
  }
  return M;
}

/** The members of a parallel-chord (open web) floor truss: two chords and a zigzag of webs, with a vertical at each end. */
export function floorTrussMembers(length: number, depth: number, chord: number): TrussMember[] {
  const M: TrussMember[] = [];
  const zb = chord / 2;
  const zt = depth - chord / 2;
  M.push({ a: { y: 0, z: zb }, b: { y: length, z: zb }, role: 'bottom' });
  M.push({ a: { y: 0, z: zt }, b: { y: length, z: zt }, role: 'top' });
  const panel = depth * 0.9;
  const n = Math.max(2, Math.round(length / panel));
  const dy = length / n;
  M.push({ a: { y: 0, z: zb }, b: { y: 0, z: zt }, role: 'web' });
  M.push({ a: { y: length, z: zb }, b: { y: length, z: zt }, role: 'web' });
  for (let i = 0; i < n; i++) {
    const up = i % 2 === 0;
    M.push({
      a: { y: i * dy, z: up ? zb : zt },
      b: { y: (i + 1) * dy, z: up ? zt : zb },
      role: 'web',
    });
  }
  return M;
}
