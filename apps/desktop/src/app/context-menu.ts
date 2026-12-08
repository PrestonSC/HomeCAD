import type { SelectionItem } from '@homecad/core';
import type { MenuRow } from './context-actions';

export interface ContextMenuState {
  /** Where the pointer was, in page pixels. */
  readonly x: number;
  readonly y: number;
  /** What the menu is about: the selection when it was opened. */
  readonly items: readonly SelectionItem[];
  /** A group row asked to be renamed in place. */
  readonly source: 'tree' | 'viewport';
  /** Rows of its own, instead of the quick actions for the selection (a sketch line has no selection). */
  readonly rows?: readonly MenuRow[];
}

type Listener = () => void;

/** The right-click menu, as a tiny store: any panel opens it, the one host in the shell shows it. */
class ContextMenuStore {
  private state: ContextMenuState | null = null;
  private readonly listeners = new Set<Listener>();
  /** A group row in the tree starts renaming when asked. */
  renameRequested: ((groupId: string) => void) | null = null;

  open(s: ContextMenuState): void {
    this.state = s;
    this.emit();
  }
  close(): void {
    if (!this.state) return;
    this.state = null;
    this.emit();
  }
  getState = (): ContextMenuState | null => this.state;
  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  private emit(): void {
    for (const l of [...this.listeners]) l();
  }
}

export const contextMenu = new ContextMenuStore();
