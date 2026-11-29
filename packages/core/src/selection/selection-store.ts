import { createStore, type StoreApi } from 'zustand/vanilla';
import type { DocumentStore } from '../store/document-store';
import {
  applySelection,
  EMPTY_SELECTION,
  pruneSelection,
  type SelectMode,
  type Selection,
  type SelectionItem,
} from './selection';

export interface SelectionState {
  readonly selection: Selection;
  /** What the pointer is over, for highlighting. */
  readonly hovered: SelectionItem | undefined;
}

/**
 * UI state: kept apart from the document store (docs/engineering/conventions.md), so selecting never counts as an
 * edit or enters undo history. Attach it to a `DocumentStore` to drop items that get deleted or undone away.
 */
export class SelectionStore {
  readonly state: StoreApi<SelectionState> = createStore<SelectionState>(() => ({
    selection: EMPTY_SELECTION,
    hovered: undefined,
  }));

  get selection(): Selection {
    return this.state.getState().selection;
  }

  select(items: readonly SelectionItem[], mode: SelectMode = 'replace'): void {
    const next = applySelection(this.selection, items, mode);
    if (next !== this.selection) this.state.setState({ selection: next });
  }

  set(selection: Selection): void {
    if (selection !== this.selection) this.state.setState({ selection });
  }

  clear(): void {
    this.select([], 'replace');
  }

  hover(item: SelectionItem | undefined): void {
    this.state.setState({ hovered: item });
  }

  subscribe(listener: (s: SelectionState, prev: SelectionState) => void): () => void {
    return this.state.subscribe(listener);
  }

  /** Prunes the selection after every document change. Returns an unsubscribe function. */
  attach(store: DocumentStore): () => void {
    return store.onChange(() => {
      const doc = store.getDoc();
      const pruned = pruneSelection(this.selection, doc);
      if (pruned !== this.selection) this.state.setState({ selection: pruned });
      const h = this.state.getState().hovered;
      if (h && pruneSelection({ items: [h] }, doc).items.length === 0)
        this.state.setState({ hovered: undefined });
    });
  }
}
