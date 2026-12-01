# ceilingFixture

A light in a ceiling, hosted on a `ceiling` assembly and in its frame: z = 0 is the plane the joists' underside sits on, the finished face is `-thickness` below it. Params: `kind`, `x`, `y`, `joist` (which side a bracketed box's joist is on), `color`.

| kind                             | light item                                                      | box                                                 | hole in the drywall |
| -------------------------------- | --------------------------------------------------------------- | --------------------------------------------------- | ------------------- |
| `flush`, `pendant`, `chandelier` | `electrical.light.ceiling-flush` / `.pendant` / `.chandelier-6` | `electrical.box.ceiling-4in` (octagon, 4 in across) | 108 mm              |
| `fan`                            | `electrical.light.fan-ceiling`                                  | `electrical.box.fan-rated`                          | 114 mm              |
| `recessed`                       | `electrical.light.recessed-led-6in` (trim 7-1/4 in)             | none                                                | 159 mm (6-1/4 in)   |
| `ap`, `apLite`                   | `network.unifi.u6-pro` / `.u6-lite` (hangs from the face)       | none                                                | 25 mm (cable)       |
| `wafer`                          | `electrical.light.wafer-led-4in` (trim 5 in)                    | none                                                | 108 mm (4-1/4 in)   |

Role keys: `light` and `box` (the counted items), and `display/…`: eight `box-wall`s, a `box-back`, knockouts, a `bracket` and `nail` toward the joist; the light's own model hangs from the finished face (a recessed trim is flush with it). The ceiling cuts every sheet for each hosted light (round holes).

The tools (`tools/assembly-tool.ts`, `tools/stud-snap.ts`) read the joists and trusses over the ceiling from the parts the engine made (`joistExtentsOf`): `snapBoxBesideJoist` puts a box against a joist's side, never over one; `snapRecessedOffJoists` moves a recessed light into the bay.
