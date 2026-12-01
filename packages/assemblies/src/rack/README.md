# rack

An equipment rack with gear mounted by rack unit (1U = 44.45 mm). Params: `frame` (`network.rack.42u` cabinet, `.25u-open`, `.12u-wall`, `.9u-wall`), `items` (`{item, slot}`: `slot` is the lowest unit the gear fills, 1 at the bottom), `door`, `sides`.

Frame: the middle of the footprint on the floor, the front along +y. Role keys: `frame` (counted), `slot/<n>` (counted gear), `display/…` (posts, rails, ears, ports; gear parts are `display/s<slot>-…`). Gear heights in U come from the catalog item's height (`unitsOf`). Diagnostics: `RACK_OVERLAP`, `RACK_TOO_TALL`, `RACK_ITEM_TOO_DEEP`, `RACK_ITEM_UNKNOWN`, `RACK_FILL`. Gear sizes in the catalog are approximate.
