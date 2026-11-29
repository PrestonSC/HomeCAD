# ceiling

Drywall under joists. Frame: z = 0 is the plane the ceiling joists' underside sits on; the drywall is above it (its finished face is at z = -thickness).

| Role key              | What                                                                      |
| --------------------- | ------------------------------------------------------------------------- |
| `drywall/<row>/<col>` | sheets, staggered, with holes for a stairwell; screws as a per-sq-ft rule |
| `furring/<n>/<i>`     | optional strips across the joists                                         |
| `tape`, `compound`    | coverage over the whole area                                              |

Check: `CEILING_NO_SHEET`. The stair generator's `headroom` parameter does the 6'8" check for stairs through a floor.
