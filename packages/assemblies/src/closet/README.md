# closet

A closet fitted out with a rod (or two) and shelves, on a wall (`host`), in the wall's frame: x along the wall, y across it (room +y), z up from the wall's base. Params: `offset` (middle of the closet along the wall), `width`, `depth` (from the wall's finished face), `side`, `rodHeight`, `doubleRod` (top rod 82 in, lower 42 in), `shelfHeight`, `extraShelves`, `shelfStyle` (`wire` or `wood`), `hangers` (clothes drawn on the rod).

Rods and wire shelves are the catalog's `closet.rod-48/72/96` and `closet.wire-shelf-48/72/96`: the stock length that covers the width is counted (more than 96 in buys several) and drawn at the closet's width. A `builtin` closet (`shelfStyle: 'builtin'`, panels from `builtinItem`, 3/4 in birch plywood by default) has two side panels and a back panel from the floor to the top shelf, fixed shelves between the sides and in front of the back, and the rod fitted between the sides; every panel is a counted sheet (`side/left`, `side/right`, `back`, `shelf/<n>`) so the cut list nests them. Wood shelves are `lumber.spf.1x12` boards across the depth on `lumber.spf.1x2` cleats on the back and both sides. Role keys: `rod/<n>`, `shelf/<n>` (or `shelf/<n>/<board>`), `cleat/<n>/<back|left|right>`, `display/…`.

Checks: `CLOSET_TOO_SHALLOW` (warning, under 22 in: hangers need 24), `CLOSET_SHELF_TOO_LOW` (error, shelf less than 3 in over the rod; a double-hang needs 85 in), `CLOSET_ROD_HIGH` (information), `CLOSET_WIRE_LONG` (information).

The open doorway into a closet is an `opening` with kind `cased`: framed to the floor like a door, with header, jacks and casing, but no door unit in it.
