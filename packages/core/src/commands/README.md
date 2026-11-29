# Commands

Every change to the document goes through `CommandBus` (AGENTS.md rule 7). A command is plain, serializable data:

```ts
bus.dispatch({ type: 'assembly.place', payload: { id, placement }, coalesceKey: `drag:${id}` });
```

The bus validates the payload with the definition's zod schema, applies the handler to an Immer draft, records
forward and inverse **patches** (undo/redo replay patches, never handlers), and emits one `DocumentChange`.
Failures come back as `{ ok: false, error: CommandError }`; the document is never partially changed.

## Writing a command

```ts
export const assemblyPlace = defineCommand({
  type: 'assembly.place',
  payload: z.strictObject({ id: IdSchema, placement: TransformSchema }),
  label: () => 'Move assembly', // shown in the Undo menu
  apply(draft, p) {
    // mutate the draft; throw CommandError to reject
    requireAssembly(draft, p.id).placement = p.placement;
  },
});
```

Rules:

- **Deterministic.** No clocks, no randomness, no ids minted inside a handler. Callers create ids with
  `createIdGenerator` and pass them in, so replays and tests are reproducible.
- **Check references.** A command must not leave a dangling reference. Use `CommandError('INVALID_REFERENCE' | 'NOT_FOUND' | 'ALREADY_EXISTS', …)`.
  Deleting something cascades to everything that depends on it (see `assembly.delete`).
- **Small and intent-named** (`assembly.place`, not `entity.set`), so labels, history and future collaboration stay meaningful.
- Add the definition to `builtinCommands` and a test in `builtin.test.ts` covering success, each rejection, and undo.

## Bus features

| Feature                     | How                                                                                                             |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Atomic multi-command change | `bus.transaction('Label', (tx) => { tx.dispatch(a); tx.dispatch(b); })`: one undo step, all-or-nothing          |
| Drag coalescing             | same `coalesceKey` on consecutive commands merges them; `bus.breakCoalescing()` on pointer-up                   |
| Undo / redo                 | `bus.undo()`, `bus.redo()`, `canUndo()`, `undoLabel()`; history labels also live in `store.getState()`          |
| Change events               | `store.onChange(change => …)` gives `cause`, `patches`, `affectedIds`, `sections`, `revision`                   |
| Dirty tracking              | `store.isDirty()`, `store.markSaved()`                                                                          |
| Safety net                  | `new CommandBus(store, { validate: 'full' })` re-validates the document after every command (tests, dev builds) |
| Open / recover              | `bus.load(doc)` replaces the document, clears history, counts as saved                                          |

## v1 commands

| Type                    | Payload                             | Notes                                                                          |
| ----------------------- | ----------------------------------- | ------------------------------------------------------------------------------ |
| `project.rename`        | `{ name }`                          |                                                                                |
| `settings.update`       | `{ patch }`                         | `defaults` and `wasteFactors` merge; `currentPhaseId` must exist               |
| `structure.create`      | `{ structure }`                     | referenced levels must exist                                                   |
| `level.create`          | `{ level }`                         | appends to the structure's `levelIds`, kept sorted by elevation                |
| `assembly.create`       | `{ assembly }`                      | checks phase, layer, option, host and relation targets                         |
| `assembly.updateParams` | `{ id, patch, unset? }`             | shallow merge into `params`; generators validate param contents                |
| `assembly.place`        | `{ id, placement }`                 |                                                                                |
| `assembly.update`       | `{ id, patch }`                     | name, notes, hidden, locked, layer, lod, tags                                  |
| `assembly.setOverride`  | `{ id, roleKey, override \| null }` | `null` resets (also clears an orphaned override)                               |
| `assembly.delete`       | `{ id }`                            | cascades to hosted assemblies, owned/hosted parts, relations, group membership |
| `part.create`           | `{ part }`                          | checks phase, host, owner assembly, group                                      |
| `part.place`            | `{ id, transform }`                 |                                                                                |
| `part.update`           | `{ id, patch }`                     | catalog item, variant, dims, ops, finish, fastening, metadata                  |
| `part.delete`           | `{ ids }`                           | all-or-nothing; cleans group membership                                        |

## Planned (added with the feature that needs them)

Groups and components (P3-10), phases and demolition (P12-01/02), design options (P12-04), layers, saved views,
annotations and sheets (P9), material scopes (P4-08), catalog snapshots and price overrides (P1-08/P3-06),
site: boundary, terrain, setbacks (P6).
