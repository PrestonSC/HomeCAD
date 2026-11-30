import type { Site, Vec3 } from '@homecad/core';
import type { Polygon } from '@homecad/geometry';
import { cutContours, cutTerrain } from './excavation';
import { buildableArea, type TerrainQuery } from '@homecad/site';

/** A picture to trace over, lying on the ground: its corner, and how many millimetres a pixel covers. */
export interface ImageDrawing {
  /** The asset path: the same picture is only decoded once. */
  readonly key: string;
  readonly bytes: Uint8Array;
  readonly mime: string;
  readonly width: number;
  readonly height: number;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly opacity: number;
}

export interface SiteDrawing {
  /** Pictures to trace over. */
  readonly images: readonly ImageDrawing[];
  /** The lot's corners, or `null` when there is no boundary. */
  readonly boundary: ReadonlyArray<{ x: number; y: number }> | null;
  /** The rings of the buildable area, when setbacks cut into the lot. */
  readonly buildable: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>;
  /** The ground surface as triangles (x, y, z per vertex), or `null` for flat ground. */
  readonly terrain: { positions: Float32Array; indices: Uint32Array } | null;
  /** The ground is flat (drawn only to show what is buried): fainter. */
  readonly flatGround?: boolean;
  /** Contour segments, four numbers each: x0, y0, x1, y1, with the elevation as a fifth. */
  readonly contours: Float32Array;
  /** Surveyed points, for spot markers. */
  readonly spots: readonly Vec3[];
  /** Imported linework, four numbers a segment: x0, y0, x1, y1. */
  readonly underlay: Float32Array;
  /** Where the north arrow stands and which way it points (project frame, radians from +y). */
  readonly north: { x: number; y: number; size: number; angle: number } | null;
}

export const EMPTY_SITE: SiteDrawing = {
  boundary: null,
  buildable: [],
  terrain: null,
  contours: new Float32Array(0),
  spots: [],
  underlay: new Float32Array(0),
  images: [],
  north: null,
};

/**
 * What the site adds to the scene: the lot, its buildable area, the ground (not drawn when it is flat), contour lines every
 * `contourInterval` mm, the survey's spot points, and a north arrow beside the lot.
 */
export function siteDrawing(
  site: Site,
  terrain: TerrainQuery,
  opts: {
    contourInterval: number | null;
    underlay?: Float32Array;
    images?: readonly ImageDrawing[];
    /** Places dug out below the ground (a basement): the terrain and contours stop at their edge. */
    holes?: readonly Polygon[];
    /** Draw flat ground too (normally it is not drawn): when parts go below it, so that they are seen to be buried. */
    showFlatGround?: boolean;
  } = { contourInterval: 500 },
): SiteDrawing {
  const boundary = site.boundary?.polygon ?? null;
  const buildable =
    boundary && site.setbacks.length > 0
      ? buildableArea(boundary, site.setbacks).map((p) => p.outer.map((q) => ({ x: q.x, y: q.y })))
      : [];
  const drawn = site.terrain.kind !== 'flat' || opts.showFlatGround === true;
  const area = boundary ? boundsOf(boundary, 3000) : undefined;
  const holes = opts.holes ?? [];
  const mesh = drawn ? cutTerrain(terrain.mesh(area), holes, terrain) : null;
  const contourLines =
    drawn && opts.contourInterval ? terrain.contours(opts.contourInterval, area) : [];
  const flat: number[] = [];
  for (const line of contourLines)
    for (const [a, b] of line.segments) flat.push(a.x, a.y, b.x, b.y, line.elevation);
  const contours = cutContours(flat, holes);
  const spots = site.terrain.kind === 'tin' ? site.terrain.points : [];
  const b = boundary ? boundsOf(boundary, 0) : null;
  const north = b
    ? {
        x: b.x1 + 2500,
        y: b.y1 - 1500,
        size: Math.max(1500, Math.min(6000, (b.x1 - b.x0) / 8)),
        angle: site.trueNorthAngle,
      }
    : { x: 0, y: 0, size: 1500, angle: site.trueNorthAngle };
  return {
    boundary,
    buildable,
    terrain: mesh,
    flatGround: site.terrain.kind === 'flat',
    contours: Float32Array.from(contours),
    spots,
    underlay: opts.underlay ?? new Float32Array(0),
    images: opts.images ?? [],
    north,
  };
}

function boundsOf(pts: ReadonlyArray<{ x: number; y: number }>, margin: number) {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return {
    x0: Math.min(...xs) - margin,
    y0: Math.min(...ys) - margin,
    x1: Math.max(...xs) + margin,
    y1: Math.max(...ys) + margin,
  };
}
