import type { Id } from '../ids';
import type { ProjectDocument, SavedView } from '../schema';
import { phaseVisibility, type PhaseFilter, type PhaseStyle } from './phase';

export interface VisibilityContext {
  /** The phase being viewed. */
  readonly phaseId: Id;
  readonly phaseFilter: PhaseFilter;
  /** `optionSetId → optionId`. Sets that are missing fall back to their primary option. */
  readonly optionSelection: Readonly<Record<string, Id>>;
  /** Extra layers hidden by this view, on top of each layer's own `visible` flag. */
  readonly hiddenLayerIds?: readonly Id[];
  /** Entities hidden by this view (or generated parts as `assemblyId#roleKey`). */
  readonly hiddenEntityIds?: readonly string[];
  /** Show entities that carry the `hidden` flag (e.g. while editing them). */
  readonly includeHidden?: boolean;
}

export type HiddenReason = 'flag' | 'view' | 'layer' | 'option' | 'phase' | 'ancestor';

export interface Visibility {
  readonly visible: boolean;
  readonly style: PhaseStyle;
  /** Why it is hidden; absent when visible. */
  readonly reason?: HiddenReason;
}

export type EntityKind = 'structure' | 'level' | 'assembly' | 'part' | 'annotation' | 'group';

/** The project's current phase and option choices, with the given filter. */
export function contextFromSettings(
  doc: ProjectDocument,
  phaseFilter: PhaseFilter = 'complete',
): VisibilityContext {
  return {
    phaseId: doc.settings.currentPhaseId,
    phaseFilter,
    optionSelection: doc.settings.activeOptionSelection,
  };
}

/** Everything a saved view says about what to show. */
export function contextFromView(doc: ProjectDocument, view: SavedView): VisibilityContext {
  return {
    phaseId: view.phaseId,
    phaseFilter: view.phaseFilter ?? 'complete',
    optionSelection: view.optionSelection,
    ...(view.hiddenLayerIds ? { hiddenLayerIds: view.hiddenLayerIds } : {}),
    ...(view.hiddenEntityIds ? { hiddenEntityIds: view.hiddenEntityIds } : {}),
  };
}

interface Own {
  id: string;
  phaseCreatedId: Id;
  phaseDemolishedId?: Id | null | undefined;
  optionId?: Id | null | undefined;
  layerId?: Id | undefined;
  hidden?: boolean | undefined;
}

export interface VisibilityEvaluator {
  /** Visibility of a stored entity, including whether its host/owner chain is visible. */
  entity(kind: EntityKind, id: Id): Visibility;
  /**
   * Visibility of a part an assembly generates. `phaseCreatedId`/`phaseDemolishedId` come from the generator or a
   * per-part override (e.g. a stud demolished by a new window); they default to the assembly's own.
   */
  generatedPart(
    assemblyId: Id,
    roleKey: string,
    phases?: { phaseCreatedId?: Id; phaseDemolishedId?: Id | null },
  ): Visibility;
}

const VISIBLE: Visibility = { visible: true, style: 'normal' };

