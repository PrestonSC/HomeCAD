import {
  contextFromSettings,
  createVisibilityEvaluator,
  type PhaseFilter,
  type PhaseStyle,
  type ProjectDocument,
} from '@homecad/core';
import type { ResolvedPart } from '@homecad/geometry';

/** The colour a part is drawn in for a phase style; `normal` keeps its own. */
const STYLE_COLOR: Readonly<Partial<Record<PhaseStyle, string>>> = {
  ghost: '#a0a6ad',
  demolished: '#d9473f',
};

export interface PhasedParts {
  readonly shown: ResolvedPart[];
  /** How many parts were drawn in each style, and how many were left out. */
  readonly counts: Readonly<Record<PhaseStyle, number>>;
}

/**
 * The parts to draw for the project's current phase and option choices under a phase filter: parts the filter hides are left out,
 * existing construction is grey and demolished work red (remodel-phasing-and-options.md §1, the filter table).
 */
export function phasedParts(
  doc: ProjectDocument,
  parts: readonly ResolvedPart[],
  filter: PhaseFilter,
): PhasedParts {
  const visible = createVisibilityEvaluator(doc, contextFromSettings(doc, filter));
  const counts: Record<PhaseStyle, number> = {
    normal: 0,
    ghost: 0,
    demolished: 0,
    highlight: 0,
    hidden: 0,
  };
  const shown: ResolvedPart[] = [];
  for (const p of parts) {
    if (!p.drawn) continue;
    const v =
      p.source === 'generated' && p.assemblyId
        ? visible.generatedPart(p.assemblyId, p.id.slice(p.assemblyId.length + 1), {
            phaseCreatedId: p.phaseCreatedId,
            phaseDemolishedId: p.phaseDemolishedId,
          })
        : visible.entity('part', p.id);
    if (!v.visible) {
      counts.hidden++;
      continue;
    }
    counts[v.style]++;
    const color = STYLE_COLOR[v.style];
    shown.push(color ? { ...p, color, materialKey: `${p.materialKey}|${v.style}` } : p);
  }
  return { shown, counts };
}
