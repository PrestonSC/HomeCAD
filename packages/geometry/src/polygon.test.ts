import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  arcPoints,
  bandAroundPath,
  bulgeToArc,
  circleRing,
  clipSegment,
  difference,
  flattenBulges,
  intersect,
  normalizePolygon,
  offsetPolygons,
  pointInPolygon,
  polygonArea,
  polygonCentroid,
  ringArea,
  triangulate,
  union,
  xor,
  type Polygon,
  type Pt,
} from './polygon';

const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const square = (x: number, y: number, s: number): Polygon => ({ outer: rect(x, y, x + s, y + s) });
const area = (ps: readonly Polygon[]): number => ps.reduce((a, p) => a + polygonArea(p), 0);
const framed: Polygon = { outer: rect(0, 0, 100, 100), holes: [rect(25, 25, 75, 75).reverse()] };

describe('measures', () => {
  it('area is signed by winding for rings, absolute for regions', () => {
    expect(ringArea(rect(0, 0, 4, 3))).toBe(12);
    expect(ringArea(rect(0, 0, 4, 3).reverse())).toBe(-12);
    expect(polygonArea({ outer: rect(0, 0, 4, 3).reverse() })).toBe(12);
  });
  it('holes are subtracted', () => expect(polygonArea(framed)).toBe(10_000 - 2_500));
  it('centroid of a rectangle is its centre; a hole pulls it away', () => {
    expect(polygonCentroid(square(0, 0, 10))).toEqual({ x: 5, y: 5 });
    const off: Polygon = { outer: rect(0, 0, 10, 10), holes: [rect(0, 0, 5, 10).reverse()] };
    expect(polygonCentroid(off).x).toBeCloseTo(7.5);
  });
  it('centroid of a degenerate ring is the average of its points', () => {
    expect(
      polygonCentroid({
        outer: [
          { x: 0, y: 0 },
          { x: 2, y: 0 },
          { x: 4, y: 0 },
        ],
      }),
    ).toEqual({ x: 2, y: 0 });
  });
});

describe('winding and containment', () => {
  it('normalises to counter-clockwise outers and clockwise holes, dropping a repeated closing point', () => {
    const cwRect = rect(0, 0, 10, 10).reverse();
    const messy: Polygon = {
      outer: [...cwRect, cwRect[0]!],
      holes: [rect(2, 2, 4, 4)],
    };
    const n = normalizePolygon(messy);
    expect(ringArea(n.outer)).toBeGreaterThan(0);
    expect(ringArea(n.holes![0]!)).toBeLessThan(0);
    expect(n.outer).toHaveLength(4);
  });
  it('knows inside, outside, in a hole and on an edge', () => {
    expect(pointInPolygon({ x: 10, y: 10 }, framed)).toBe(true);
    expect(pointInPolygon({ x: 50, y: 50 }, framed)).toBe(false);
    expect(pointInPolygon({ x: 25, y: 50 }, framed)).toBe(true); // on the hole's edge
    expect(pointInPolygon({ x: 150, y: 50 }, framed)).toBe(false);
    expect(pointInPolygon({ x: 0, y: 0 }, framed)).toBe(true); // a corner
  });
});

describe('triangulate', () => {
  const total = (t: ReturnType<typeof triangulate>): number => {
    let a = 0;
    for (let i = 0; i < t.indices.length; i += 3) {
      const p = (k: number) => ({
        x: t.vertices[t.indices[i + k]! * 2]!,
        y: t.vertices[t.indices[i + k]! * 2 + 1]!,
      });
      a += ringArea([p(0), p(1), p(2)]);
    }
    return a;
  };
  it('a rectangle is two counter-clockwise triangles', () => {
    const t = triangulate(square(0, 0, 10));
    expect(t.indices.length).toBe(6);
    expect(total(t)).toBeCloseTo(100);
  });
  it('covers exactly the area of a region with a hole', () =>
    expect(total(triangulate(framed))).toBeCloseTo(7_500));
  it('handles a concave L shape', () => {
    const L: Polygon = {
      outer: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 4 },
        { x: 4, y: 4 },
        { x: 4, y: 10 },
        { x: 0, y: 10 },
      ],
    };
    expect(total(triangulate(L))).toBeCloseTo(64);
  });
  it('gives nothing for degenerate input, and ignores degenerate holes', () => {
    expect(triangulate({ outer: [] }).indices).toHaveLength(0);
    expect(
      triangulate({
        outer: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      }).indices,
    ).toHaveLength(0);
    expect(
      triangulate({
        outer: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
          { x: 2, y: 2 },
        ],
      }).indices,
    ).toHaveLength(0);
    expect(
      total(
        triangulate({
          outer: rect(0, 0, 10, 10),
          holes: [
            [
              { x: 1, y: 1 },
              { x: 2, y: 2 },
            ],
          ],
        }),
      ),
    ).toBeCloseTo(100);
  });
  it('accepts clockwise input', () =>
    expect(total(triangulate({ outer: rect(0, 0, 10, 10).reverse() }))).toBeCloseTo(100));
});

