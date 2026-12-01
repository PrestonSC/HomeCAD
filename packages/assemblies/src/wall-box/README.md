# wallBox

An electrical box on a wall (`host`): in the wall's frame, x along the wall, y across it (interior +y), z up from the wall's base. Params: `item` (a box in the catalog), `offset` (along the wall to its middle), `height` (up to its middle), `side` (`interior` or `exterior`).

The box is turned so its width runs along the wall, its height up, and its depth across the wall, with its front flush with the finished face on its side (half the stud depth plus the sheets on that side). The wall cuts every sheet layer on that side for it (`layer:<i>/sheet/…` gets a hole), with 1.5 mm clear all round.

Role key: `box`. Checks: `BOX_NO_ITEM`, `BOX_OUTSIDE_WALL`, `BOX_ON_STUD` (the box overlaps a stud position at the wall's spacing: slide it beside the stud).

The Outlet or switch box tool (`tools/stud-snap.ts`) puts a box against the side of the nearest stud that runs through its height (never over a stud), at a standard height when the cursor is near one (`BOX_HEIGHTS`: 16 and 18 in receptacles, 44 in counter, 48 in switch). Not done yet: the device and cover plate, a ghost of the box while the cursor moves, ceiling boxes and recessed lights.
