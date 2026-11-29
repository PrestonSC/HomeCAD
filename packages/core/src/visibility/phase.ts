import type { Id } from '../ids';
import type { Phase } from '../schema';

/** Which phases a view shows (docs/design/remodel-phasing-and-options.md §1). */
export type PhaseFilter = 'complete' | 'existingDemo' | 'newOnly' | 'allPhases';

/** How an entity relates to the phase being viewed. */
export type PhaseCategory =
  | 'existing' // built before the project, still standing
  | 'newHere' // created in the viewed phase
  | 'newEarlier' // created in an earlier new phase, still standing
  | 'demolishedHere' // removed in the viewed phase
  | 'demolishedEarlier' // removed in an earlier phase
  | 'notYet' // created in a later phase
  | 'never'; // created and demolished in the same phase, so it never stands

/** How to draw it. `ghost` = gray context, `demolished` = red dashed, `highlight` = emphasised new work. */
export type PhaseStyle = 'normal' | 'ghost' | 'demolished' | 'highlight' | 'hidden';

/** Rows are filters, columns are categories. This is the table from the design doc, verbatim. */
const STYLE: Record<PhaseFilter, Record<PhaseCategory, PhaseStyle>> = {
  complete: {
    existing: 'normal',
    demolishedHere: 'hidden',
    newHere: 'normal',
    newEarlier: 'normal',
    demolishedEarlier: 'hidden',
    notYet: 'hidden',
    never: 'hidden',
  },
  existingDemo: {
    existing: 'ghost',
    demolishedHere: 'demolished',
    newHere: 'hidden',
    newEarlier: 'ghost',
    demolishedEarlier: 'hidden',
    notYet: 'hidden',
    never: 'hidden',
  },
  newOnly: {
    existing: 'hidden',
    demolishedHere: 'hidden',
    newHere: 'normal',
    newEarlier: 'ghost',
    demolishedEarlier: 'hidden',
    notYet: 'hidden',
    never: 'hidden',
  },
  allPhases: {
    existing: 'ghost',
    demolishedHere: 'demolished',
    newHere: 'highlight',
    newEarlier: 'normal',
    demolishedEarlier: 'demolished',
    notYet: 'hidden',
    never: 'hidden',
  },
};

export const phaseStyleFor = (category: PhaseCategory, filter: PhaseFilter): PhaseStyle =>
  STYLE[filter][category];

export function classifyPhase(
  phases: readonly Phase[],
  createdId: Id,
  demolishedId: Id | null | undefined,
  viewPhaseId: Id,
): PhaseCategory {
  const byId = new Map(phases.map((p) => [p.id, p]));
  const created = byId.get(createdId);
  if (!created) return 'notYet'; // refers to a phase that does not exist: do not draw it
  // An unknown view phase is treated as "the end of the project".
  const p = byId.get(viewPhaseId)?.order ?? Math.max(...phases.map((x) => x.order));
  const c = created.order;
  const d = demolishedId ? (byId.get(demolishedId)?.order ?? Infinity) : Infinity;

  if (c > p) return 'notYet';
  if (d <= c) return 'never';
  if (d < p) return 'demolishedEarlier';
  if (d === p) return 'demolishedHere';
  if (created.kind === 'existing') return 'existing';
  return c === p ? 'newHere' : 'newEarlier';
}

export interface PhaseVisibility {
  readonly category: PhaseCategory;
  readonly style: PhaseStyle;
}

export function phaseVisibility(
  phases: readonly Phase[],
  createdId: Id,
  demolishedId: Id | null | undefined,
  viewPhaseId: Id,
  filter: PhaseFilter,
): PhaseVisibility {
  const category = classifyPhase(phases, createdId, demolishedId, viewPhaseId);
  return { category, style: phaseStyleFor(category, filter) };
}
