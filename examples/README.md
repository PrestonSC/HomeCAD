# Examples

Example projects double as **schema fixtures**, **golden reference takeoffs**, and **templates**.

| File | Purpose | Status |
|---|---|---|
| `simple-deck.project.json` | Existing house (massing) + new 12'×16' ledger deck, stairs, railing, paver landing pad, mulch bed, one hand-placed mitered board | Validates against `schemas/project.schema.json`. All catalog refs resolve to `catalog/seed/us-core.json`. The expected BOM is added in P5-12 |

Notes
- These are the *unzipped* `project.json` contents. `packages/file-format` tests wrap them into `.hcad` for round-trip tests.
- IDs are fixed, valid ULIDs (`01JE5HC0DE…`) so tests are deterministic.
- `catalog.items` is empty because everything references the seed catalog. A file saved by the app would contain snapshots (`materials-catalog.md` §6).
- Assembly `params` follow the TS interfaces in `docs/design/parametric-assemblies.md`. The JSON Schema leaves them open, and the generators' zod schemas validate them (P5).
- Planned additions: `workbench.project.json` (P4-09) and `small-house.project.json` (P7-10), each with an `*.expected-bom.json`.