describe('booleans', () => {
  const a = square(0, 0, 10);
  const b = square(5, 5, 10);
  it('union, intersection, difference and xor of overlapping squares', () => {
    expect(area(union([a], [b]))).toBeCloseTo(175);
    expect(area(intersect([a], [b]))).toBeCloseTo(25);
    expect(area(difference([a], [b]))).toBeCloseTo(75);
    expect(area(xor([a], [b]))).toBeCloseTo(150);
  });
  it('subtracting a square from the middle leaves a region with a hole', () => {
    const r = difference([square(0, 0, 100)], [square(25, 25, 50)]);
    expect(r).toHaveLength(1);
    expect(r[0]!.holes).toHaveLength(1);
    expect(area(r)).toBeCloseTo(7_500);
  });
  it('disjoint shapes stay two regions; touching ones merge', () => {
    expect(union([a], [square(20, 0, 10)])).toHaveLength(2);
    expect(union([a], [square(10, 0, 10)])).toHaveLength(1);
  });
  it('empty and degenerate operands do not throw', () => {
    expect(union([], [])).toEqual([]);
    expect(area(difference([a], []))).toBeCloseTo(100);
    expect(intersect([a], [])).toEqual([]);
    expect(
      area(
        union(
          [
            {
              outer: [
                { x: 0, y: 0 },
                { x: 5, y: 0 },
              ],
            },
          ],
          [a],
        ),
      ),
    ).toBeCloseTo(100);
  });
  it('keeps sub-millimetre precision', () => {
    expect(area(intersect([square(0, 0, 10.001)], [square(0, 0, 10)]))).toBeCloseTo(100, 3);
  });
  it('property: inclusion–exclusion holds for random rectangles', () => {
    const r = fc.record({
      x: fc.integer({ min: 0, max: 50 }),
      y: fc.integer({ min: 0, max: 50 }),
      w: fc.integer({ min: 1, max: 50 }),
      h: fc.integer({ min: 1, max: 50 }),
    });
    fc.assert(
      fc.property(r, r, (p, q) => {
        const A: Polygon = { outer: rect(p.x, p.y, p.x + p.w, p.y + p.h) };
        const B: Polygon = { outer: rect(q.x, q.y, q.x + q.w, q.y + q.h) };
        const u = area(union([A], [B]));
        const i = area(intersect([A], [B]));
        expect(u + i).toBeCloseTo(polygonArea(A) + polygonArea(B), 3);
        expect(area(difference([A], [B]))).toBeCloseTo(polygonArea(A) - i, 3);
      }),
      { numRuns: 100 },
    );
  });
});

describe('offset', () => {
  it('grows and shrinks a square', () => {
    const grown = offsetPolygons([square(0, 0, 100)], 10);
    expect(area(grown)).toBeCloseTo(120 * 120);
    const shrunk = offsetPolygons([square(0, 0, 100)], -10);
    expect(area(shrunk)).toBeCloseTo(80 * 80);
  });
  it('shrinking past nothing gives nothing', () =>
    expect(offsetPolygons([square(0, 0, 10)], -20)).toEqual([]));
  it('rounded corners lose area compared with mitered ones', () => {
    const mitered = area(offsetPolygons([square(0, 0, 100)], 10, 'miter'));
    const rounded = area(offsetPolygons([square(0, 0, 100)], 10, 'round'));
    expect(rounded).toBeLessThan(mitered);
    expect(rounded).toBeCloseTo(100 * 100 + 4 * 100 * 10 + Math.PI * 100, -2);
  });
  it('an offset of a region with a hole shrinks the hole when growing', () => {
    const r = offsetPolygons([framed], 5);
    expect(r).toHaveLength(1);
    expect(area(r)).toBeCloseTo(110 * 110 - 40 * 40, 0);
  });
  it('zero offset returns the same shapes', () =>
    expect(area(offsetPolygons([framed], 0))).toBeCloseTo(7_500));
  it('thickens a path into a band with flat ends: a wall from its centre line', () => {
    const band = bandAroundPath(
      [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
      ],
      140,
    );
    expect(area(band)).toBeCloseTo(1000 * 140, 0);
    expect(bandAroundPath([{ x: 0, y: 0 }], 140)).toEqual([]);
    expect(
      bandAroundPath(
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
        0,
      ),
    ).toEqual([]);
  });
});

