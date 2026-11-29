# foundation

A strip footing, with a stem wall on it or not, round a closed centre line. Frame: z = 0 is the top of the wall, where the sill plate sits.

| Role key                                     | What                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `footing/<edge>`, `wall/<edge>`              | concrete for each edge (bulk, measured along the centre line, so the ring adds up exactly) |
| `rebar/<footing\|wall>/<bar>/<edge>/<piece>` | continuous bars, lapped 40 diameters at the stock length                                   |
| `bolts/<edge>/<k>`                           | anchor bolts: within 12" of each end of an edge and no more than 6 ft apart                |

Golden: a 24' × 30' stem wall (16" × 8" footing, 8" × 48" wall) is 3.56 cu yd of footing and 10.67 of wall, with 22 anchor bolts. Check:
`FOOTING_ABOVE_FROST`. Not done: piers (use `footing`), forms, CMU walls.
