import type { Draft, Patch } from 'immer';
import type { z } from 'zod';
import type { Id } from '../ids';
import type { ProjectDocument } from '../schema';

/** A serializable request to change the document. UI code builds these; the bus applies them. */
export interface Command<P = unknown> {
  readonly type: string;
  readonly payload: P;
  /** Shown in the Undo menu. Defaults to the definition's label. */
  readonly label?: string;
  /** Consecutive commands with the same key merge into one undo step (e.g. a drag). */
  readonly coalesceKey?: string;
}

export interface CommandResult {
  readonly patches: readonly Patch[];
  readonly inversePatches: readonly Patch[];
  readonly affectedIds: readonly Id[];
}

export type CommandErrorCode =
  | 'UNKNOWN_COMMAND'
  | 'INVALID_PAYLOAD'
  | 'NOT_FOUND'
  | 'ALREADY_EXISTS'
  | 'INVALID_REFERENCE'
  | 'INVALID_STATE'
  | 'INVALID_DOCUMENT'
  | 'REENTRANT'
  | 'LOCKED'
  | 'COMMAND_FAILED';

export class CommandError extends Error {
  constructor(
    readonly code: CommandErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'CommandError';
  }
}

export interface CommandDefinition<P> {
  readonly type: string;
  /** Payloads are validated with this before `apply` runs. */
  readonly payload: z.ZodType<P>;
  readonly label: (payload: P) => string;
  /**
   * Mutates an Immer draft. Throw `CommandError` to reject; the draft is discarded and the document
   * is left untouched. Must be deterministic: undo/redo replay patches, not handlers.
   */
  readonly apply: (draft: Draft<ProjectDocument>, payload: P) => void;
}

/** Any definition, whatever its payload type; what `CommandBus.registerAll` accepts. */
export interface RegistrableCommand {
  readonly type: string;
  readonly payload: z.ZodType<unknown>;
  readonly label: (payload: never) => string;
  readonly apply: (draft: Draft<ProjectDocument>, payload: never) => void;
}

export const defineCommand = <P>(def: CommandDefinition<P>): CommandDefinition<P> => def;
