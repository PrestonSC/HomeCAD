import {
  CommandBus,
  DocumentStore,
  SelectionStore,
  builtinCommands,
  type ProjectDocument,
} from '@homecad/core';
import {
  PlatformError,
  projectFileName,
  type FileRef,
  type PlatformAdapter,
  type RecentFile,
} from '../platform/types';
import { decodeProject, encodeProject, newProject, nowIso } from './project-session';

export interface Notice {
  readonly kind: 'info' | 'error';
  readonly text: string;
  /** Changes with every notice so the UI can tell two identical messages apart. */
  readonly id: number;
}

export interface AppSnapshot {
  readonly doc: ProjectDocument;
  readonly file: FileRef | null;
  readonly dirty: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undoLabel: string | undefined;
  readonly redoLabel: string | undefined;
  readonly recents: readonly RecentFile[];
  readonly notice: Notice | null;
  readonly title: string;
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
  private notice: Notice | null = null;
  private noticeSeq = 0;
  private busy = false;
  private snapshot: AppSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly detach: Array<() => void> = [];
  private lastTitle = '';

  constructor(private readonly platform: PlatformAdapter) {
    this.store = new DocumentStore(newProject());
    this.bus = new CommandBus(this.store).registerAll(builtinCommands);
    this.detach.push(
      this.selection.attach(this.store),
      this.store.subscribe(() => this.refresh()),
    );
    this.snapshot = this.compute();
    void this.syncTitle();
  }

  // ───────────────────────────── observable state ─────────────────────────────

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): AppSnapshot => this.snapshot;

  private compute(): AppSnapshot {
    const doc = this.store.getDoc();
    const dirty = this.bus.isDirty();
    return {
      doc,
      file: this.file,
      dirty,
      canUndo: this.bus.canUndo(),
      canRedo: this.bus.canRedo(),
      undoLabel: this.bus.undoLabel(),
      redoLabel: this.bus.redoLabel(),
      recents: this.recents,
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
    for (const d of this.detach) d();
    this.listeners.clear();
  }

  // ───────────────────────────── startup ─────────────────────────────

  /** Loads what is remembered between sessions (recent files). Safe to call more than once. */
  async init(): Promise<void> {
    try {
      this.recents = await this.platform.getRecents();
    } catch {
      this.recents = [];
    }
    this.refresh();
  }

  // ───────────────────────────── editing ─────────────────────────────

  rename(name: string): void {
    const trimmed = name.trim();
    if (trimmed === '' || trimmed === this.store.getDoc().name) return;
    const r = this.bus.dispatch({ type: 'project.rename', payload: { name: trimmed } });
    if (!r.ok) this.say('error', r.error.message);
  }

  undo(): void {
    this.bus.undo();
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

  newProject = this.guarded(async () => {
    if (!(await this.okToReplace())) return;
    this.replace(newProject(), null);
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
    await this.remember(ref);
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
    this.bus.markSaved();
    this.refresh();
    this.say('info', `${this.platform.canSaveInPlace ? 'Saved' : 'Downloaded'} ${ref.name}`);
    await this.remember(ref);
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
