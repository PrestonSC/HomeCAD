# Remodel phasing and design options

## 1. Phases
- Every project starts with two phases: **Existing** (`kind: existing`, order 0) and **New Construction** (`kind: new`, order 1).
  Users can add more new phases (for example "Phase 2: Deck," "Phase 3: Basement").
- Each entity (assembly or explicit part) has a `phaseCreatedId` and an optional `phaseDemolishedId`. Overrides can set a per-part phase
  (for example demolishing one stud to cut in a new opening).
- `settings.currentPhaseId` is the phase new entities get. A **phase selector** in the toolbar sets both the current phase and the view phase.
- **Demolish tool:** click an entity to set `phaseDemolishedId = currentPhase`. Undo-able. Existing entities are locked for geometry
  edits by default when the current phase is not Existing. The user must explicitly "edit existing."

### Phase filters (per view)
| Filter | Existing (not demo'd) | Demolished in this phase | New in this phase | New in earlier phases |
|---|---|---|---|---|
| Complete | normal | hidden | normal | normal |
| Existing + Demo | gray | red dashed | hidden | gray |
| New only | hidden | hidden | normal | gray |
| Show all phases | gray | red dashed | normal (highlight) | normal |

**Edge cases the table does not spell out** (implemented in `packages/core/src/visibility/phase.ts`):
- Created in a *later* phase than the one viewed: never drawn.
- Demolished in an *earlier* phase: hidden, except under "Show all phases", where it is drawn red-dashed.
- Created and demolished in the same phase (or demolished before it was created): never drawn, since it never stood.
- An unknown viewed phase counts as the end of the project; a missing creation phase hides the entity.
- Generated parts take the assembly's phases unless the generator or a per-part override says otherwise (a stud demolished by a new window).
- Options: a set with no selection falls back to its primary option; an entity pointing at a missing option is hidden.
- Hiding a host (assembly, level, structure) hides everything on it.

### Modifying existing assemblies
Remodels often change existing walls, for example adding a window to an existing wall. The approach:
1. The existing wall stays in Existing. The user adds an opening in the New phase. The opening relation carries `phaseCreatedId = New`.
2. The wall generator, given phase context, produces: existing studs that conflict with the new opening marked
   `phaseDemolishedId = New` (role keys preserved), and new opening framing (king/jack/header/cripples) with `phaseCreatedId = New`.
3. The BOM for the New phase includes only the new framing and the patched finishes (drywall patch area around the opening, as a coverage line).

Generators receive `ctx.phaseOf(entity)` and must assign phases to the parts they generate accordingly. Golden tests cover the "add a window to an existing wall" case.

## 2. Design options
- An **OptionSet** ("Deck design") has 2+ **Options** ("Composite 16×12," "Cedar 20×14"). Exactly one is primary.
- Entities with `optionId = X` exist only when X is selected. Entities with `optionId = null` are always present.
- The UI has an option switcher dropdown per set in the toolbar. "Edit in option X" mode puts new entities in X.
- **Compare view:** split screen with each option rendered from the same camera, plus a material list diff and Δ cost.
- **Accept option:** sets the chosen option's entities to `optionId = null`, deletes the other options' entities, and removes the set (undo-able).

## 3. Interaction with material lists
The default scope for shopping is "New phase N, primary options". A published list records its phase and option selection in its
`scope_description` (see the cloud doc) so the mobile user knows what they are buying for.
