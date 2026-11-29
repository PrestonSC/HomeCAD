# ADR-0004: Parametric assemblies with stable role keys and override layers

- Status: Accepted
- Date: 2026-11-29

## Context
Users need two things at once. They want high-level parametric objects ("a wall") that regenerate on edit, and they want
part-level control ("move this one stud, delete that blocking, swap this joist for an LVL"). Storing every
generated part makes files huge and makes regeneration destructive. Storing only params loses per-part edits.

## Decision
1. An `Assembly` stores `type`, `params`, `placement`, `relations`, and `overrides`. It does **not** store the parts it generates.
2. A generator is a pure function `generate(params, ctx) → { parts: GeneratedPart[], diagnostics }`.
   Each `GeneratedPart` has a **role key**: a deterministic, semantic path such as
   `studs/field/7`, `opening:01J9.../king/left`, `plates/top/1`, `decking/row/12/seg/0`.
3. The part ID is `${assemblyId}#${roleKey}`, so it stays stable across regenerations while the role exists.
4. `assembly.overrides: Record<RoleKey, PartOverride>` is applied after generation:
   `suppress`, `catalogItemId` (replace material), `transformDelta`, `dims` (cut length or outline), `ops` (extra cuts), `finish`, `phase`.
5. Overrides whose role key no longer exists after regeneration become **orphaned**. They are kept in the document,
   flagged in the Problems panel, and the user can re-target them or delete them.
6. **Explode** converts every generated part into an explicit `Part` (with its overrides baked in) and deletes the assembly.
7. **Add-ons:** a user can add explicit parts that are *owned by* an assembly (`part.ownerAssemblyId`). They move with
   the assembly placement but are not regenerated.

## Role key guidelines for generator authors
- Anchor keys to semantic features (opening IDs, corner IDs, layout grid indices measured from the assembly origin), never to array position in output.
- Field members on a regular layout use the grid index (`studs/field/<n>`, where n = floor(offset / spacing)). Lengthening a wall
  adds keys at the end and keeps existing ones.
- Document every role key pattern in the generator's README and test it in golden tests.

## Consequences
- Regeneration is non-destructive and diffable.
- Some edits (shortening a wall) legitimately orphan overrides. That is surfaced, not silently dropped.
- Generators must be deterministic, with no `Math.random` and no `Date`. Tests enforce this.
