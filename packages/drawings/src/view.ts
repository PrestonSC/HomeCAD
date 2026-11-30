import type { Annotation, ProjectDocument, SavedView, Vec3 } from '@homecad/core';
import type { ItemLookup, ResolvedPart } from '@homecad/geometry';
import { elevation, type Side } from './elevation';
import { makeDrawing, type Drawing2D } from './model';
import { planAnnotationLayer } from './annotations';
import { planView } from './plan';
import { sectionView } from './section';

const horizontal = (v: Vec3): { x: number; y: number } | null => {
  const l = Math.hypot(v.x, v.y);
  return l < 1e-9 ? null : { x: v.x / l, y: v.y / l };
};

/**
 * A view as it is now: a section or elevation that has a marker in the plan takes its place and direction from the marker,
 * so moving the marker moves the view. Everything else is the view as saved.
 */
export function effectiveView(doc: ProjectDocument, view: SavedView): SavedView {
  const marker = Object.values(doc.annotations).find(
    (a: Annotation) =>
      a.viewId === view.id &&
      (a.kind === 'sectionMarker' || a.kind === 'elevationMarker') &&
      a.position &&
      a.direction,
  );
  if (!marker?.position || !marker.direction) return view;
  const look = horizontal(marker.direction);
  if (!look) return view;
  const p = marker.position;
  const camera = {
    ...view.camera,
    position: { x: p.x - look.x * 10000, y: p.y - look.y * 10000, z: view.camera.position.z },
    target: { x: p.x, y: p.y, z: view.camera.target.z },
  };
  return view.kind === 'section'
    ? {
        ...view,
        camera,
        clip: { ...view.clip, plane: { origin: p, normal: { x: look.x, y: look.y, z: 0 } } },
      }
    : { ...view, camera };
}

const sideOf = (look: { x: number; y: number }): Side =>
  Math.abs(look.y) >= Math.abs(look.x)
    ? look.y > 0
      ? 'south'
      : 'north'
    : look.x > 0
      ? 'west'
      : 'east';

/** The drawing for a saved view, or `null` for kinds that are not drawings (3D views). */
export interface DrawContext {
  /** Ground height at a world point; elevations then show the terrain profile. */
  readonly groundAt?: (x: number, y: number) => number;
}

export function drawView(
  doc: ProjectDocument,
  parts: readonly ResolvedPart[],
  lookup: ItemLookup,
  saved: SavedView,
  ctx: DrawContext = {},
): Drawing2D | null {
  const view = effectiveView(doc, saved);
  const filter = (p: ResolvedPart): boolean => view.hiddenEntityIds?.includes(p.id) !== true;
  const ground = ctx.groundAt ? { groundAt: ctx.groundAt } : {};
  switch (view.kind) {
    case 'plan': {
      const level = view.levelId ? doc.levels[view.levelId] : undefined;
      const plan = planView(doc, parts, lookup, {
        cutZ: (level?.elevation ?? 0) + (view.cutHeight ?? 1219.2),
        // at 1/4" = 1' and smaller a wall is one band, not every stud
        wallBands: (view.scale ?? 1 / 48) <= 1 / 48 + 1e-9,
        ...(view.viewDepth !== undefined ? { depth: view.viewDepth } : {}),
        filter,
      });
      return makeDrawing([...plan.layers, planAnnotationLayer(doc, parts, view)]);
    }
    case 'elevation': {
      const look = horizontal({
        x: view.camera.target.x - view.camera.position.x,
        y: view.camera.target.y - view.camera.position.y,
        z: 0,
      });
      if (!look) return null;
      // along a cardinal direction use the named side; at any other angle use the exact axes
      const cardinal = Math.abs(look.x) < 1e-6 || Math.abs(look.y) < 1e-6;
      return cardinal
        ? elevation(parts, lookup, { side: sideOf(look), filter, ...ground })
        : elevation(parts, lookup, {
            axes: {
              right: { x: look.y, y: -look.x, z: 0 },
              forward: { x: look.x, y: look.y, z: 0 },
            },
            filter,
          });
    }
    case 'section': {
      const plane = view.clip?.plane;
      const look = plane ? horizontal(plane.normal) : null;
      if (!plane || !look) return null;
      return sectionView(parts, lookup, {
        origin: plane.origin,
        look,
        ...(view.viewDepth !== undefined ? { depth: view.viewDepth } : {}),
        filter,
      });
    }
    default:
      return null;
  }
}
