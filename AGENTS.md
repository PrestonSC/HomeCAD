# AGENTS.md: Implementation handoff

You are picking up HomeCAD at the start of implementation. This file tells you what to read, how to work,
and what "done" means. Read it in full before writing code.

## 1. Read in this order

1. `docs/product/requirements.md`: what we are building and why (requirement IDs `FR-*`, `NFR-*`).
2. `docs/architecture/overview.md` and `docs/architecture/tech-stack.md`: system shape, monorepo layout, libraries.
3. `docs/adr/*`: decisions that are already made. Do not relitigate them. If one turns out to be wrong, write a new ADR that supersedes it.
4. `docs/design/domain-model.md`: the core types. Everything else depends on these.
5. `docs/design/file-format.md` with `schemas/project.schema.json`: the on-disk contract.
6. The other `docs/design/*` docs, as each phase needs them.
7. `docs/plan/implementation-plan.md`: phases and tasks. `docs/plan/STATUS.md` shows what is done.

## 2. How to work

- **Pick the next task** from `docs/plan/STATUS.md`: the lowest-numbered task whose dependencies are done.
  Tasks have IDs like `P1-04`. Work one task, or a tight group of related tasks, at a time.
- **Follow the acceptance criteria** listed for each task in the implementation plan. They are the definition of done.
- **Update `docs/plan/STATUS.md`** in the same commit that completes a task: mark it `[x]` and add a one-line note if needed.
- **Keep the docs true.** If the implementation has to diverge from a design doc, update the doc in the same PR
  and say why. Use a new ADR for architectural changes.
- **Commit style:** Conventional Commits with the task ID, for example `feat(core): add command bus with undo (P1-05)`.
- **Branching:** one branch and one PR per phase, or per coherent slice of one. Keep PRs reviewable (under about 1,500 changed lines when practical).

## 3. Non-negotiable rules

1. **Internal units are millimetres (float64). The world is Z-up and right-handed.** Imperial is only for display and input. See ADR-0003.
2. **The domain packages (`packages/core`, `units`, `catalog`, `assemblies`, `bom`, `site`, `drawings`, `file-format`) are pure TypeScript.**
   They have no React, DOM, three.js, or Tauri imports. They must run in Node (for tests) and in Web Workers.
3. **Generators are deterministic.** The same assembly params and catalog must give identical parts with identical stable IDs. See ADR-0004.
4. **Every schema change bumps `schemaVersion` and adds a migration** in `packages/file-format/src/migrations/`, plus a fixture test.
5. **Design data stays local.** Only material lists go to Supabase (ADR-0002). Never upload `.hcad` content.
6. **No secrets in the repo.** Use `.env` (gitignored) from `.env.example`. The Supabase anon key is public by design. The service-role key must never ship in a client.
7. **Every mutation of the document goes through the command bus** (undoable, serializable). No direct store writes from UI code.
8. **Tests come with code.** Domain packages target ≥ 85% line coverage. Generators need golden tests (see `docs/engineering/testing-strategy.md`).

## 4. Tooling expectations

- Node 22 LTS (`.nvmrc`), pnpm 10, Turborepo. Rust stable for Tauri.
- Commands to set up in Phase 0, all run from the repo root:
  - `pnpm install`
  - `pnpm dev:desktop` runs the Tauri dev app. `pnpm dev:web` runs the desktop UI in a browser, using the in-memory/IndexedDB platform adapter.
  - `pnpm dev:mobile` runs the PWA.
  - `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm build`
  - `pnpm e2e` runs Playwright against the web build of the desktop UI.
- CI (GitHub Actions) runs lint, typecheck, test, and build on every PR. A separate workflow builds Tauri bundles for macOS, Windows, and Linux on tags.

## 5. Where things go

See the monorepo layout in `docs/architecture/overview.md` §3. Quick reference:

| Concern | Package |
|---|---|
| Length parsing/formatting, fractions | `packages/units` |
| Entity types, zod schemas, math primitives, ids, document store, command bus, undo | `packages/core` |
| Catalog types, loading, seed data import | `packages/catalog` |
| Meshes, CSG, profiles, 2D polygon ops | `packages/geometry` |
| Parametric generators (wall, deck, roof...) | `packages/assemblies` |
| Terrain, boundaries, grading | `packages/site` |
| Material lists, cut optimization, costing | `packages/bom` |
| Plans/elevations/sections, SVG/PDF | `packages/drawings` |
| `.hcad` read/write, migrations | `packages/file-format` |
| Supabase client, publish/merge lists | `packages/sync` |
| Shared React components and design tokens | `packages/ui` |
| Desktop app (Tauri + React) | `apps/desktop` |
| Mobile PWA | `apps/mobile` |

## 6. When you are unsure

- Prefer the simplest design that satisfies the acceptance criteria and keeps later phases possible.
- If a decision belongs to the product owner (scope, UX trade-offs with no obvious default), record it under
  "Open questions" in `docs/plan/STATUS.md`, choose a reversible default, and keep going.
