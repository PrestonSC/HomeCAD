import { describe, expect, it } from 'vitest';
import { checkBore } from './penetrations';

const IN = 25.4;

describe('holes through framing', () => {
  it('a solid joist takes a hole of a third of its depth, 2 in from the edges (IRC R502.8.1)', () => {
    // a 2x10 is 9-1/4: a third is 3-1/16 in
    expect(checkBore({ kind: 'solid', depth: 9.25 * IN, hole: 3 * IN }).ok).toBe(true);
    const big = checkBore({ kind: 'solid', depth: 9.25 * IN, hole: 4 * IN });
    expect(big).toMatchObject({ ok: false, problem: 'size' });
    // a 2x6 (5-1/2): the 2 in edge rule leaves 1-1/2 in
    expect(checkBore({ kind: 'solid', depth: 5.5 * IN, hole: 1.5 * IN }).ok).toBe(true);
    expect(checkBore({ kind: 'solid', depth: 5.5 * IN, hole: 2 * IN }).ok).toBe(false);
  });
  it('an I-joist takes web holes: small ones past 6 in from the support, bigger ones further out, never above 30% of the depth', () => {
    const d = 11.875 * IN;
    expect(checkBore({ kind: 'ijoist', depth: d, hole: 1.5 * IN, fromSupport: 7 * IN }).ok).toBe(
      true,
    );
    expect(
      checkBore({ kind: 'ijoist', depth: d, hole: 1.5 * IN, fromSupport: 4 * IN }),
    ).toMatchObject({ ok: false, problem: 'location' });
    // 3 in needs 6 + 2.5 × 1.5 = 9.75 in from the support
    expect(checkBore({ kind: 'ijoist', depth: d, hole: 3 * IN, fromSupport: 12 * IN }).ok).toBe(
      true,
    );
    expect(checkBore({ kind: 'ijoist', depth: d, hole: 3 * IN, fromSupport: 8 * IN }).problem).toBe(
      'location',
    );
    expect(
      checkBore({ kind: 'ijoist', depth: d, hole: 5 * IN, fromSupport: 40 * IN }),
    ).toMatchObject({ ok: false, problem: 'size' });
  });
  it('an open-web floor truss takes a pipe through its opening, nothing cut', () => {
    expect(checkBore({ kind: 'truss', depth: 14 * IN, hole: 4 * IN }).ok).toBe(true);
    expect(checkBore({ kind: 'truss', depth: 14 * IN, hole: 8 * IN }).ok).toBe(false);
  });
  it('a stud takes 60% (non-bearing) or 40% (bearing) of its depth (IRC R602.6)', () => {
    const d = 3.5 * IN;
    expect(checkBore({ kind: 'stud', depth: d, hole: 2 * IN }).ok).toBe(true);
    expect(checkBore({ kind: 'stud', depth: d, hole: 2 * IN, bearing: true }).ok).toBe(false);
    expect(checkBore({ kind: 'stud', depth: d, hole: 1.25 * IN, bearing: true }).ok).toBe(true);
    // a 3 in drain does not go through a 2x4 wall, but does a 2x6 (5-1/2): 60% is 3.3 in
    expect(checkBore({ kind: 'stud', depth: d, hole: 3.5 * IN }).ok).toBe(false);
    expect(checkBore({ kind: 'stud', depth: 5.5 * IN, hole: 3.25 * IN }).ok).toBe(true);
  });
});
