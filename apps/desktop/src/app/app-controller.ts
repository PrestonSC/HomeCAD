import { AssemblyEngine, createDefaultRegistry, type EngineResult } from '@homecad/assemblies';
import { createTerrain, setbackViolations, type TerrainQuery } from '@homecad/site';
import { resolverForProject, type CatalogResolver } from '@homecad/catalog';
import {
  CommandBus,
  DocumentStore,
  SelectionStore,
  builtinCommands,
  type PhaseFilter,
  type ProjectDocument,
} from '@homecad/core';
import {
  PlatformError,
  projectFileName,
  type FileRef,
  type PlatformAdapter,
  type RecentFile,
} from '../platform/types';
import { createProject, type NewProjectOptions } from './new-project';
import { existingLock } from './existing-lock';
import { BomController, type BomRunner } from './bom-controller';
import { workerBomRunner } from './bom-runner';
import { appIds, decodeProject, encodeProject, newProject, nowIso } from './project-session';
import {
  clearRecovery,
  listRecoveries,
  loadRecovery,
  writeRecovery,
  type RecoveryEntry,
} from './recovery';

export interface Notice {
  readonly kind: 'info' | 'error';
  readonly text: string;
  /** Changes with every notice so the UI can tell two identical messages apart. */
  readonly id: number;
}

/** Whether fasteners are drawn: not at all, only on what is selected, or on everything (capped). */
export type FastenerMode = 'off' | 'selection' | 'all';

/** How the site is shown: contour spacing (mm, or `null` for none) and the sun. A view setting, not part of the project. */
export interface SiteView {
  readonly contourInterval: number | null;
  readonly sun: { readonly on: boolean; readonly date: string; readonly hour: number };
}
export const DEFAULT_SITE_VIEW: SiteView = {
  contourInterval: 500,
  sun: { on: false, date: '2026-06-21', hour: 12 },
};

export interface AppSnapshot {
  readonly doc: ProjectDocument;
  readonly file: FileRef | null;
  readonly dirty: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undoLabel: string | undefined;
  /** Every undo and redo step's label (see `CommandBus.history`). */
  readonly history: { readonly undo: readonly string[]; readonly redo: readonly string[] };
  readonly redoLabel: string | undefined;
  readonly recents: readonly RecentFile[];
  /** Unsaved work found at startup that the user can bring back. */
  readonly recoverable: readonly RecoveryEntry[];
  /** The catalog item chosen in the browser: what the Place Part tool will place. */
  readonly activeCatalogItemId: string | null;
  readonly notice: Notice | null;
  readonly title: string;
  readonly fasteners: FastenerMode;
  readonly siteView: SiteView;
  /** Which phases the viewport shows and how (a view setting). */
  readonly phaseFilter: PhaseFilter;
  /** Allow edits to construction made in the Existing phase while working in a new one. */
  readonly editExisting: boolean;
  /** The design option new work goes in, if the person is working inside one. */
  readonly editOption: { readonly setId: string; readonly optionId: string } | null;
  /** The level new work is drawn on, and the plan shows (`null`: the ground). */
  readonly activeLevelId: string | null;
}

/** Adds a warning for every assembly that stands outside the lot or inside a setback. */
export function withSetbacks(doc: ProjectDocument, result: EngineResult): EngineResult {
  const boundary = doc.site.boundary?.polygon;
  if (!boundary || boundary.length < 3) return result;
  const footprints = new Map<string, { outer: Array<{ x: number; y: number }> }>();
  for (const [id, o] of result.outputs)
    if (o.footprint) footprints.set(id, { outer: [...o.footprint.outer] });
  const bad = setbackViolations(boundary, doc.site.setbacks, footprints);
  if (bad.size === 0) return result;
  const extra = [...bad].map(([id, area]) => ({
    severity: 'warning' as const,
    code: 'SETBACK_VIOLATION',
    message: `${doc.assemblies[id]?.name ?? 'An assembly'} reaches outside the buildable area by about ${Math.round(area / 92_903.04)} sq ft`,
    entityId: id,
  }));
  return { ...result, diagnostics: [...result.diagnostics, ...extra] };
}

export const windowTitle = (name: string, dirty: boolean): string =>
  `${dirty ? '● ' : ''}${name} — HomeCAD`;

