import type { Site } from '@homecad/core';
import { createTerrain } from '@homecad/site';
import { describe, expect, it } from 'vitest';
import { siteDrawing } from './site-drawing';

const lot = [
  { x: 0, y: 0 },
  { x: 30000, y: 0 },
  { x: 30000, y: 40000 },
  { x: 0, y: 40000 },
];
const site = (over: Partial<Site> = {}): Site => ({
  trueNorthAngle: 0,
  terrain: { kind: 'flat', elevation: 0 },
  setbacks: [],
  easements: [],
  underlays: [],
  ...over,
});
const draw = (s: Site, interval: number | null = 500) =>
  siteDrawing(s, createTerrain(s.terrain), { contourInterval: interval });

describe('site drawing', () => {
  it('flat ground with no lot draws nothing but a north arrow', () => {
    const d = draw(site());
    expect(d.boundary).toBeNull();
    expect(d.terrain).toBeNull();
    expect(d.contours).toHaveLength(0);
    expect(d.north).not.toBeNull();
  });
  it('draws the lot, the buildable area inside the setbacks, and the arrow beside the lot', () => {
    const d = draw(
      site({
        boundary: { polygon: lot, source: 'drawn' },
        setbacks: [{ edgeIndex: 0, distance: 5000 }],
      }),
    );
    expect(d.boundary).toHaveLength(4);
    expect(d.buildable).toHaveLength(1);
    expect(d.north!.x).toBeGreaterThan(30000);
  });
  it('a sloped plane gives a surface and contours at the interval; none when the interval is off', () => {
    const s = site({
      boundary: { polygon: lot, source: 'drawn' },
      terrain: { kind: 'plane', origin: { x: 0, y: 0, z: 0 }, slopeX: 0.1, slopeY: 0 },
    });
    const d = draw(s, 1000);
    expect(d.terrain).not.toBeNull();
    expect(d.contours.length / 5).toBeGreaterThan(0);
    expect(draw(s, null).contours).toHaveLength(0);
  });
  it('a survey shows its points as spots', () => {
    const pts = [
      { x: 0, y: 0, z: 0 },
      { x: 1000, y: 0, z: 100 },
      { x: 0, y: 1000, z: 50 },
    ];
    expect(draw(site({ terrain: { kind: 'tin', points: pts } })).spots).toEqual(pts);
  });
  it('the north arrow turns with the true-north angle', () => {
    expect(draw(site({ trueNorthAngle: 0.5 })).north!.angle).toBe(0.5);
  });
});