describe('clipSegment', () => {
  it('keeps the part inside', () => {
    const r = clipSegment(square(0, 0, 10), { x: -5, y: 5 }, { x: 15, y: 5 });
    expect(r).toHaveLength(1);
    expect(r[0]![0].x).toBeCloseTo(0);
    expect(r[0]![1].x).toBeCloseTo(10);
  });
  it('splits around a hole', () => {
    const r = clipSegment(framed, { x: -10, y: 50 }, { x: 110, y: 50 });
    expect(r).toHaveLength(2);
    expect(r[0]![1].x).toBeCloseTo(25);
    expect(r[1]![0].x).toBeCloseTo(75);
  });
  it('a segment entirely inside or outside', () => {
    expect(clipSegment(square(0, 0, 10), { x: 2, y: 2 }, { x: 8, y: 8 })).toHaveLength(1);
    expect(clipSegment(square(0, 0, 10), { x: 20, y: 20 }, { x: 30, y: 30 })).toEqual([]);
  });
  it('a zero-length segment gives nothing', () =>
    expect(clipSegment(square(0, 0, 10), { x: 5, y: 5 }, { x: 5, y: 5 })).toEqual([]));
});

describe('arcs and bulges', () => {
  it('a bulge of 0 is straight', () =>
    expect(bulgeToArc({ x: 0, y: 0 }, { x: 10, y: 0 }, 0)).toBeNull());
  it('a bulge of 1 is a half circle bowing right of the direction of travel (counter-clockwise)', () => {
    const arc = bulgeToArc({ x: 0, y: 0 }, { x: 10, y: 0 }, 1)!;
    expect(arc.center.x).toBeCloseTo(5);
    expect(arc.center.y).toBeCloseTo(0);
    expect(arc.radius).toBeCloseTo(5);
    expect(arc.sweep).toBeCloseTo(Math.PI);
    const pts = arcPoints(arc, 0.01);
    expect(pts.at(-1)!.x).toBeCloseTo(10);
    expect(pts.some((p) => p.y < -4.9)).toBe(true); // bows to −Y: right of travel along +X
  });
  it('a negative bulge bows left', () => {
    const arc = bulgeToArc({ x: 0, y: 0 }, { x: 10, y: 0 }, -1)!;
    const pts = arcPoints(arc, 0.01);
    expect(pts.some((p) => p.y > 4.9)).toBe(true);
  });
  it('a shallow bulge has the right radius and sagitta', () => {
    const arc = bulgeToArc({ x: 0, y: 0 }, { x: 10, y: 0 }, 0.2)!;
    const sagitta = 0.2 * 5; // bulge × half-chord
    expect(-arcPoints(arc, 0.001).reduce((m, p) => Math.min(m, p.y), 0)).toBeCloseTo(sagitta, 2);
  });
  it('a major arc (bulge > 1) sweeps more than half a circle', () => {
    const arc = bulgeToArc({ x: 0, y: 0 }, { x: 10, y: 0 }, 2)!;
    expect(Math.abs(arc.sweep)).toBeGreaterThan(Math.PI);
    expect(Math.hypot(arc.center.x - 0, arc.center.y - 0)).toBeCloseTo(arc.radius);
    expect(Math.hypot(arc.center.x - 10, arc.center.y - 0)).toBeCloseTo(arc.radius);
  });
  it('flattening keeps chords within tolerance', () => {
    const ring = flattenBulges(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      [1, 0, 0, 0],
      0.5,
    );
    expect(ring.length).toBeGreaterThan(8);
    // the half circle on the bottom edge bulges outside the square: the ring's area is the square plus a half disc
    expect(Math.abs(ringArea(ring))).toBeGreaterThan(10_000 + (Math.PI * 50 * 50) / 2 - 100);
  });
  it('with no bulges the ring is unchanged', () => {
    const sq = rect(0, 0, 4, 4);
    expect(flattenBulges(sq, undefined)).toEqual(sq);
    expect(flattenBulges(sq, [0, 0, 0, 0])).toEqual(sq);
  });
  it('an open path flattens without closing', () => {
    const r = flattenBulges(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      [1],
      0.5,
      false,
    );
    expect(r[0]).toEqual({ x: 0, y: 0 });
    expect(r.at(-1)!.x).toBeCloseTo(10);
  });
  it('a circle ring approximates πr² from below, within tolerance', () => {
    const ring = circleRing({ x: 0, y: 0 }, 100, 0.5);
    const a = Math.abs(ringArea(ring));
    expect(a).toBeLessThan(Math.PI * 100 * 100);
    expect(a).toBeGreaterThan(Math.PI * 100 * 100 * 0.99);
  });
  it('tiny radii still make a valid ring', () =>
    expect(circleRing({ x: 0, y: 0 }, 0.1, 2).length).toBeGreaterThanOrEqual(3));
});
