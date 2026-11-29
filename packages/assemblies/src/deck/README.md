# deck

A wood deck: ledger or freestanding. Frame: z = 0 is the ground where the assembly stands; `height` is the top of the decking.
Everything is worked out in a "joist frame" (u along the joists, v across them), then turned into the assembly's frame.

| Role key                                                             | What                                                                                                                                                                                |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ledger/<i>`, `flashing/<i>`                                         | ledger board(s) against the house (fastener rule on the board), ledger flashing                                                                                                     |
| `joists/<n>`, `joists/end`, `joists/<n>.<seg>`, `joists/<n>/<piece>` | joists; `n = floor(offset / spacing)` from the first joist, `end` is the last one when it is off the grid, `.<seg>` a stretch split by the outline, `/<piece>` a splice over a beam |
| `rim/far/<i>`, `rim/near/<i>`                                        | rim joists (the near one only when freestanding)                                                                                                                                    |
| `hangers/<n>`                                                        | joist hangers at the ledger                                                                                                                                                         |
| `blocking/<span>/<bay>`                                              | midspan blocking between joists                                                                                                                                                     |
| `beams/<b>/ply/<k>/<piece>`                                          | beam plies, spliced over posts and staggered between plies                                                                                                                          |
| `posts/<b>/<p>`, `postBases/<b>/<p>`                                 | posts cut to the terrain (beam bottom minus ground plus embed), post bases                                                                                                          |
| `footings/<b>/<p>/<role>`                                            | pier footing parts (see `footing/README.md`)                                                                                                                                        |
| `decking/<row>/<seg>[/<piece>]`                                      | decking boards: rows count from the far edge; splices fall over joists and are staggered by row                                                                                     |
| `border/<edge>`                                                      | picture-frame border boards (butt joints, no mitres yet)                                                                                                                            |
| `fascia/<edge>/<i>`                                                  | fascia on every edge but the ledger's                                                                                                                                               |

Checks: `JOIST_SPAN_EXCEEDED` (IRC R507.6 table, **unverified**: see the JSON), `JOIST_SPAN_UNCHECKED`, `JOIST_CANTILEVER` (more
than a quarter of the back span), `FOOTING_ABOVE_FROST`, `BEAM_SPAN_UNCHECKED` (beam sizes are not checked yet), `POST_TOO_SHORT`,
`POST_HEIGHT`, `DECK_TOO_SHALLOW`, `JOIST_TOO_LONG`, `PICTURE_FRAME_NEEDS_RECTANGLE`.

Assumptions and limits: with `beams.count: 'auto'` a beam is added until every joist span is within the table; the far rim and
the picture frame assume a rectangular outline (joists, beams, posts and decking follow any outline); the last decking row is
ripped to fit (or dropped under 25 mm); decking ends are square even on a diagonal pattern; edit handles arrive with the creation
tool (P5-10).
