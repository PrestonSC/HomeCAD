import { enablePatches, type Patch } from 'immer';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Id } from '../ids';
import type { ProjectDocument } from '../schema';
import { summarizePatches } from './patches';

let patchesEnabled = false;
/** Immer's patch plugin is global; enable it lazily and once (no work at import time). */
export function ensureImmerPatches(): void {
  if (patchesEnabled) return;
  enablePatches();
  patchesEnabled = true;
}

export type ChangeCause = 'command' | 'undo' | 'redo' | 'load';

/** Emitted for every change to the document. */
export interface DocumentChange {
  readonly cause: ChangeCause;
  readonly label: string;
  readonly patches: readonly Patch[];
  readonly affectedIds: readonly Id[];
  readonly sections: readonly string[];
  readonly revision: number;
}

export interface HistoryInfo {
  /** Oldest first; the last entry is what Undo would revert. */
  readonly undoLabels: readonly string[];
  /** Oldest first; the last entry is what Redo would reapply. */
  readonly redoLabels: readonly string[];
}

export interface DocumentState extends HistoryInfo {
  readonly doc: ProjectDocument;
  /** Increments on every change, including undo/redo. */
  readonly revision: number;
  readonly savedRevision: number;
}

export type ChangeListener = (change: DocumentChange) => void;

/**
 * Holds the current `ProjectDocument` (immutable, structurally shared) and notifies listeners.
 * **Only the `CommandBus` writes to it** (AGENTS.md rule 7). UI code reads via `getDoc()` /
 * `subscribe`, and mutates through `CommandBus.dispatch`.
 */
export class DocumentStore {
  readonly state: StoreApi<DocumentState>;
  private readonly listeners = new Set<ChangeListener>();

  constructor(doc: ProjectDocument) {
    ensureImmerPatches();
    this.state = createStore<DocumentState>(() => ({
      doc,
      revision: 0,
      savedRevision: 0,
      undoLabels: [],
      redoLabels: [],
    }));
  }

  getDoc(): ProjectDocument {
    return this.state.getState().doc;
  }

  getState(): DocumentState {
    return this.state.getState();
  }

  /** Subscribe to state (document + history). Returns an unsubscribe function. */
  subscribe(listener: (state: DocumentState, prev: DocumentState) => void): () => void {
    return this.state.subscribe(listener);
  }

  /** Subscribe to fine-grained change events (patches, affected ids). */
  onChange(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  isDirty(): boolean {
    const s = this.getState();
    return s.revision !== s.savedRevision;
  }

  markSaved(): void {
    this.state.setState((s) => ({ ...s, savedRevision: s.revision }));
  }

  /** @internal Called by `CommandBus` only. */
  commit(
    doc: ProjectDocument,
    change: Omit<DocumentChange, 'affectedIds' | 'sections' | 'revision'>,
    history: HistoryInfo,
    options: { resetSaved?: boolean } = {},
  ): DocumentChange {
    const prev = this.getState();
    const revision = prev.revision + 1;
    const summary = summarizePatches(change.patches);
    const full: DocumentChange = {
      ...change,
      affectedIds: summary.ids,
      sections: summary.sections,
      revision,
    };
    this.state.setState({
      doc,
      revision,
      savedRevision: options.resetSaved ? revision : prev.savedRevision,
      undoLabels: history.undoLabels,
      redoLabels: history.redoLabels,
    });
    for (const l of [...this.listeners]) l(full);
    return full;
  }
}
