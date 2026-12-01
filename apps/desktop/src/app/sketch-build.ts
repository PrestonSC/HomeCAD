import { resolverForProject } from '@homecad/catalog';
import type { Command, ProjectDocument, SelectionItem } from '@homecad/core';
import { levelPlane } from '@homecad/geometry';
import { AssemblyTool, type AssemblyKind } from '../tools/assembly-tool';
import { sketchesOf } from './sketch';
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
): { ok: true; build: SketchBuild } | { ok: false; message: string } {
  const sketch = sketchesOf(doc).find((s) => s.id === sketchId);
  if (!sketch) return { ok: false, message: 'That sketch is gone' };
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
  const step = tool.fromSketch(sketch.points, sketch.closed);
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
