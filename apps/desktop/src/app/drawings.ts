import type { Annotation, DrawingSheet, ProjectDocument, SavedView } from '@homecad/core';
import { unionBounds, type ResolvedPart } from '@homecad/geometry';

export type Side = 'north' | 'south' | 'east' | 'west';
/** Which way the viewer looks for a given side of the building. */
export const LOOK: Readonly<Record<Side, { x: number; y: number }>> = {
  south: { x: 0, y: 1 },
  north: { x: 0, y: -1 },
  west: { x: 1, y: 0 },
  east: { x: -1, y: 0 },
};

type Ids = () => string;

/** The middle of what is built, in plan, or the origin for an empty project. */
export function buildingCentre(parts: readonly ResolvedPart[]): { x: number; y: number } {
  const b = unionBounds(parts.filter((p) => p.drawn));
  return b ? { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2 } : { x: 0, y: 0 };
}

const base = (doc: ProjectDocument) => ({
  phaseId: doc.settings.currentPhaseId,
  optionSelection: {} as Record<string, string>,
  style: 'hiddenLine' as const,
});

export function planViewFor(doc: ProjectDocument, levelId: string, ids: Ids): SavedView {
  const level = doc.levels[levelId]!;
  return {
    id: ids(),
    name: `${level.name} plan`,
    kind: 'plan',
    camera: {
      position: { x: 0, y: 0, z: 20000 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 1, z: 0 },
    },
    levelId,
    scale: 1 / 48,
    ...base(doc),
  };
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function elevationViewFor(
  doc: ProjectDocument,
  side: Side,
  centre: { x: number; y: number },
  ids: Ids,
): SavedView {
  const look = LOOK[side];
  return {
    id: ids(),
    name: `${cap(side)} elevation`,
    kind: 'elevation',
    camera: {
      position: { x: centre.x - look.x * 20000, y: centre.y - look.y * 20000, z: 1500 },
      target: { x: centre.x, y: centre.y, z: 1500 },
      up: { x: 0, y: 0, z: 1 },
    },
    scale: 1 / 48,
    ...base(doc),
  };
}

/** A section looking `side`-ward through the middle of the building, with the marker that moves it. */
export function sectionFor(
  doc: ProjectDocument,
  looking: Side,
  centre: { x: number; y: number },
  ids: Ids,
): { view: SavedView; marker: Annotation } {
  const look = LOOK[looking];
  const view: SavedView = {
    id: ids(),
    name: `Section looking ${looking}`,
    kind: 'section',
    camera: {
      position: { x: centre.x - look.x * 20000, y: centre.y - look.y * 20000, z: 1500 },
      target: { x: centre.x, y: centre.y, z: 1500 },
      up: { x: 0, y: 0, z: 1 },
    },
    clip: {
      plane: {
        origin: { x: centre.x, y: centre.y, z: 0 },
        normal: { x: look.x, y: look.y, z: 0 },
      },
    },
    viewDepth: 20000,
    scale: 1 / 48,
    ...base(doc),
  };
  const marker: Annotation = {
    id: ids(),
    kind: 'sectionMarker',
    viewId: view.id,
    position: { x: centre.x, y: centre.y, z: 0 },
    direction: { x: look.x, y: look.y, z: 0 },
    label: view.name,
    phaseCreatedId: doc.settings.currentPhaseId,
  };
  return { view, marker };
}

export function markerOf(doc: ProjectDocument, viewId: string): Annotation | undefined {
  return Object.values(doc.annotations).find(
    (a) => a.viewId === viewId && (a.kind === 'sectionMarker' || a.kind === 'elevationMarker'),
  );
}

/** Where along its line of sight the marker stands: the number a person edits to slide a section. */
export function markerDistance(marker: Annotation): number {
  const d = marker.direction ?? { x: 0, y: 1, z: 0 };
  const p = marker.position ?? { x: 0, y: 0, z: 0 };
  return p.x * d.x + p.y * d.y;
}

/** The marker slid so its distance along the line of sight is `distance`, keeping where it stands across that line. */
export function markerAt(marker: Annotation, distance: number): Annotation {
  const d = marker.direction ?? { x: 0, y: 1, z: 0 };
  const p = marker.position ?? { x: 0, y: 0, z: 0 };
  const along = p.x * d.x + p.y * d.y;
  return {
    ...marker,
    position: { x: p.x + d.x * (distance - along), y: p.y + d.y * (distance - along), z: p.z },
  };
}

export function sheetNumber(existing: number): string {
  return `A-${String(101 + existing)}`;
}

export function newSheet(
  doc: ProjectDocument,
  viewports: DrawingSheet['viewports'],
  ids: Ids,
): DrawingSheet {
  const n = Object.keys(doc.sheets).length;
  return {
    id: ids(),
    name: `Sheet ${n + 1}`,
    number: sheetNumber(n),
    size: doc.settings.unitSystem === 'metric' ? 'a1' : 'arch-d',
    orientation: 'landscape',
    titleBlock: {},
    viewports,
  };
}