/**
 * The open project and everything you do to it: the document store, the command bus (the only way to edit it), the
 * selection, and the file actions. Plain TypeScript with no React, so it is unit-tested directly; the UI subscribes through
 * `subscribe`/`getSnapshot` (compatible with `useSyncExternalStore`).
 */
export class AppController {
  readonly store: DocumentStore;
  readonly bus: CommandBus;
  readonly selection = new SelectionStore();

  private file: FileRef | null = null;
  private recents: readonly RecentFile[] = [];
  private recoverable: readonly RecoveryEntry[] = [];
  /** A recovered project counts as unsaved until it is saved, even though its history is empty. */
  private recovered = false;
  private activeCatalogItemId: string | null = null;
  private fastenerMode: FastenerMode = 'off';
  private phaseFilterState: PhaseFilter = 'complete';
  private editExistingState = false;
  private editOptionState: { setId: string; optionId: string } | null = null;
  private siteViewState: SiteView = DEFAULT_SITE_VIEW;
  private activeLevel: string | null = null;
  private autosaveTimer: ReturnType<typeof setInterval> | undefined;
  private notice: Notice | null = null;
  private noticeSeq = 0;
  private busy = false;
  private snapshot: AppSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly detach: Array<() => void> = [];
  private lastTitle = '';

  constructor(
    private readonly platform: PlatformAdapter,
    private readonly options: {
      readonly autosaveMs?: number;
      /** Builds material lists; the app uses a Web Worker, tests pass a plain function. */
      readonly bomRunner?: BomRunner;
    } = {},
  ) {
    this.store = new DocumentStore(newProject());
    this.bus = new CommandBus(this.store, {
      guard: (command, doc) => existingLock(command, doc, this.editExistingState),
    }).registerAll(builtinCommands);
    this.detach.push(
      this.selection.attach(this.store),
      this.store.subscribe(() => this.refresh()),
    );
    this.snapshot = this.compute();
    void this.syncTitle();
  }

  private readonly engine = new AssemblyEngine(createDefaultRegistry());
  private resolved: { doc: ProjectDocument; result: EngineResult } | undefined;
  private terrainMemo:
    { terrain: ProjectDocument['site']['terrain']; query: TerrainQuery } | undefined;
  private resolverMemo: { key: readonly unknown[]; resolver: CatalogResolver } | undefined;

  /** The catalog lookup for the open project; rebuilt only when its catalog sections change. */
  catalog(): CatalogResolver {
    const doc = this.store.getDoc();
    const key = [doc.catalog, doc.settings.catalogIds];
    if (!this.resolverMemo || this.resolverMemo.key.some((k, i) => k !== key[i]))
      this.resolverMemo = { key, resolver: resolverForProject(doc) };
    return this.resolverMemo.resolver;
  }

  /**
   * Every part of the project, hand-placed and generated, with what the generators had to say. Worked out once per edit and
   * shared by the viewport and the Problems panel.
   */
  /** The ground, rebuilt only when the site's terrain changes. */
  terrain(): TerrainQuery {
    const terrain = this.store.getDoc().site.terrain;
    if (this.terrainMemo?.terrain !== terrain)
      this.terrainMemo = { terrain, query: createTerrain(terrain) };
    return this.terrainMemo.query;
  }

  parts(): EngineResult {
    const doc = this.store.getDoc();
    if (this.resolved?.doc !== doc)
      this.resolved = {
        doc,
        result: withSetbacks(
          doc,
          this.engine.resolve(doc, this.catalog(), { site: this.terrain() }),
        ),
      };
    return this.resolved.result;
  }

  private bomController: BomController | undefined;

  /** The material list. Created the first time something asks for it, so the worker only starts when a panel needs it. */
  get bom(): BomController {
    return (this.bomController ??= new BomController(
      this.store,
      this.selection,
      this.options.bomRunner ?? workerBomRunner(),
      nowIso,
    ));
  }

  /** Saves a file the user asked for (a CSV, a PDF…) through the platform's save dialog or a download. */
  async exportFile(bytes: Uint8Array, suggestedName: string, mime: string): Promise<boolean> {
    try {
      const saved = await this.platform.exportFile(bytes, suggestedName, mime);
      if (saved) this.say('info', `Saved ${suggestedName}`);
      return saved;
    } catch (e) {
      this.say(
        'error',
        `Could not save ${suggestedName}: ${e instanceof Error ? e.message : String(e)}`,
      );
      return false;
    }
  }

