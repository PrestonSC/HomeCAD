import { ALL_NEW_WORK, type BuildOptions, type BuiltList } from '@homecad/bom';
import type { DocumentStore, MaterialScope, SelectionStore } from '@homecad/core';
import type { BomRequest } from '../workers/bom-api';

export type BomRunner = (request: BomRequest, signal: AbortSignal) => Promise<BuiltList>;

export type BomStatus = 'working' | 'ready' | 'error';

export interface BomState {
  readonly status: BomStatus;
  /** The last list that was built; kept while the next one is being built, so the panel never flashes empty. */
  readonly built: BuiltList | null;
  readonly scope: MaterialScope;
  /** How long the last build took, ms (for the panel's footer and the performance test). */
  readonly ms: number;
  readonly error?: string;
}

/** What the list is about: the whole project, what is selected, or a scope saved in the file. */
export type ScopeChoice =
  | { readonly kind: 'all' }
  | { readonly kind: 'selection' }
  | { readonly kind: 'saved'; readonly id: string };

type Draft = Pick<MaterialScope, 'groupBy' | 'phaseFilter'>;

const DEBOUNCE_MS = 120;

/**
 * Keeps the material list up to date. Watches the document (and the selection, when the scope is the selection), waits for
 * edits to settle, and builds the list in a worker, cancelling a build that a newer edit has made stale. Plain TypeScript
 * with no React: the panels subscribe with `useSyncExternalStore`.
 */
export class BomController {
  private choice: ScopeChoice = { kind: 'all' };
  private draft: Draft = { groupBy: ALL_NEW_WORK.groupBy, phaseFilter: ALL_NEW_WORK.phaseFilter };
  private wasteOverrides: Record<string, number> = {};
  private pinnedVariants: Record<string, string> = {};
  private timer: ReturnType<typeof setTimeout> | undefined;
  private abort: AbortController | undefined;
  private seq = 0;
  private started = false;
  private readonly listeners = new Set<() => void>();
  private readonly detach: Array<() => void> = [];
  private state: BomState;

  constructor(
    private readonly store: DocumentStore,
    private readonly selection: SelectionStore,
    private readonly runner: BomRunner,
    private readonly now: () => string,
  ) {
    this.state = { status: 'working', built: null, scope: this.scope(), ms: 0 };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = (): BomState => this.state;

  /** Starts watching. Called when a panel needs the list; stopped by `stop`. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.detach.push(
      this.store.subscribe(() => this.schedule()),
      this.selection.subscribe(() => {
        if (this.choice.kind === 'selection') this.schedule();
      }),
    );
    this.schedule(0);
  }

  stop(): void {
    this.started = false;
    for (const d of this.detach.splice(0)) d();
    clearTimeout(this.timer);
    this.abort?.abort();
  }

  // ───────────────────────────── what the list is about ─────────────────────────────

  getChoice(): ScopeChoice {
    return this.choice;
  }

  choose(choice: ScopeChoice): void {
    this.choice = choice;
    const saved = this.savedScope();
    if (saved) this.draft = { groupBy: saved.groupBy, phaseFilter: saved.phaseFilter };
    this.schedule(0);
  }

  /** The scope in force, built from the choice, the selection and the edits to how the list is grouped. */
  scope(): MaterialScope {
    const saved = this.savedScope();
    if (saved) return saved;
    const base: MaterialScope =
      this.choice.kind === 'selection'
        ? { ...ALL_NEW_WORK, id: 'selection', name: 'Selection', include: this.selectionInclude() }
        : ALL_NEW_WORK;
    return { ...base, ...this.draft };
  }

  private savedScope(): MaterialScope | undefined {
    return this.choice.kind === 'saved'
      ? this.store.getDoc().materialScopes[this.choice.id]
      : undefined;
  }

  /**
   * What is selected, as a scope: whole assemblies when any are selected (or any of their generated parts), else the selected
   * parts. A mix of both counts the assemblies only: a scope has one kind of filter.
   */
  private selectionInclude(): MaterialScope['include'] {
    const items = this.selection.selection.items;
    const assemblies = new Set<string>();
    const parts: string[] = [];
    for (const i of items) {
      if (i.kind === 'assembly') assemblies.add(i.id);
      else if (i.kind === 'generatedPart') assemblies.add(i.assemblyId);
      else if (i.kind === 'part') parts.push(i.id);
    }
    if (assemblies.size > 0) return { kind: 'assemblies', ids: [...assemblies].sort() };
    return { kind: 'selection', partIds: parts.sort() };
  }

  /** The edits to grouping and phase filter that belong to the scope. For a saved scope the caller writes them to the file. */
  setDraft(patch: Partial<Draft>): void {
    this.draft = { ...this.draft, ...patch };
    this.schedule(0);
  }
  getDraft(): Draft {
    return this.draft;
  }

  // ───────────────────────────── choices that belong to the list ─────────────────────────────

  getWasteOverrides = (): Readonly<Record<string, number>> => this.wasteOverrides;
  getPinned = (): Readonly<Record<string, string>> => this.pinnedVariants;

  /** A waste fraction for one line (by its line key); `undefined` goes back to the project's default. */
  setWaste(lineKey: string, fraction: number | undefined): void {
    const next = { ...this.wasteOverrides };
    if (fraction === undefined) delete next[lineKey];
    else next[lineKey] = fraction;
    this.wasteOverrides = next;
    this.schedule(0);
  }

  /** Buys this variant of an item instead of letting the optimizer choose; `undefined` unpins. */
  pin(itemId: string, variantId: string | undefined): void {
    const next = { ...this.pinnedVariants };
    if (variantId === undefined) delete next[itemId];
    else next[itemId] = variantId;
    this.pinnedVariants = next;
    this.schedule(0);
  }

  // ───────────────────────────── building ─────────────────────────────

  private schedule(delay = DEBOUNCE_MS): void {
    if (!this.started) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), delay);
  }

  /** Builds now, without waiting (tests and exports). Resolves when the list is current. */
  async refresh(): Promise<BomState> {
    clearTimeout(this.timer);
    await this.run();
    return this.state;
  }

  private async run(): Promise<void> {
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    const id = ++this.seq;
    const scope = this.scope();
    this.set({ ...this.state, status: 'working', scope });
    const t0 = performance.now();
    try {
      const built = await this.runner(
        {
          doc: this.store.getDoc(),
          scope,
          options: {
            now: this.now(),
            wasteOverrides: this.wasteOverrides,
            pinnedVariants: this.pinnedVariants,
          } satisfies BuildOptions,
        },
        abort.signal,
      );
      if (id === this.seq)
        this.set({ status: 'ready', built, scope, ms: Math.round(performance.now() - t0) });
    } catch (e) {
      if (id !== this.seq || abort.signal.aborted) return; // replaced by a newer build
      this.set({
        ...this.state,
        status: 'error',
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  private set(state: BomState): void {
    this.state = state;
    for (const l of [...this.listeners]) l();
  }
}
