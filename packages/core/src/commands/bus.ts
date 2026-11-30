import { applyPatches, produceWithPatches, type Patch } from 'immer';
import { err, ok, type Result } from '@homecad/units';
import { ProjectDocument } from '../schema';
import type { DocumentChange, DocumentStore } from '../store/document-store';
import { summarizePatches } from '../store/patches';
import {
  CommandError,
  type Command,
  type CommandDefinition,
  type CommandResult,
  type RegistrableCommand,
} from './types';

export interface CommandBusOptions {
  /** Oldest undo steps are dropped beyond this. Default 500. */
  readonly maxHistory?: number;
  /**
   * `'full'` re-validates the whole document after every command and rejects commands that would leave
   * it invalid (rolled back, `INVALID_DOCUMENT`). Costly on big projects: use it in tests and dev builds.
   */
  readonly validate?: 'off' | 'full';
  /**
   * Looks at every command before it runs; a message refuses it (`LOCKED`), `null` lets it through. For rules that belong to
   * the application rather than the document, such as "existing construction is not edited unless asked".
   */
  readonly guard?: (command: Command, doc: ProjectDocument) => string | null;
}

interface HistoryEntry {
  label: string;
  patches: Patch[];
  inverse: Patch[];
  coalesceKey: string | undefined;
}

export interface TransactionContext {
  /** Applies a command inside the transaction. Throws `CommandError` on failure, which aborts the transaction. */
  dispatch(command: Command): void;
}

/**
 * The single write path into the document (AGENTS.md rule 7). Validates payloads, applies commands with
 * Immer, records undo/redo patches, supports atomic transactions and drag-style coalescing.
 */
export class CommandBus {
  private readonly defs = new Map<string, CommandDefinition<unknown>>();
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  /** True when the newest undo entry may absorb the next command that carries the same key. */
  private coalescible = false;
  private busy = false;
  private historyCache:
    | {
        u: number;
        r: number;
        top: unknown;
        next: unknown;
        value: { undo: readonly string[]; redo: readonly string[] };
      }
    | undefined;
  /** The newest undo step at the moment of the last save/load (`undefined` = an empty history). */
  private savedTop: HistoryEntry | undefined = undefined;
  private readonly maxHistory: number;
  private readonly validate: 'off' | 'full';
  private readonly guard: CommandBusOptions['guard'];

  constructor(
    private readonly store: DocumentStore,
    options: CommandBusOptions = {},
  ) {
    this.maxHistory = options.maxHistory ?? 500;
    this.validate = options.validate ?? 'off';
    this.guard = options.guard;
  }

  // ───────────────────────────── registration ─────────────────────────────

  register<P>(def: CommandDefinition<P>): this {
    if (this.defs.has(def.type)) throw new Error(`Command '${def.type}' is already registered`);
    this.defs.set(def.type, def as CommandDefinition<unknown>);
    return this;
  }

  registerAll(defs: readonly RegistrableCommand[]): this {
    for (const d of defs) this.register(d as unknown as CommandDefinition<unknown>);
    return this;
  }

  has(type: string): boolean {
    return this.defs.has(type);
  }

  types(): string[] {
    return [...this.defs.keys()].sort();
  }

  // ───────────────────────────── dispatch ─────────────────────────────

  dispatch(command: Command): Result<CommandResult, CommandError> {
    if (this.busy)
      return err(
        new CommandError('REENTRANT', 'dispatch() called while another command is being applied'),
      );
    this.busy = true;
    try {
      const doc = this.store.getDoc();
      const step = this.run(doc, command);
      this.checkValid(step.next);
      const result = this.resultOf(step.patches, step.inverse);
      if (step.patches.length === 0) return ok(result); // no-op: no history, no event

      const key = command.coalesceKey;
      const top = this.undoStack[this.undoStack.length - 1];
      if (key !== undefined && this.coalescible && top?.coalesceKey === key) {
        top.patches.push(...step.patches);
        top.inverse = [...step.inverse, ...top.inverse];
      } else {
        this.undoStack.push({
          label: step.label,
          patches: [...step.patches],
          inverse: [...step.inverse],
          coalesceKey: key,
        });
        if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
      }
      this.coalescible = key !== undefined;
      this.redoStack = [];
      this.emit(step.next, 'command', step.label, step.patches);
      return ok(result);
    } catch (e) {
      return err(toCommandError(e));
    } finally {
      this.busy = false;
    }
  }

  /** Runs several commands as one atomic, single-undo-step change. Nothing is applied if any fails. */
  transaction(
    label: string,
    fn: (tx: TransactionContext) => void,
  ): Result<CommandResult, CommandError> {
    if (this.busy)
      return err(
        new CommandError(
          'REENTRANT',
          'transaction() called while another command is being applied',
        ),
      );
    this.busy = true;
    try {
      let working = this.store.getDoc();
      const patches: Patch[] = [];
      let inverse: Patch[] = [];
      fn({
        dispatch: (command) => {
          const step = this.run(working, command);
          working = step.next;
          patches.push(...step.patches);
          inverse = [...step.inverse, ...inverse];
        },
      });
      this.checkValid(working);
      const result = this.resultOf(patches, inverse);
      if (patches.length === 0) return ok(result);
      this.undoStack.push({ label, patches, inverse, coalesceKey: undefined });
      if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
      this.coalescible = false;
      this.redoStack = [];
      this.emit(working, 'command', label, patches);
      return ok(result);
    } catch (e) {
      return err(toCommandError(e));
    } finally {
      this.busy = false;
    }
  }

  // ───────────────────────────── unsaved changes ─────────────────────────────

