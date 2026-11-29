import { err, ok, type Result } from '@homecad/units';
import { fileError, type FileFormatError } from '../errors';

/**
 * A pure step from `project.json` schema version `from` to `to` (`to === from + 1`). Add one per persisted-shape
 * change (AGENTS.md rule 4), with a fixture under `test/fixtures/vN/` and a test in `migrations.test.ts`.
 * Migrations receive and return raw JSON (not validated yet), and must not mutate their input.
 */
export interface Migration {
  readonly from: number;
  readonly to: number;
  readonly description: string;
  readonly migrate: (doc: Record<string, unknown>) => Record<string, unknown>;
}

/** v1 is the first schema, so there is nothing to migrate yet. */
export const MIGRATIONS: readonly Migration[] = [];

/** Applies the chain `from → … → to`. A gap in the chain or a throwing step is a `MIGRATION_FAILED`. */
export function migrateProject(
  raw: Record<string, unknown>,
  from: number,
  to: number,
  migrations: readonly Migration[] = MIGRATIONS,
): Result<Record<string, unknown>, FileFormatError> {
  let doc = raw;
  for (let v = from; v < to; v++) {
    const step = migrations.find((m) => m.from === v);
    if (!step || step.to !== v + 1) {
      return err(
        fileError('MIGRATION_FAILED', `No migration available from schema v${v} to v${v + 1}`),
      );
    }
    try {
      doc = { ...step.migrate(doc), schemaVersion: step.to };
    } catch (e) {
      return err(
        fileError(
          'MIGRATION_FAILED',
          `Migration v${step.from} → v${step.to} (${step.description}) failed: ${e instanceof Error ? e.message : String(e)}`,
        ),
      );
    }
  }
  return ok(doc);
}
