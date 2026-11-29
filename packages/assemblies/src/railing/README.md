# railing

A guard along a path in the host's frame (stand it on a deck and `z` is the deck surface). Each stretch gets posts no further apart
than `postSpacing`, a top rail and bottom rail that follow the slope, and balusters (or cable) that never leave a gap over 4".

| Role key                                        | What                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| `posts/<i>`                                     | posts at every corner and bay boundary (a corner post is shared)    |
| `top/<run>.<bay>/<piece>`, `bottom/<run>.<bay>` | rails between post faces                                            |
| `balusters/<run>.<bay>/<k>`                     | balusters, evenly spaced so the gaps are equal and at most `maxGap` |
| `cables/<run>.<bay>/<k>`                        | cable runs, when the infill is cable                                |

Checks: `RAILING_LOW` (under 36"), `RAILING_POST_SPACING` (over 6 ft), `RAILING_SPHERE_RULE` (gap set wider than 4").
