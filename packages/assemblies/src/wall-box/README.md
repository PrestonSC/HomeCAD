# wallBox

An electrical box on a wall (`host`): in the wall's frame, x along the wall, y across it (interior +y), z up from the wall's base. Params: `item` (a box in the catalog), `offset` (along the wall to its middle), `height` (up to its middle), `side` (`interior` or `exterior`).

A box item has x across (its width), y deep (back to front) and z high, like every other catalog unit, so on the room side it needs no turn at all (the wall's +y is the room); on the outside it is turned half way round. Its front is flush with the finished face on its side (half the stud depth plus the sheets on that side). The wall cuts every sheet layer on that side for it (`layer:<i>/sheet/…` gets a hole), with 1.5 mm clear all round.

Role keys: `box` (the counted item, not drawn) and `display/…` (the model). Params also include `studSide` (`left`, `right` or `none`: which side of the box the stud is on, so the nail goes in that side).

The gang boxes are drawn by the `outletbox` model (`furnishing/electrical.ts`): a gray PVC shell open at the front (back, four 2.2 mm walls, a rib), a screw post with a tapped hole at the top and bottom of every gang (devices are 3.281 in between screws and 1.83 in apart across), round cable knockouts in the top and bottom walls and the back, and for new work a nail through a bracket on the stud side, for old work (`type=old`) swing-out wings and a flange. Sizes: 1-gang 2-1/4 x 3-3/4 x 2-1/2 in, 2-gang 4 in wide x 3 deep, 3-gang 5-3/4 x 3-1/2, 4-gang 7-1/2 x 3-1/4 (from manufacturer listings; they vary a little by brand). Checks: `BOX_NO_ITEM`, `BOX_OUTSIDE_WALL`, `BOX_ON_STUD` (the box overlaps a stud position at the wall's spacing: slide it beside the stud).

The Outlet or switch box tool (`tools/stud-snap.ts`) puts a box against the side of the nearest stud that runs through its height (never over a stud), at a standard height when the cursor is near one (`BOX_HEIGHTS`: 16 and 18 in receptacles, 44 in counter, 48 in switch). Not done yet: the device and cover plate, a ghost of the box while the cursor moves, ceiling boxes and recessed lights.
