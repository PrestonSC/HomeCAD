# Engineering conventions

## Code
- TypeScript strict everywhere (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`).
- ESM only. Package names are `@homecad/<name>`. Each package has `src/index.ts` as its public API. Do not deep-import across packages.
- **Pure domain packages:** no side effects at import time, no globals, no `Date.now()`/`Math.random()` inside generators
  (inject a clock or seed if one is truly needed).
- Types come from zod schemas (`export const WallParams = z.object(...); export type WallParams = z.infer<typeof WallParams>`).
- Units: name variables with their unit when it isn't mm (`angleDeg`, `areaSqFt`). Plain `length`, `width`, `x` are mm.
- Immutability: the document is frozen (Immer). Generators return new objects. Never mutate their inputs.
- Errors: domain functions return `Result<T, DomainError>` or diagnostics for user-caused problems. Throw only for programmer errors.
- Naming: files `kebab-case.ts`, React components `PascalCase.tsx`, tests `*.test.ts` next to the source, golden fixtures in `__golden__/`.
- No default exports, except for React lazy routes.

## React (desktop/mobile)
- Function components and hooks. Zustand selectors with shallow equality. Keep the R3F scene imperative for batches.
- UI state (panels, selection, hover) lives in a separate store from the document store.
- Styling with Tailwind 4 plus design tokens from `packages/ui/tokens.css`. Support light and dark themes.
- Accessibility: Radix primitives. Every icon button needs an `aria-label`.

## Git
- Conventional Commits with the task ID: `feat(assemblies): deck generator joists and beams (P5-05)`.
- One logical change per commit. Squash-merge PRs.
- The PR description must list the task IDs completed, testing done, screenshots for UI work, and any doc/ADR updates.

## Dependencies
- Before adding a dependency, check its size (bundlephobia), license (MIT/BSD/Apache/ISC/MPL ok, no GPL in the app bundle), and maintenance.
- Pin exact versions (`save-exact=true` in `.npmrc`). Renovate or Dependabot weekly (P0-08).

## Performance hygiene
- No per-part React components. No per-frame allocations in render loops. Typed arrays for geometry.
- Workers own heavy computation. Transfer `ArrayBuffer`s (transferables) instead of copying them.
- Every generator gets a micro-benchmark (`vitest bench`) for its canonical case.

## Logging and telemetry
- `packages/core/log.ts`: leveled logger. Desktop writes rotating logs to `<appData>/logs/`.
- No telemetry in v1. If it is added later, it must be opt-in.
