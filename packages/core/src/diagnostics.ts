export type Severity = 'error' | 'warning' | 'info';

/** A problem or note about an entity, shown in the Problems panel (docs/architecture/overview.md §7). */
export interface Diagnostic {
  readonly severity: Severity;
  /** Stable machine-readable code, e.g. `DEPENDENCY_CYCLE`. */
  readonly code: string;
  readonly message: string;
  readonly entityId?: string;
  readonly roleKey?: string;
  /** Other entities involved (e.g. the members of a cycle). */
  readonly relatedIds?: readonly string[];
}
