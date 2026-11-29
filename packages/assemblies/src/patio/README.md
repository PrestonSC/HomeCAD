# patio

Pavers or a slab on compacted base. Frame: z = 0 is the top of the paving.

| Role key                               | What                                                                                                                                     |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `pavers/<cell>`                        | whole pavers (a `unit` part each); `<cell>` names the paver by its place in the pattern grid, so it does not change when the patio grows |
| `pavers/cut/<cell>`                    | pavers clipped to the outline (`cutUnit`)                                                                                                |
| `border/<row>/<edge>/<i>`              | border course, end to end, on a rectangular patio                                                                                        |
| `base/<i>`                             | bedding sand and base, volume × `compaction` (bulk); `geotextile` (coverage)                                                             |
| `edge/<edge>/<i>`, `spikes/<edge>/<k>` | edge restraint and its spikes                                                                                                            |
| `jointSand`                            | polymeric sand from the joint volume (bulk)                                                                                              |
| `slab/…`                               | a slab surface gives the slab generator's parts                                                                                          |

Patterns: running bond, stack, herringbone 90 and 45, basketweave, random (deterministic). Herringbone and basketweave need pavers twice
as long as wide plus a joint (`PATIO_PATTERN_RATIO` otherwise). Not done: slope is stored but not modelled, flagstone, soil excavation.
