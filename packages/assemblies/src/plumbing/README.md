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

## Electrical, HVAC, gas and low voltage

The same machinery covers every utility. `FIXTURES` also holds the electrical devices, panels, HVAC equipment, registers, gas appliances and low-voltage jacks, each with
typed connections (`power`, `supply`, `return`, `exhaust`, `gas`, `low`), an electrical `load` (VA, volts, breaker, cable), `cfm` on air connections, `btu` on gas appliances,
a mounting height (`mount`) and its hardware.

- **`cableRun`**: NM-B power cable or Cat 6, coax or thermostat wire. Role keys `cable/<segment>/<i>`; staples (every 4-1/2 ft plus a few at the boxes) counted on the first piece. Checks:
  `CABLE_UNDERSIZED` (breaker over the gauge's ampacity, NEC 334.80), `CABLE_VOLTAGE_DROP` (over 3 %).
- **`ductRun`**: round flex or metal duct. Role keys `duct/<segment>/<i>`, `elbow/<vertex>`, `collar/<end>`, `tee`, `wrap`; hangers, foil tape, mastic, zip ties counted. Checks: `DUCT_TOO_SMALL`
  (against `DUCT_CAPACITY` at 0.1 in w.c. per 100 ft; flex 85 %), `DUCT_FLEX_LONG` (over 15 ft), `DUCT_EXHAUST_FLEX`.
- **Gas** is a `pipeRun` with system `gas` (black iron, thread sealant, straps every 6 or 8 ft) and a `btu` load: `PIPE_GAS_TOO_SMALL` uses IFGC table 402.4(2) (`gasCapacity`).
- App-level checks (`apps/desktop/src/app/utilities.ts`): `CIRCUIT_OVERLOAD` (over 80 % of the breaker), `GFCI_REQUIRED` (a receptacle marked wet with no GFCI device at or before it on its circuit),
  `ELECTRICAL_NO_SMOKE_ALARM`, `HVAC_NO_THERMOSTAT`, `HVAC_RETURN_LOW`, and the "nothing joined to this connection" check for every system.
- Circuits: every power cable that leaves a panel starts one; cables that carry on from device to device without going back through a panel are on it (`circuitsOf`).

## Holes through framing

`lib/penetrations.ts` (`checkBore`) applies IRC R502.8.1 (a bored hole in a solid joist is at most a third of the depth and 2 in from the top and bottom), the usual I-joist rule (web only, never a
flange; small holes past 6 in from the support, bigger ones further out, up to 30 % of the depth; the maker's chart governs), open-web floor trusses (pipes and ducts pass through the open panels,
nothing is cut) and R602.6 for studs (60 % of a non-bearing stud's depth, 40 % of a bearing one's). `apps/desktop/src/app/penetrations.ts` finds where each pipe, cable and duct crosses the joists and
walls the floors and walls made and reports `FRAMING_BORE_TOO_LARGE`, `FRAMING_BORE_LOCATION`, `FRAMING_STUD_BORE` (warnings), and `FRAMING_HOLES` / `FRAMING_TRUSS_WEB` (information) for allowed ones.
Notches and bored holes are reported, not drawn into the framing.
