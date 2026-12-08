import { resolverForProject } from '@homecad/catalog';
import type { Command, ProjectDocument, SelectionItem } from '@homecad/core';
import { levelPlane } from '@homecad/geometry';
import { AssemblyTool, type AssemblyKind } from '../tools/assembly-tool';
import type { AppController } from './app-controller';
import type { MenuRow } from './context-actions';
import { lengthText } from '../tools/tool';
import { sketchEdges, sketchesOf } from './sketch';
import { appIds } from './project-session';

/** What can be built along a sketch, and what it needs (a line, or a closed shape). */
export const SKETCH_BUILDS: ReadonlyArray<{
  kind: AssemblyKind;
  label: string;
  needs: 'line' | 'shape';
}> = [
  { kind: 'wall', label: 'Walls (outside)', needs: 'line' },
  { kind: 'interiorWall', label: 'Interior walls', needs: 'line' },
  { kind: 'masonryWall', label: 'Block or brick wall (basement)', needs: 'line' },
  { kind: 'foundation', label: 'Foundation (footing and stem wall)', needs: 'shape' },
  { kind: 'floor', label: 'Floor', needs: 'shape' },
  { kind: 'slab', label: 'Concrete slab or pad', needs: 'shape' },
  { kind: 'patio', label: 'Patio', needs: 'shape' },
  { kind: 'deck', label: 'Deck', needs: 'shape' },
  { kind: 'pool', label: 'Pool', needs: 'shape' },
  { kind: 'fence', label: 'Fence', needs: 'line' },
  { kind: 'path', label: 'Walkway', needs: 'line' },
];

/** What a wall built on one sketch line can be: framed in wood (2×4 or 2×6, outside or inside) or laid in block or brick. */
export interface SketchWallType {
  readonly id: string;
  readonly label: string;
  readonly kind: AssemblyKind;
  readonly overrides: Record<string, unknown>;
}

const noAccessories = { lintelItem: '', bondBeam: null };
export const SKETCH_WALL_TYPES: readonly SketchWallType[] = [
  { id: 'wood-2x4-ext', label: '2×4 wood wall, outside', kind: 'wall', overrides: {} },
  {
    id: 'wood-2x6-ext',
    label: '2×6 wood wall, outside',
    kind: 'wall',
    overrides: { studItem: 'lumber.spf.2x6' },
  },
  { id: 'wood-2x4-int', label: '2×4 wood wall, inside', kind: 'interiorWall', overrides: {} },
  {
    id: 'wood-2x6-int',
    label: '2×6 wood wall, inside',
    kind: 'interiorWall',
    overrides: { studItem: 'lumber.spf.2x6' },
  },
  ...[4, 6, 8, 10, 12].map((w): SketchWallType => ({
    id: `block-${w}`,
    label: `${w} inch concrete block wall`,
    kind: 'masonryWall',
    overrides:
      w === 8
        ? {}
        : {
            unitItem: `masonry.cmu.${w}x8x16`,
            halfItem: `masonry.cmu.${w}x8x8-half`,
            hollow: true,
            ...noAccessories,
          },
  })),
  {
    id: 'brick',
    label: 'Brick wall (modular brick)',
    kind: 'masonryWall',
    overrides: {
      unitItem: 'masonry.brick.modular',
      halfItem: '',
      hollow: false,
      reinforcement: null,
      ...noAccessories,
    },
  },
];

export interface SketchBuild {
  readonly commands: readonly Command[];
  readonly select: readonly SelectionItem[];
  readonly label: string;
}

/** The commands that build `kind` along a sketch, or the reason it cannot be done. */
export function buildAlongSketch(
  doc: ProjectDocument,
  sketchId: string,
  kind: AssemblyKind,
  /** Build on one line of the sketch only (its index in the sketch's pieces), with these settings in place of the defaults. */
  only?: { readonly edge: number; readonly overrides: Record<string, unknown> },
): { ok: true; build: SketchBuild } | { ok: false; message: string } {
  const sketch = sketchesOf(doc).find((s) => s.id === sketchId);
  if (!sketch) return { ok: false, message: 'That sketch is gone' };
  const edge = only ? sketchEdges(sketch)[only.edge] : undefined;
  if (only && !edge) return { ok: false, message: 'That line is gone' };
  const level = sketch.levelId ? doc.levels[sketch.levelId] : undefined;
  const tool = new AssemblyTool(
    {
      doc,
      resolver: resolverForProject(doc),
      plane: levelPlane(sketch.points[0]?.z ?? level?.elevation ?? 0),
      ids: appIds,
      units: { unitSystem: doc.settings.unitSystem },
      selection: [],
      parts: new Map(),
      activeItemId: null,
      activeLevelId: sketch.levelId,
    },
    kind,
  );
  if (only) tool.overrides = only.overrides;
  const step = edge
    ? tool.fromSketch([edge.a, edge.b], false)
    : tool.fromSketch(sketch.points, sketch.closed);
  if (step.error) return { ok: false, message: step.error };
  return {
    ok: true,
    build: {
      commands: (step.commands ?? []) as Command[],
      select: step.select ?? [],
      label: step.label ?? 'Build from sketch',
    },
  };
}

/** The right-click menu for one line of a sketch: each wall type that can be built on it, with its thickness in the name. */
export function sketchWallRows(
  app: AppController,
  doc: ProjectDocument,
  sketchId: string,
  edge: number,
): MenuRow[] {
  const sketch = sketchesOf(doc).find((s) => s.id === sketchId);
  const length = sketch ? sketchEdges(sketch)[edge]?.length : undefined;
  const rows: MenuRow[] = [
    {
      id: 'sketch.head',
      label: `Build a wall on this line${length ? ` (${lengthText(length, { unitSystem: doc.settings.unitSystem })})` : ''}`,
      disabled: true,
      run: () => undefined,
    },
    'separator',
  ];
  for (const t of SKETCH_WALL_TYPES)
    rows.push({
      id: `sketch.wall.${t.id}`,
      label: t.label,
      run: () => {
        const r = buildAlongSketch(doc, sketchId, t.kind, { edge, overrides: t.overrides });
        if (!r.ok) return app.notify('error', r.message);
        const res = app.bus.transaction(r.build.label, (tx) => {
          for (const c of r.build.commands) tx.dispatch(c);
        });
        if (!res.ok) return app.notify('error', res.error.message);
        if (r.build.select.length > 0) app.selection.select([...r.build.select], 'replace');
      },
    });
  return rows;
}
