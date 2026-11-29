# slab

A concrete slab on grade. Frame: z = 0 is the top of the slab; the slab and its base go down.

| Role key                                    | What                                                               | Kind     |
| ------------------------------------------- | ------------------------------------------------------------------ | -------- |
| `concrete`                                  | the pour (area × thickness, plus any thickened edge)               | bulk     |
| `base/<i>`                                  | compacted layers under the slab, top first                         | bulk     |
| `vapor`                                     | vapor barrier over the area                                        | coverage |
| `mesh/sheet/<r>/<c>`                        | welded mesh sheets inside the edge cover (no laps modelled)        | sheet    |
| `rebar/<x\|y>/<row>[.<seg>]/<piece>`        | bars each way, spliced at the longest stock with a 40-diameter lap | linear   |
| `chairs/<ix>/<iy>`                          | rebar chairs on a grid                                             | unit     |
| `forms/<edge>/<piece>`, `stakes/<edge>/<k>` | edge forms (on edge, outside) and stakes                           | linear   |

Assumptions: reinforcement, chairs, forms and stakes are left out at `massing` LOD and in `preview` mode. Concrete, base and
vapor barrier are measured, not drawn (bulk and coverage have no shape yet).
