# roof

A rafter-framed roof over a rectangle of plates. Frame: x from 0 to `width`, y from 0 to `depth`, z = 0 is the top of the plates. The ridge
(gable and hip) runs along x: turn the assembly to put it the other way. The roof surface is the pitch times the distance in from the nearest eave line,
with the rafters hung a half depth below it.

| Role key                                            | What                                                                                                                                                                                               |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rafters/<plane>/<n>`                               | rafters on a plane (`south`, `north`, `east`, `west`, or `main` for a shed); `n` is the grid number along the plane's edge; on a hip roof the ones near the corners are jacks, shorter and shorter |
| `ridge`, `ridge/<i>`                                | ridge board (split at the stock length)                                                                                                                                                            |
| `hips/<k>`                                          | hip rafters                                                                                                                                                                                        |
| `ceilingJoists/<n>[/<k>]`                           | joists across the plates; a 24' span is two lapped pieces                                                                                                                                          |
| `collars/<n>`                                       | collar ties on every second pair of rafters (gable)                                                                                                                                                |
| `sheathing/<plane>/<row>/<col>`                     | sheets across the rafters, staggered; their grain runs along the plane's edge                                                                                                                      |
| `underlayment`, `roofing`                           | coverage over the true slope area                                                                                                                                                                  |
| `starter`, `ridgeCap`                               | coverage measured as a _length_ in mm (written as that many mm²): the catalog sells these by length                                                                                                |
| `dripEdge/<plane>/<edge>/<i>`, `fascia/<plane>/<i>` | drip edge up the eaves and rakes; fascia along the eaves                                                                                                                                           |

Also: `iceShield` (ice and water membrane up the eaves, in courses of the roll width until 24 in inside the wall), `ridgeVent/<i>` and `boxVent/<i>` (the `ventilation` param; a ridge vent is the ridge less a foot at each end, and with none, box vents are counted from the attic area at 1 sq ft of free vent per 300 sq ft of attic high up), `pipeBoot/<i>`. Roofing nails, plastic-cap nails for the underlayment, cement tubes and step flashing (`flashing.stepLength`) are counted as fastening rules on the `roofing` and `underlayment` parts. Checks: `ROOF_NEEDS_VENTILATION`, `ROOF_ICE_SHIELD_COURSES` (info).

Golden: a 24' × 30' 6/12 gable with 12" overhangs is 24 rafters a side of 13'-6" … and 930 sq ft of roof. Checks: `ROOF_LOW_SLOPE` (under 2:12),
`ROOF_LOW_SLOPE_UNDERLAY` (info, under 4:12), `ROOF_RAFTER_TOO_LONG`, `ROOF_HIP_NEEDS_LENGTH`, `ROOF_SPAN_UNCHECKED` (rafters are not checked against
a span table). Not done: trusses (there are none in the catalog), dormers and valleys, gambrels.
