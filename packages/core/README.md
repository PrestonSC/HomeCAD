# @homecad/core

The document model and the one way to change it. Pure TypeScript: no React, DOM, three.js or Tauri imports; no clocks or randomness
(ids and timestamps are injected).

| Area             | Where                       | What                                                                                                                  |
| ---------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Math             | `src/math`                  | `Vec2/3`, quaternions, column-major `Mat4`, rigid `Transform` (mm, radians, Z-up, right-handed; ADR-0003)             |
| Ids              | `src/ids.ts`                | monotonic ULIDs from an injected clock and RNG                                                                        |
| Schema           | `src/schema`                | zod schemas for the whole `ProjectDocument` and `CatalogItem`; `createEmptyProject` in `src/project`                  |
| Store + commands | `src/store`, `src/commands` | `DocumentStore`, `CommandBus` (validation, transactions, coalescing, undo/redo, events); see `src/commands/README.md` |
| Change tracking  | `src/graph`                 | `DependencyGraph` and `ChangeTracker`: patches → what to regenerate, in dependency order; cycle diagnostics           |
| Visibility       | `src/visibility`            | phase filters (the design doc's table), options, layers, flags, host inheritance                                      |
| Selection        | `src/selection`             | `Selection` model and `SelectionStore` (UI state, never an edit)                                                      |

## Wiring (what the desktop app will do)

```ts
const store = new DocumentStore(doc);
const bus = new CommandBus(store).registerAll(builtinCommands);
const tracker = new ChangeTracker(doc, { declaredDependencies });
const selection = new SelectionStore();
selection.attach(store);
store.onChange((change) => scheduler.markDirty(tracker.apply(change, store.getDoc())));
```
