# fence

A fence along a path (z = 0 is the ground where it stands). Posts at every corner and in equal bays no longer than `postSpacing`;
`stepped` keeps each bay level over uneven ground, `racked` lets rails and boards follow the slope.

| Role key                                | What                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------- |
| `posts/<i>`, `caps/<i>`, `concrete/<i>` | posts (cut to the terrain, set `postEmbed` deep), caps, the concrete round each post (bulk) |
| `rails/<bay>/<r>`                       | rails on the post faces                                                                     |
| `boards/<bay>/<k>[/front\|back]`        | boards (privacy: touching; picket: gapped; shadowbox: both faces, alternating)              |
| `panels/<bay>`                          | prefab panels, for the `panel` style                                                        |
| `gates/<g>/leaf\|hinges\|latch`         | a gate fills the bay it overlaps                                                            |

Checks: `FENCE_GATE_FIT`, `FENCE_BOARD_TOO_SHORT`, `FENCE_EMPTY`. Not done: split rail, horizontal boards, board tops (dog ear).
