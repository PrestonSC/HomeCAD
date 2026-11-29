import { composeTransforms, type PartDims, type PartOverride } from '@homecad/core';
import type { GeneratedPart } from './types';

/** A generated part with the user's override applied, plus the phase fields an override may set. */
export interface FinalPart extends GeneratedPart {
  readonly phaseCreatedId?: string;
  readonly phaseDemolishedId?: string | null;
}

/**
 * ADR-0004 §4: after generation, an override can suppress a part, swap its material, nudge it, change its dimensions, add
 * cuts, replace its finish or move it to another phase. Returns `null` for a suppressed part.
 */
export function applyOverride(part: GeneratedPart, o: PartOverride | undefined): FinalPart | null {
  if (!o) return part;
  if (o.suppress) return null;
  return {
    ...part,
    catalogItemId: o.catalogItemId ?? part.catalogItemId,
    ...(o.variantId !== undefined
      ? { variantId: o.variantId }
      : part.variantId !== undefined
        ? { variantId: part.variantId }
        : {}),
    transform: o.transformDelta
      ? composeTransforms(o.transformDelta, part.transform)
      : part.transform,
    dims: o.dims ? ({ ...part.dims, ...o.dims } as PartDims) : part.dims,
    ops: [...(part.ops ?? []), ...(o.extraOps ?? [])],
    ...(o.finish ? { finish: o.finish } : {}),
    ...(o.phaseCreatedId !== undefined ? { phaseCreatedId: o.phaseCreatedId } : {}),
    ...(o.phaseDemolishedId !== undefined ? { phaseDemolishedId: o.phaseDemolishedId } : {}),
  };
}

/** Role keys that have an override but no generated part: the user is told, and nothing is deleted. */
export function orphanedKeys(
  overrides: Readonly<Record<string, unknown>>,
  generated: ReadonlySet<string>,
): string[] {
  return Object.keys(overrides)
    .filter((k) => !generated.has(k))
    .sort();
}
