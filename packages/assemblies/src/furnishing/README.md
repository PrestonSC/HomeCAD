# furnishing

Furniture, appliances, cabinets and some fixtures drawn in detail instead of as blocks.

A catalog item names a **model** in `unit.model` (`fridge:style=french`, `bed`, `cabinet:kind=base`, `chest:cols=2,rows=3`): a function in `appliances.ts`, `cabinets.ts`,
`furniture.ts` or `fixtures.ts` that builds the piece out of boxes and discs (`Kit` in `kit.ts`) in the item's size, in the item's colour. Every piece is a flat sheet of a
`display.mat.*` catalog item (matte, satin, gloss, wood, metal, chrome, glass, fabric, rubber, stone, screen: they set the shine) with its own thickness (`thicknessOverride`)
and colour (a finish colour), so it is drawn and picked but never counted, cut or priced. The product itself (the catalog item, tagged `nodraw`) is counted once.

Frame: the middle of the footprint on the floor, the front along +y. `buildModel(spec, size, palette, args, at)` returns the pieces, moved and turned into the caller's frame.

Used by:

- the **`furnishing`** assembly (`item`, optional `model`, `width`/`depth`/`height`, `color`, `hinge`): what Place part makes for an item with a model; role keys `item` and `display/<piece>-<n>`;
- **`cabinetRun`**: every cabinet in the run is drawn facing the front of the run (`base/<i>/display/...`);
- **`fixture`**: toilets, tubs, showers, sinks, water heaters, furnaces, condensers, panels, registers, fans, lights, plates and jacks.

A made item (Catalog → New item → Looks like) carries the same fields, so it is drawn to whatever size was typed.
