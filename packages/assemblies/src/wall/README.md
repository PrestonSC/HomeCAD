# wall

A stud-framed wall along +x from x = 0 (its centre line), `length` long; the interior is +y, the exterior -y; z = 0 is the wall's base
(`baseOffset` lifts it). Place it with the assembly's placement. Height is floor to the top of the top plate; studs are
`height - (1 + top plates) × 1½"` (a 97-1/8" wall takes 92-5/8" studs).

| Role key                                                                                     | What                                                                                                               |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `plates/bottom/<i>`, `plates/top/<n>/<i>`                                                    | plates; spliced at the stock length over a stud, the second top plate staggered; the bottom plate is cut at a door |
| `studs/field/<n>` (`e<n>` counting from the end)                                             | field studs at `n × spacing` from the start; left out where an opening or another stud stands                      |
| `studs/end/<start\|end>`                                                                     | the end stud of a free end                                                                                         |
| `studs/corner/<start\|end>/<k>`                                                              | corner studs: a through wall has 1 (three-stud and ladder) or 2 (california); a butt wall 2 (three-stud) or 1      |
| `blocking/ladder/<end>/<k>`                                                                  | ladder-corner blocking every 24"                                                                                   |
| `studs/tee/<n>/<k>`                                                                          | two studs either side of where another wall ends on this one                                                       |
| `opening:<id>/king/<l\|r>`, `jack/<l\|r>`, `header/<k>`, `sill`, `cripple/<top\|bottom>/<n>` | framing round each hosted opening (an opening's id is its assembly id)                                             |
| `layer:<i>/sheet/<row>/<col>`                                                                | sheathing or drywall sheets, cut round the openings (the sheet may have holes)                                     |
| `layer:<i>/area`                                                                             | insulation, housewrap or siding as coverage                                                                        |
| `layer:<i>/seam/<n>`                                                                         | a thin line over each joint between sheets, so the layer reads as individual sheets (display material, not bought)  |
| `layer:<i>/tape/<n>`, `mud/<n>`, `mud/dimple/<n>`                                            | with `drywallFinish` set: paper tape over each seam, an 8 in coat of compound over it, a spot over each screw head |

`ends.<start|end>`: `free`, `through` (runs past the corner by half the wall's thickness to cover it) or `butt` (stops at the face of the through
wall), with a corner `style`. `joinWalls` (`lib/wall-joins.ts`) works these out for a set of wall lines: at a corner the wall with the lower id runs
through; a wall ending on the side of another butts, and the other gets a `tees` entry.

Checks: `OPENING_OUTSIDE_WALL`, `OPENING_OVERLAP`, `OPENING_TOO_TALL`, `WALL_TOO_SHORT`. Not done yet: curved walls, a distinct massing LOD (massing
draws sheets as areas only), the drywall wrapping the corner.
