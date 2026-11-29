# yardZone

A lawn, bed, mulch or gravel area. Frame: z = 0 is the ground; fill goes above it. The usual material and depth come from the kind
(sod and seed are measured by area; mulch 3", gravel 2", bed 6") unless the params say otherwise.

| Role key                                 | What                                                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `surface`                                | the fill (bulk, area × depth) or sod/seed (coverage)                                                               |
| `underlay`                               | weed barrier (coverage)                                                                                            |
| `amendment`                              | soil amendment under the surface (bulk)                                                                            |
| `edging/<edge>/<i>`, `stakes/<edge>/<k>` | edging in stock lengths and its stakes                                                                             |
| `plants/<set>/<ix>.<iy>`                 | plants on a grid or staggered rows, kept inside the zone; the keys come from the grid, so a bigger zone keeps them |

Golden: a 200 sq ft mulch bed at 3" is 1.85 cu yd.
