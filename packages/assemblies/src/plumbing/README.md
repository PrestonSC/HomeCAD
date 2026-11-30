# plumbing

Two assemblies and a router.

**`fixture`**: a toilet, bathroom sink, kitchen sink, tub, shower, washer box, dishwasher or water heater (`FIXTURE_KINDS`). Frame: its back at the
origin, against the wall, reaching along +y; turn the assembly to face it. Role key `body`; its traps, stops, supply lines, flange, wax ring and
expansion tank are counted as `count` fastening rules on the body. `FIXTURES[kind].connections` lists where hot, cold, drain and vent pipes join (in
the fixture's frame), and `dfu` its drainage fixture units.

**`pipeRun`**: a polyline of 3-D points (z up from the level's floor) with a `system` (`cold`, `hot`, `drain`, `vent`) and a `size`. Role keys `pipe/<segment>/<i>`
(pipe by stock length: 10 ft ABS, 100 ft PEX), `elbow/<vertex>`, `elbow45/<vertex>`, `tee` (when `joinsPipe`). Counted on the first pipe as fastening rules:
hangers (PEX every 32 in, drain every 4 ft, a clamp per 4 ft of riser), PEX clamp rings (2 per fitting and 2 at the ends), solvent cement (an 8 oz can per
about 50 joints) and foam insulation on hot lines. Pipe and fitting items are chosen by `pipeItems(system, size)`: ABS drain and vent, PEX in red and blue.

Checks: `PIPE_DRAIN_UPHILL` (error), `PIPE_DRAIN_SLOPE_LOW` (under 1/4 in a foot), `PIPE_DRAIN_TOO_SMALL` (fixture units over the size's limit in IPC table 710.1, or a
size that is not a drain size), `PIPE_VENT_TOO_SMALL` (under 1-1/2 in). The app adds `FIXTURE_UNCONNECTED` and `FIXTURE_NO_VENT` for a fixture connection with no pipe of
its kind within 8 in (`apps/desktop/src/app/plumbing.ts`).

**`routePipe(from, options)`** (`route.ts`, pure): an automatic route with square turns. It tries a straight run, an L either way and a Z through the middle,
and takes the one that keeps clear of the obstacles with the fewest bends and shortest length. A drain from a floor connection drops 6 in into the joist bay, then falls 1/4 in a
foot to the end (and drops the rest of the way to a lower target); a supply or vent leaves the connection straight up or down to the height it travels at. `reachable` is false when a
drain would have to rise. `continuing: true` carries on from a waypoint without dropping again.

Not done: sizing supply lines from fixture units, trap-arm length against vent distance, wet venting, traps drawn as geometry, pipes through framing (holes and notches), and
pipes that avoid walls and joists (only fixtures are obstacles).
