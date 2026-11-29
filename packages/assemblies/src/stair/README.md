# stair

A straight stair. Frame: it climbs along +X from x = 0 (the face of the first riser, on the ground) to the top riser at x = total run,
which meets the deck; width runs along +Y from y = 0; z = 0 is the ground at the foot. Rise is divided into equal risers no taller
than `maxRiser` (`stairCalc`): 30" gives 4 risers of 7-1/2" and 3 treads.

| Role key         | What                                                                                                                             |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `stringers/<k>`  | stringers, no more than 16" on center, laid under the line of the tread noses (a plain board: the saw-tooth cut is not modelled) |
| `treads/<n>/<b>` | tread `n` (1 is lowest), board `b` from the front; the first board overhangs the riser by the nosing                             |
| `risers/<n>`     | optional riser boards                                                                                                            |
| `kicker`         | board across the foot of the stringers                                                                                           |

Checks: `STAIR_RISER_LIMIT`, `STAIR_TREAD_LIMIT`, `STAIR_NARROW`, `STAIR_STRINGER_TOO_LONG`. Not done: landings, L and U shapes, headroom.
