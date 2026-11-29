# Testing strategy

| Layer | Tool | What | Gate |
|---|---|---|---|
| Unit | Vitest | units parsing/formatting, polygon ops, catalog resolution, command handlers, migrations | CI, ≥ 85% lines in domain packages |
| Property | fast-check | `format(parse(x)) ≈ x`, cut optimizer invariants, nesting non-overlap, generator invariants (no NaN, no zero dims, determinism) | CI |
| Golden | Vitest snapshots (`__golden__/*.json`) | generator output for canonical params: role keys, catalog ids, dims (rounded to 0.01 mm), transforms (rounded); BOM summaries | CI; changes require reviewer acknowledgement in the PR |
| Reference takeoffs | Vitest | `examples/*.project.json` → BOM compared to hand-computed expected lists in `examples/*.expected-bom.json` (±2% by cost, exact for counts where specified) | CI |
| Schema | Vitest + ajv | every example and fixture validates against `schemas/*.json` **and** the zod schemas; zod → JSON Schema drift check | CI |
| File format | Vitest | round-trip save/load is identical; each migration fixture `vN → latest` | CI |
| DB | SQL scenarios → pgTAP | RLS isolation, editor guard, publish merge, invites (`supabase/tests/`) | CI with `supabase start` (P8-02) |
| E2E desktop | Playwright (web build, browser PlatformAdapter) | smoke flows: new project → draw wall → add door → see BOM → save/load | CI (Linux, Chromium) |
| E2E mobile | Playwright (mobile viewport, local Supabase) | sign in (OTP via local Inbucket), view list, check off, offline queue replay | CI |
| Visual | Playwright screenshots | viewport renders of the example projects (tolerance-based) | nightly, non-blocking at first |
| Performance | `vitest bench` + a Playwright fps probe | wall regen < 50 ms; 40k-part scene ≥ 30 fps (measured on a reference machine, reported only) | reported |
| Tauri smoke | `tauri build` + launch on 3 OS runners | app starts, opens an example file | release workflow |

## Golden test conventions
- One golden file per canonical case: `packages/assemblies/src/wall/__golden__/wall-12ft-2x4-16oc-door.json`.
- Serialize with sorted keys. Round numbers to 2 decimals (mm) and quaternions to 6.
- `pnpm test -u` updates goldens. The PR must explain why they changed.

## Canonical reference cases (must exist by the end of their phase)
| Case | Hand-checkable facts |
|---|---|
| Wall 12' (144") × 97-1/8", 2x4 @16" O.C., no openings, no joins, single bottom / double top plate | 10 studs at 92-5/8": layout positions 0, 16, …, 128 (9) + end stud at 142.5" (1); 1 × 12' bottom plate; 2 × 12' top plates (corner studs are added only when `joins` exist) |
| Same wall + 36" door at center | king/jack pairs, 2-ply 2x8 header, cripples; studs inside the RO removed |
| Deck 12' × 16', ledger, 2x8 joists @16", 1 beam 3-ply 2x10 on 3 posts | 13 joists (192" / 16" + 1), 13 ledger hangers (joists bear on the beam with cantilever), 3 posts + 3 footings |
| Paver patio 10' × 12', 4x8 pavers running bond, 4" base, 1" sand | 120 sq ft → 540 pavers (4.5/sq ft) + waste, base 1.48 cu yd, sand 0.37 cu yd |
| CMU wall 20' × 4', 8x8x16, running bond, butt ends | 6 courses (8" each) × 15 units (16" each) = 90 unit-equivalents: alternating courses use 14 full + 2 halves; mortar by joint volume |

The expected values above are design intent. The implementing engineer refines them into exact
`examples/*.expected-bom.json` files, with the hand calculation shown in a comment field.