/** Builds an evaluator for one document + context. Memoized: build once per render pass, not per entity. */
export function createVisibilityEvaluator(
  doc: ProjectDocument,
  ctx: VisibilityContext,
): VisibilityEvaluator {
  const hiddenLayers = new Set(ctx.hiddenLayerIds ?? []);
  const hiddenEntities = new Set(ctx.hiddenEntityIds ?? []);
  const memo = new Map<string, Visibility>();
  const inProgress = new Set<string>();

  const own = (e: Own): Visibility => {
    if (e.hidden && !ctx.includeHidden) return { visible: false, style: 'hidden', reason: 'flag' };
    if (hiddenEntities.has(e.id)) return { visible: false, style: 'hidden', reason: 'view' };
    if (e.layerId && (hiddenLayers.has(e.layerId) || doc.layers[e.layerId]?.visible === false))
      return { visible: false, style: 'hidden', reason: 'layer' };
    if (e.optionId) {
      const opt = doc.options[e.optionId];
      const chosen = opt
        ? (ctx.optionSelection[opt.setId] ?? doc.optionSets[opt.setId]?.primaryOptionId)
        : undefined;
      if (!opt || chosen !== e.optionId)
        return { visible: false, style: 'hidden', reason: 'option' };
    }
    const ph = phaseVisibility(
      doc.phases,
      e.phaseCreatedId,
      e.phaseDemolishedId,
      ctx.phaseId,
      ctx.phaseFilter,
    );
    if (ph.style === 'hidden') return { visible: false, style: 'hidden', reason: 'phase' };
    return { visible: true, style: ph.style };
  };

  const withAncestors = (
    self: Visibility,
    ancestors: ReadonlyArray<[EntityKind, Id] | 'site'>,
  ): Visibility => {
    if (!self.visible) return self;
    for (const a of ancestors) {
      if (a === 'site') continue;
      if (!entity(a[0], a[1]).visible)
        return { visible: false, style: 'hidden', reason: 'ancestor' };
    }
    return self;
  };

  const hostChain = (
    h:
      | { kind: 'level'; levelId: Id }
      | { kind: 'site' }
      | { kind: 'assembly'; assemblyId: Id }
      | undefined,
  ): Array<[EntityKind, Id] | 'site'> => {
    if (!h) return [];
    if (h.kind === 'level') return [['level', h.levelId]];
    if (h.kind === 'assembly') return [['assembly', h.assemblyId]];
    return ['site'];
  };

  function entity(kind: EntityKind, id: Id): Visibility {
    const key = `${kind}:${id}`;
    const cached = memo.get(key);
    if (cached) return cached;
    if (inProgress.has(key)) return VISIBLE; // a host cycle (reported elsewhere) must not recurse forever
    inProgress.add(key);
    let result: Visibility;
    switch (kind) {
      case 'structure': {
        const e = doc.structures[id];
        result = e ? own(e) : VISIBLE;
        break;
      }
      case 'level': {
        const e = doc.levels[id];
        result = e ? withAncestors(own(e), [['structure', e.structureId]]) : VISIBLE;
        break;
      }
      case 'assembly': {
        const e = doc.assemblies[id];
        result = e ? withAncestors(own(e), hostChain(e.host)) : VISIBLE;
        break;
      }
      case 'part': {
        const e = doc.parts[id];
        result = e
          ? withAncestors(own(e), [
              ...(e.ownerAssemblyId
                ? ([['assembly', e.ownerAssemblyId]] as Array<[EntityKind, Id]>)
                : []),
              ...hostChain(e.hostRef),
            ])
          : VISIBLE;
        break;
      }
      case 'annotation': {
        const e = doc.annotations[id];
        result = e ? withAncestors(own(e), e.levelId ? [['level', e.levelId]] : []) : VISIBLE;
        break;
      }
      case 'group': {
        const e = doc.groups[id];
        result = e ? own(e) : VISIBLE;
        break;
      }
    }
    inProgress.delete(key);
    memo.set(key, result);
    return result;
  }

  return {
    entity,
    generatedPart(assemblyId, roleKey, phases = {}) {
      const asm = doc.assemblies[assemblyId];
      if (!asm) return VISIBLE;
      const parent = entity('assembly', assemblyId);
      if (!parent.visible) return { visible: false, style: 'hidden', reason: 'ancestor' };
      const partId = `${assemblyId}#${roleKey}`;
      if (hiddenEntities.has(partId)) return { visible: false, style: 'hidden', reason: 'view' };
      const ph = phaseVisibility(
        doc.phases,
        phases.phaseCreatedId ?? asm.phaseCreatedId,
        phases.phaseDemolishedId !== undefined ? phases.phaseDemolishedId : asm.phaseDemolishedId,
        ctx.phaseId,
        ctx.phaseFilter,
      );
      return ph.style === 'hidden'
        ? { visible: false, style: 'hidden', reason: 'phase' }
        : { visible: true, style: ph.style };
    },
  };
}
