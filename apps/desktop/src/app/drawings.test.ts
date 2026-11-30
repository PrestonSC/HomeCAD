import { describe, expect, it } from 'vitest';
import { createEmptyProject } from '@homecad/core';
import {
  buildingCentre,
  elevationViewFor,
  markerAt,
  markerDistance,
  newSheet,
  sectionFor,
} from './drawings';

let n = 0;
const ids = () => `id${String(++n).padStart(4, '0')}`;
const doc = createEmptyProject({ name: 'T', ids, now: '2026-11-30T00:00:00.000Z' });

describe('view makers', () => {
  it('an elevation looks the way its side faces', () => {
    const v = elevationViewFor(doc, 'south', { x: 1000, y: 2000 }, ids);
    expect(v.kind).toBe('elevation');
    expect(v.camera.target.y - v.camera.position.y).toBeGreaterThan(0);
    expect(v.camera.target.x).toBe(1000);
    const w = elevationViewFor(doc, 'east', { x: 0, y: 0 }, ids);
    expect(w.camera.target.x - w.camera.position.x).toBeLessThan(0);
  });
  it('a section comes with a marker that stands at its plane', () => {
    const { view, marker } = sectionFor(doc, 'north', { x: 500, y: 700 }, ids);
    expect(marker.viewId).toBe(view.id);
    expect(view.clip!.plane!.normal).toEqual({ x: 0, y: -1, z: 0 });
    expect(marker.position).toEqual({ x: 500, y: 700, z: 0 });
  });
  it('an empty project has its centre at the origin', () => {
    expect(buildingCentre([])).toEqual({ x: 0, y: 0 });
  });
});

describe('sliding a section marker', () => {
  it('moves it along its line of sight and keeps the other coordinate', () => {
    const { marker } = sectionFor(doc, 'south', { x: 500, y: 700 }, ids);
    expect(markerDistance(marker)).toBe(700);
    const moved = markerAt(marker, 1200);
    expect(moved.position).toEqual({ x: 500, y: 1200, z: 0 });
    expect(markerDistance(moved)).toBe(1200);
  });
  it('works for a marker looking west', () => {
    const { marker } = sectionFor(doc, 'west', { x: 500, y: 700 }, ids);
    expect(markerAt(marker, 900).position).toEqual({ x: 900, y: 700, z: 0 });
  });
});

describe('new sheets', () => {
  it('number themselves and pick a size from the units', () => {
    const s = newSheet(doc, [], ids);
    expect(s.number).toBe('A-101');
    expect(s.size).toBe('arch-d');
  });
});