  /**
   * Whether the document differs from what was last saved (or loaded). Unlike "has anything happened since", this is about
   * the *position in the history*: undoing back to the saved state makes it clean again, redoing away makes it dirty,
   * and a new edit after undoing past the saved state keeps it dirty for good (that state is no longer reachable).
   */
  isDirty(): boolean {
    return this.undoStack[this.undoStack.length - 1] !== this.savedTop;
  }

  /** Records the current state as the saved one. Later edits start a new undo step instead of merging into a saved one. */
  markSaved(): void {
    this.savedTop = this.undoStack[this.undoStack.length - 1];
    this.coalescible = false;
    this.store.markSaved();
  }

  // ───────────────────────────── undo / redo ─────────────────────────────

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  canRedo(): boolean {
    return this.redoStack.length > 0;
  }
  undoLabel(): string | undefined {
    return this.undoStack[this.undoStack.length - 1]?.label;
  }
  redoLabel(): string | undefined {
    return this.redoStack[this.redoStack.length - 1]?.label;
  }

  /**
   * Every step's label: `undo` oldest first (the last one is what Undo would undo), `redo` with the next redo first. The
   * arrays are only replaced when the history changes, so they are safe to compare by identity.
   */
  history(): { readonly undo: readonly string[]; readonly redo: readonly string[] } {
    const u = this.undoStack;
    const r = this.redoStack;
    const c = this.historyCache;
    if (
      c &&
      c.u === u.length &&
      c.r === r.length &&
      c.top === u[u.length - 1] &&
      c.next === r[r.length - 1]
    )
      return c.value;
    const value = {
      undo: u.map((e) => e.label),
      redo: [...r].reverse().map((e) => e.label),
    };
    this.historyCache = {
      u: u.length,
      r: r.length,
      top: u[u.length - 1],
      next: r[r.length - 1],
      value,
    };
    return value;
  }

  /** Undoes up to `steps` steps (stopping early if there are fewer). Returns how many were undone. */
  undoSteps(steps: number): number {
    let n = 0;
    while (n < steps && this.undo()) n++;
    return n;
  }

  redoSteps(steps: number): number {
    let n = 0;
    while (n < steps && this.redo()) n++;
    return n;
  }

  undo(): boolean {
    const entry = this.undoStack.pop();
    if (!entry) return false;
    const next = applyPatches(this.store.getDoc(), entry.inverse);
    this.redoStack.push(entry);
    this.coalescible = false;
    this.emit(next, 'undo', entry.label, entry.inverse);
    return true;
  }

  redo(): boolean {
    const entry = this.redoStack.pop();
    if (!entry) return false;
    const next = applyPatches(this.store.getDoc(), entry.patches);
    this.undoStack.push(entry);
    this.coalescible = false;
    this.emit(next, 'redo', entry.label, entry.patches);
    return true;
  }

  /** Ends the current coalescing run (e.g. on pointer-up) so the next drag becomes a new undo step. */
  breakCoalescing(): void {
    this.coalescible = false;
  }

  /** Replaces the document (open file, recover) and clears history. The result counts as saved. */
  load(doc: ProjectDocument): void {
    this.undoStack = [];
    this.redoStack = [];
    this.coalescible = false;
    this.savedTop = undefined; // an empty history is the saved state
    this.store.commit(
      doc,
      { cause: 'load', label: 'Load project', patches: [] },
      { undoLabels: [], redoLabels: [] },
      { resetSaved: true },
    );
  }

  // ───────────────────────────── internals ─────────────────────────────

  private run(
    doc: ProjectDocument,
    command: Command,
  ): { next: ProjectDocument; patches: Patch[]; inverse: Patch[]; label: string } {
    const def = this.defs.get(command.type);
    if (!def) throw new CommandError('UNKNOWN_COMMAND', `Unknown command '${command.type}'`);
    const blocked = this.guard?.(command, doc);
    if (blocked) throw new CommandError('LOCKED', blocked);
    const parsed = def.payload.safeParse(command.payload);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      const where = first && first.path.length > 0 ? ` at ${first.path.join('.')}` : '';
      throw new CommandError(
        'INVALID_PAYLOAD',
        `Invalid payload for '${command.type}'${where}: ${first?.message ?? 'invalid'}`,
      );
    }
    const [next, patches, inverse] = produceWithPatches(doc, (draft) => {
      def.apply(draft, parsed.data);
    });
    return { next, patches, inverse, label: command.label ?? def.label(parsed.data) };
  }

  private checkValid(doc: ProjectDocument): void {
    if (this.validate !== 'full') return;
    const r = ProjectDocument.safeParse(doc);
    if (!r.success) {
      const first = r.error.issues[0];
      throw new CommandError(
        'INVALID_DOCUMENT',
        `Command would produce an invalid document at ${first?.path.join('.')}: ${first?.message}`,
      );
    }
  }

  private resultOf(patches: readonly Patch[], inverse: readonly Patch[]): CommandResult {
    return { patches, inversePatches: inverse, affectedIds: summarizePatches(patches).ids };
  }

  private emit(
    doc: ProjectDocument,
    cause: DocumentChange['cause'],
    label: string,
    patches: readonly Patch[],
  ): void {
    this.store.commit(
      doc,
      { cause, label, patches },
      {
        undoLabels: this.undoStack.map((e) => e.label),
        redoLabels: this.redoStack.map((e) => e.label),
      },
    );
  }
}

function toCommandError(e: unknown): CommandError {
  if (e instanceof CommandError) return e;
  return new CommandError('COMMAND_FAILED', e instanceof Error ? e.message : String(e));
}
