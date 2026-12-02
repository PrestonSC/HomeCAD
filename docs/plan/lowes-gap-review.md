# Lowe's gap review: what the catalog and the generators are missing

How this was done. Lowe's blocks automated page fetches (every `lowes.com/c/...` page answered 403 Forbidden, and no workaround was tried), so the department and sub-category names below come from search-result summaries of the site, not from a full crawl. Treat the list as a prompt for what to check, not a complete inventory. Sources: the Lowe's [Departments](https://www.lowes.com/c/Departments) and [Electrical](https://www.lowes.com/c/Electrical) pages, and the conduit, junction box and wire connector category pages found in search.

The departments checked: Building Supplies (ceilings, columns, concrete and masonry, decking, drywall, erosion control, fencing and gates, glass and acrylic, gutters, insulation, jack posts, lumber and composites, roofing, siding and stone veneer, stairs and railings, ventilation), Electrical (wire and cable, outlets, switches and dimmers, boxes and covers, circuit protection, conduit and fittings, wire connectors, generators, solar, batteries), Plumbing (pipe and fittings, water heaters, valves, supply lines, water softeners), Flooring (carpet, tile, hardwood, laminate, vinyl and hybrid, garage flooring), and Paint and Hardware supplies.

## Found missing, and added to the catalog (48 items)

| Lowe's category | Added |
| --- | --- |
| Electrical: conduit and fittings | EMT 3/4 in, PVC conduit 3/4 and 1 in, EMT connector, coupling and strap, conduit body, PVC elbow, PVC cement |
| Electrical: circuit protection | whole-house surge protector (a GFCI breaker was already there) |
| Plumbing: valves | hose bib vacuum breaker, reduced-pressure backflow preventer, main shutoff valve, garbage disposal |
| Building supplies: jack posts, columns | adjustable steel jack post, fiberglass porch column, PVC post wrap |
| Building supplies: erosion control | silt fence, straw wattle, stakes |
| Building supplies: glass and acrylic | clear polycarbonate and acrylic sheet |
| Building supplies: ceilings | acoustic ceiling tile, main tee, cross tee, wall angle |
| Building supplies: ventilation, safety | radon sub-slab mitigation kit |
| Weatherstripping | door kit, door sweep, foam window tape |
| Hardware | smart deadbolt |
| Paint supplies | sandpaper, sanding sponge, drop cloth, plastic sheeting, painter's tape, roller covers, roller and tray, brush |
| Safety and jobsite (new department) | dust masks, safety glasses, gloves, contractor bags, step ladder, scaffold |
| Flooring: garage | epoxy kit, interlocking garage tile |
| Stairs | attic ladder |

All prices are placeholders, like the rest of the catalog.

## Found missing in the generators (materials a job needs but nothing counted)

Done in this pass, so these now reach the material list:

- Painting: tape, drop cloths, plastic sheeting, sandpaper and sponges, roller covers, a roller and tray and a brush, in proportion to the painted area (`paint/generate.ts`, `SUPPLIES`).
- Electrical boxes: wire connectors for every box (4 plus 2 for each device) and 3 for each ceiling light.
- Outside doors: a weatherstripping kit and sweep for every door in a wall that has sheathing.

## Still missing: what to do next

In rough order of how much a builder would feel the gap:

1. **A "what is missing" check for the project.** Problems says what is wrong with what is there, not what is absent. A completeness list per stage (site and erosion control, foundation, framing, sheathing and house wrap, roofing, windows and doors, rough plumbing, rough electrical, HVAC, insulation, drywall, finish) that flags a missing step: a house with walls and no sheathing or house wrap, openings with no flashing, a roof with no drip edge, bedrooms with no smoke alarm, a panel with no grounding electrode (ground rod and bonding), an exterior with no gutters.
2. **Counted small materials still not generated:** erosion control for a graded site (silt fence round the perimeter), jack posts under beams, cable and conduit supports (straps, clamps) for conduit runs, backflow preventers on irrigation and hose bibs, a main water shutoff, the whole-house surge protector for a service panel, radon mitigation where the site is in a radon zone, ceiling grid and tile for a drop ceiling (no assembly yet), garage floor coating for a garage slab, the attic access when there is an attic.
3. **Conduit as a run tool** (like cable and pipe): the catalog now has the pipe and fittings but nothing places or counts them from a drawn route.
4. **Tools and equipment** (ladders, scaffold, saws, drills) are items only: no rental or tool list per phase.
5. **Not looked at yet:** Lowe's lighting, appliances, smart home, outdoor power and storage departments beyond what the catalog already had.
