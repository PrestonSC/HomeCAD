# floor

A framed floor. Frame: z = 0 is the top of the subfloor; the framing is below it. Joists run along `direction` (radians from +x, default along +y).

| Role key                                              | What                                                                                                                         |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `rim/<edge>/<i>`                                      | rim joists round the outline                                                                                                 |
| `joists/<n>[.<run>][/<piece>]`, `joists/end`          | joists at `n × spacing` across them; `.<run>` when a stairwell or flush beam splits one, `/<piece>` for a splice over a beam |
| `beams/<b>/ply/<k>/<i>`                               | beam plies, spliced where something rests under them (every `supportSpacing`, 8 ft): the posts or walls are not generated    |
| `hangers/<n>/<end>`                                   | hangers where joists meet a flush beam                                                                                       |
| `blocking/<span>/<bay>`, `blocking/row/<r>/<bay>`     | mid-span blocking, or rows at given distances                                                                                |
| `header/<o>/<l\|h>/<ply>`, `trimmer/<o>/<l\|r>/<ply>` | doubled headers and trimmers round a stairwell (`openings`)                                                                  |
| `subfloor/<row>/<col>`                                | sheets across the joists, staggered, with holes for the stairwell                                                            |

Checks: `JOIST_SPAN_EXCEEDED` (deck table with a 15% allowance for a floor, unverified), `FLOOR_BEAM_SUPPORTS` (info), `FLOOR_NO_SUBFLOOR`. Not done: glue is only
a setting (no adhesive on the list), non-rectangular rims at an angle, bearing walls under the joists.
