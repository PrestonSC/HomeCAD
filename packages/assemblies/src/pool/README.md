# pool

A swimming pool in its own plan (x along the length from the shallow end; z = 0 is the top of the coping, the water stands `waterlineOffset` below it).

- **Shape:** a rectangle (optional corner radius) or a freeform outline. **Depth:** shallow, deep, where the slope starts (`breakAt`, a fraction of the length) and how long it is.
- **Volumes** (`poolVolumes`): water, shell, the shell's outer volume and the excavation (shell plus `overDig` at the sides and below), all integrated over the shape and profile. The 16' × 32', 3.5' to 8' case holds about 18 600 US gallons, within 1% of the analytic volume.
- **Gunite:** `shell` (bulk), a floor mat of bars along (`rebar/x`) and across (`rebar/y`) that follows the slope (rectangles only), and `interior` plaster (bulk, wetted area × thickness). **Vinyl liner:** `liner` and a sand `bottom`.
- Also: `tile/<i>` along the waterline, `coping/<i>` round the edge (units, cut at the ends, every other edge running through the corners), `fittings/skimmer|return|drain/<i>` and `equipment/pump|filter`.
- **Excavation** is not a part: it is reported in the `POOL_VOLUMES` message (cubic yards to haul off) and is not in the material list.
- **Checks:** `POOL_NO_BARRIER` (no `fenceId`, or the fence is missing), `POOL_BARRIER_LOW` (under 48"), `POOL_TOO_SHALLOW_FOR_DIVING`, `POOL_PROFILE_BACKWARDS`; setbacks use the footprint (the pool plus its coping) like every assembly.
- **Not built:** fiberglass pools (no shell product in the catalog), steps and benches, the equipment pad, hoppers, wall panels for vinyl pools, rebar on freeform pools, the translucent water surface.
