# gradingPad

A level pad cut or filled into the ground. `elevation` is the finished height in the world; the ground comes from the site's terrain.

| Role key | What                                                                                |
| -------- | ----------------------------------------------------------------------------------- |
| `fill`   | soil to bring in (bulk, fill dirt), only when the ground is below the pad somewhere |

The soil to cut is not bought: it is reported as an info diagnostic `GRADING_CUT` with the volume to haul away. Cut and fill come from
`cutFill` in `@homecad/site` (the ground sampled at the middle of 250 mm cells, edge cells counting only the part inside the pad).
Golden: a 10 × 10 ft pad cut 1 ft into flat ground is 3.70 cu yd. Not done: daylight slopes round the pad, excavations from slabs and
patios shown as terrain cuts.