  // ───────────────────────────── observable state ─────────────────────────────

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): AppSnapshot => this.snapshot;

  private compute(): AppSnapshot {
    const doc = this.store.getDoc();
    const dirty = this.bus.isDirty() || this.recovered;
    return {
      doc,
      file: this.file,
      dirty,
      canUndo: this.bus.canUndo(),
      canRedo: this.bus.canRedo(),
      undoLabel: this.bus.undoLabel(),
      history: this.bus.history(),
      redoLabel: this.bus.redoLabel(),
      recents: this.recents,
      recoverable: this.recoverable,
      activeCatalogItemId: this.activeCatalogItemId,
      fasteners: this.fastenerMode,
      siteView: this.siteViewState,
      phaseFilter: this.phaseFilterState,
      editExisting: this.editExistingState,
      editOption: this.editOptionState,
      activeLevelId: doc.levels[this.activeLevel ?? ''] ? this.activeLevel : null,
      notice: this.notice,
      title: windowTitle(doc.name, dirty),
    };
  }

  /** Recomputes the snapshot and notifies only if something actually changed (keeps React renders cheap). */
  private refresh(): void {
    const next = this.compute();
    const prev = this.snapshot;
    if (
      Object.keys(next).every((k) => next[k as keyof AppSnapshot] === prev[k as keyof AppSnapshot])
    )
      return;
    this.snapshot = next;
    for (const l of [...this.listeners]) l();
    void this.syncTitle();
  }

  private async syncTitle(): Promise<void> {
    const title = this.snapshot.title;
    if (title === this.lastTitle) return;
    this.lastTitle = title;
    try {
      await this.platform.setWindowTitle(title);
    } catch {
      /* a title is cosmetic: never let it break an action */
    }
  }

  /** Which phases the viewport shows (Complete, Existing + Demo, New only, All phases). */
  setPhaseFilter(filter: PhaseFilter): void {
    if (filter === this.phaseFilterState) return;
    this.phaseFilterState = filter;
    this.refresh();
  }

  /** Lets edits through to construction that already exists. */
  setEditExisting(on: boolean): void {
    if (on === this.editExistingState) return;
    this.editExistingState = on;
    this.refresh();
  }

  /** Work inside a design option: what is drawn from now on belongs to it. `null` to work on the plain project. */
  setEditOption(option: { setId: string; optionId: string } | null): void {
    this.editOptionState = option;
    this.refresh();
  }

  /** Draw fasteners on parts that have fastening rules (a view setting, not part of the project). */
  setFastenerMode(mode: FastenerMode): void {
    if (mode === this.fastenerMode) return;
    this.fastenerMode = mode;
    this.refresh();
  }

  /** Chooses the level to draw on: the working plane, new walls and floors, and the plan follow it. */
  setActiveLevel(id: string | null): void {
    if (id === this.activeLevel) return;
    this.activeLevel = id;
    this.refresh();
  }

  setSiteView(patch: { contourInterval?: number | null; sun?: Partial<SiteView['sun']> }): void {
    const next: SiteView = {
      contourInterval:
        patch.contourInterval === undefined
          ? this.siteViewState.contourInterval
          : patch.contourInterval,
      sun: { ...this.siteViewState.sun, ...patch.sun },
    };
    this.siteViewState = next;
    this.refresh();
  }

  /** Off, then selection, then all, then off again. */
  cycleFasteners(): void {
    const next: Record<FastenerMode, FastenerMode> = {
      off: 'selection',
      selection: 'all',
      all: 'off',
    };
    this.setFastenerMode(next[this.fastenerMode]);
  }

  /** Shows a message in the status line. */
  notify(kind: Notice['kind'], text: string): void {
    this.say(kind, text);
  }

  private say(kind: Notice['kind'], text: string): void {
    this.notice = { kind, text, id: ++this.noticeSeq };
    this.refresh();
  }

  dismissNotice(): void {
    if (this.notice) {
      this.notice = null;
      this.refresh();
    }
  }

  private fail(e: unknown): void {
    this.say('error', e instanceof PlatformError || e instanceof Error ? e.message : String(e));
  }

  dispose(): void {
    clearInterval(this.autosaveTimer);
    for (const d of this.detach) d();
    this.listeners.clear();
  }

  // ───────────────────────────── startup ─────────────────────────────

  /** Loads what is remembered between sessions (recent files, unsaved work) and starts autosave. Safe to call more than once. */
  async init(): Promise<void> {
    try {
      this.recents = await this.platform.getRecents();
    } catch {
      this.recents = [];
    }
    try {
      this.recoverable = await listRecoveries(this.platform);
    } catch {
      this.recoverable = [];
    }
    this.refresh();
    clearInterval(this.autosaveTimer);
    const ms =
      this.options.autosaveMs ?? (this.store.getDoc().settings.autosaveSeconds ?? 60) * 1000;
    if (ms > 0) this.autosaveTimer = setInterval(() => void this.autosaveNow(), ms);
  }

  // ───────────────────────────── autosave and recovery ─────────────────────────────

  /** Writes a recovery copy if there is unsaved work (and removes it when there is none). Never throws: it must not get in the way. */
  async autosaveNow(): Promise<void> {
    const doc = this.store.getDoc();
    try {
      if (this.snapshot.dirty) await writeRecovery(this.platform, doc, this.file, nowIso());
      else await clearRecovery(this.platform, doc.id);
    } catch {
      /* a failed autosave is retried on the next tick */
    }
  }

  private async forgetRecovery(projectId: string): Promise<void> {
    try {
      await clearRecovery(this.platform, projectId);
    } catch {
      /* nothing to clean up is fine */
    }
    if (this.recoverable.some((e) => e.projectId === projectId)) {
      this.recoverable = this.recoverable.filter((e) => e.projectId !== projectId);
      this.refresh();
    }
  }

  /** Brings back unsaved work found at startup. The project is shown as unsaved until it is saved. */
  recover = this.guarded(async (projectId: string) => {
    if (!(await this.okToReplace())) return;
    const r = await loadRecovery(this.platform, projectId);
    const entry = this.recoverable.find((e) => e.projectId === projectId);
    if (!r.ok) {
      await this.forgetRecovery(projectId);
      return this.say('error', `Could not recover: ${r.message}`);
    }
    this.replace(r.doc, entry?.file ?? null);
    this.recovered = true;
    // no longer offered, but the copy stays on disk until the work is saved: a second crash must not lose it
    this.recoverable = this.recoverable.filter((e) => e.projectId !== projectId);
    this.refresh();
    this.say('info', `Recovered "${r.doc.name}". Save it to keep it.`);
  });

  discardRecovery = this.guarded(async (projectId: string) => {
    await this.forgetRecovery(projectId);
  });

  /** For the window's close button: `true` when the app may close (nothing unsaved, or the user agreed to discard it). */
  async confirmClose(): Promise<boolean> {
    if (!this.snapshot.dirty) return true;
    const ok = await this.platform.confirm(
      `"${this.store.getDoc().name}" has unsaved changes. Quit without saving?`,
      { title: 'Unsaved changes', okLabel: 'Quit', cancelLabel: 'Cancel' },
    );
    // a recovery copy stays behind on purpose when the user quits with unsaved work after confirming
    if (ok) await this.autosaveNow();
    return ok;
  }

  /** Asks the platform to consult `confirmClose` before the window closes. Returns a function that stops doing so. */
  guardWindowClose(): () => void {
    return this.platform.onCloseRequested?.(() => this.confirmClose()) ?? (() => undefined);
  }

  // ───────────────────────────── editing ─────────────────────────────

  // ───────────────────────────── groups and components ─────────────────────────────

  /** The selected parts that are not in a group yet. */
  private freeSelectedParts(): string[] {
    const doc = this.store.getDoc();
    return this.selection.selection.items.flatMap((i) =>
      i.kind === 'part' && doc.parts[i.id] && !doc.parts[i.id]!.groupId ? [i.id] : [],
    );
  }

  /** Groups the selected parts so they select and move as one. */
  groupSelection(): void {
    const ids = this.freeSelectedParts();
    if (ids.length < 2)
      return this.say('error', 'Select two or more parts that are not in a group yet');
    const id = appIds();
    const r = this.bus.dispatch({
      type: 'group.create',
      payload: {
        group: {
          id,
          name: 'Group',
          phaseCreatedId: this.store.getDoc().settings.currentPhaseId,
          memberIds: ids,
        },
      },
    });
    if (!r.ok) return this.say('error', r.error.message);
    this.selection.select([{ kind: 'group', id }], 'replace');
  }

  /** Breaks the selected groups (and component instances) back into loose parts. */
  ungroupSelection(): void {
    const groups = this.selection.selection.items.flatMap((i) =>
      i.kind === 'group' ? [i.id] : [],
    );
    if (groups.length === 0) return this.say('error', 'Select a group first');
    const members = groups.flatMap((g) => this.store.getDoc().groups[g]?.memberIds ?? []);
    const r = this.bus.transaction(
      groups.length === 1 ? 'Ungroup' : `Ungroup ${groups.length} groups`,
      (tx) => {
        for (const id of groups) tx.dispatch({ type: 'group.ungroup', payload: { id } });
      },
    );
    if (!r.ok) return this.say('error', r.error.message);
    this.selection.select(
      members.map((id) => ({ kind: 'part' as const, id })),
      'replace',
    );
  }

  /** Saves the selected parts as a reusable component; what is selected becomes its first instance. */
  makeComponent(name: string): void {
    const ids = this.freeSelectedParts();
    const trimmed = name.trim();
    if (ids.length < 1)
      return this.say('error', 'Select the parts to save as a component (not already grouped)');
    if (trimmed === '') return this.say('error', 'Give the component a name');
    const doc = this.store.getDoc();
    const ps = ids.map((id) => doc.parts[id]!.transform.position);
    const origin = {
      position: {
        x: ps.reduce((s, p) => s + p.x, 0) / ps.length,
        y: ps.reduce((s, p) => s + p.y, 0) / ps.length,
        z: Math.min(...ps.map((p) => p.z)),
      },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
    };
    const instanceId = appIds();
    const r = this.bus.dispatch({
      type: 'component.create',
      payload: {
        definitionId: appIds(),
        instanceId,
        name: trimmed,
        phaseCreatedId: doc.settings.currentPhaseId,
        partIds: ids,
        definitionPartIds: ids.map(() => appIds()),
        origin,
      },
    });
    if (!r.ok) return this.say('error', r.error.message);
    this.selection.select([{ kind: 'group', id: instanceId }], 'replace');
    this.say('info', `Saved component "${trimmed}"`);
  }

  /** Shows a component's master copies for editing. */
  editComponent(definitionId: string): void {
    const r = this.bus.dispatch({
      type: 'component.setEditing',
      payload: { definitionId, editing: true },
    });
    if (!r.ok) this.say('error', r.error.message);
  }

  /** Hides the masters again and rebuilds every instance from them, as one undo step. */
  finishEditingComponent(definitionId: string): void {
    const r = this.bus.transaction('Update component', (tx) => {
      tx.dispatch({ type: 'component.setEditing', payload: { definitionId, editing: false } });
      const doc = this.store.getDoc();
      void doc;
    });
    if (!r.ok) return this.say('error', r.error.message);
    // instance ids are read after hiding, then every instance is rebuilt
    const doc = this.store.getDoc();
    const def = doc.groups[definitionId];
    if (!def) return;
    const newIds: Record<string, string[]> = {};
    for (const g of Object.values(doc.groups))
      if (g.componentId === definitionId && g.meta?.['component'] !== 'definition')
        newIds[g.id] = def.memberIds.map(() => appIds());
    const s = this.bus.dispatch({ type: 'component.sync', payload: { definitionId, newIds } });
    if (!s.ok) this.say('error', s.error.message);
    else
      this.say(
        'info',
        `Updated ${Object.keys(newIds).length} instance${Object.keys(newIds).length === 1 ? '' : 's'}`,
      );
  }

  deleteComponent(definitionId: string): void {
    const r = this.bus.dispatch({ type: 'component.delete', payload: { definitionId } });
    if (!r.ok) this.say('error', r.error.message);
  }

  setActiveCatalogItem(id: string | null): void {
    if (id === this.activeCatalogItemId) return;
    this.activeCatalogItemId = id;
    this.refresh();
  }

  rename(name: string): void {
    const trimmed = name.trim();
    if (trimmed === '' || trimmed === this.store.getDoc().name) return;
    const r = this.bus.dispatch({ type: 'project.rename', payload: { name: trimmed } });
    if (!r.ok) this.say('error', r.error.message);
  }

  undo(): void {
    this.bus.undo();
  }
  /** Jumps back or forward through history: `index` is a position in the undo list, or `-1 - i` for the i-th redo step. */
  goToHistory(position: number): void {
    const { undo } = this.bus.history();
    if (position >= 0) this.bus.undoSteps(undo.length - 1 - position);
    else this.bus.redoSteps(-position);
  }
  redo(): void {
    this.bus.redo();
  }

  // ───────────────────────────── files ─────────────────────────────

  /** `true` if it is fine to replace the open project (nothing unsaved, or the user agreed to discard it). */
  private async okToReplace(): Promise<boolean> {
    if (!this.bus.isDirty()) return true;
    return this.platform.confirm(
      `"${this.store.getDoc().name}" has unsaved changes. Discard them?`,
      { title: 'Unsaved changes', okLabel: 'Discard', cancelLabel: 'Cancel' },
    );
  }

  private guarded<A extends unknown[]>(fn: (...a: A) => Promise<void>): (...a: A) => Promise<void> {
    return async (...a) => {
      if (this.busy) return; // ignore a second click while a dialog or save is in progress
      this.busy = true;
      try {
        await fn(...a);
      } catch (e) {
        this.fail(e);
      } finally {
        this.busy = false;
      }
    };
  }

  newProject = this.guarded(async (options?: NewProjectOptions) => {
    if (!(await this.okToReplace())) return;
    this.replace(options ? createProject(options, appIds, nowIso()) : newProject(), null);
    this.say('info', 'New project');
  });

  openFile = this.guarded(async () => {
    if (!(await this.okToReplace())) return;
    const opened = await this.platform.openProject();
    if (opened) await this.adopt(opened.ref, opened.bytes);
  });

  openRecent = this.guarded(async (ref: FileRef) => {
    if (!(await this.okToReplace())) return;
    const opened = await this.platform.openRecent(ref);
    await this.adopt(opened.ref, opened.bytes);
  });

  save = this.guarded(async () => this.write(false));
  saveAs = this.guarded(async () => this.write(true));

  private replace(doc: ProjectDocument, file: FileRef | null): void {
    // whatever was open is either saved or being discarded on purpose: its recovery copy is no longer needed
    void this.forgetRecovery(this.store.getDoc().id);
    this.recovered = false;
    this.file = file;
    this.bus.load(doc); // clears undo history and counts as saved
    this.selection.clear();
    this.refresh();
  }

  private async adopt(ref: FileRef, bytes: Uint8Array): Promise<void> {
    const r = decodeProject(bytes);
    if (!r.ok) return this.say('error', r.message);
    this.replace(r.value.doc, ref);
    const extra =
      r.value.warnings.length > 0
        ? ` (${r.value.warnings.length} warning${r.value.warnings.length === 1 ? '' : 's'}: ${r.value.warnings[0]!.message})`
        : '';
    this.say('info', `Opened ${ref.name}${extra}`);
    void this.remember(ref); // a convenience: it must not keep the app busy (and ignore the next click)
  }

  private async write(asNew: boolean): Promise<void> {
    const doc = this.store.getDoc();
    const enc = encodeProject(doc);
    if (!enc.ok) return this.say('error', enc.message);
    const inPlace = !asNew && this.file !== null;
    const ref = inPlace
      ? await this.platform.saveProject(enc.bytes, this.file!)
      : await this.platform.saveProjectAs(enc.bytes, projectFileName(doc.name));
    if (!ref) return; // the user cancelled the dialog
    this.file = ref;
    this.recovered = false;
    this.bus.markSaved();
    void this.forgetRecovery(doc.id);
    this.refresh();
    this.say('info', `${this.platform.canSaveInPlace ? 'Saved' : 'Downloaded'} ${ref.name}`);
    void this.remember(ref);
  }

  private async remember(ref: FileRef): Promise<void> {
    try {
      await this.platform.addRecent({
        ref,
        openedAt: nowIso(),
        projectName: this.store.getDoc().name,
      });
      this.recents = await this.platform.getRecents();
      this.refresh();
    } catch {
      /* the recent list is a convenience */
    }
  }
}
