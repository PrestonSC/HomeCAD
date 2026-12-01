# masonryWall

Units laid in courses along a centre line (brick, concrete block, anything sold by the unit). The path is in the assembly's plan; z = 0 is the bottom of the first course (`startCourseElevation` lifts it).

- **Bonds:** `running` (each course half a unit along from the one below), `stack`, `english` (courses of stretchers, two rows, alternate with courses of headers) and `flemish` (stretcher, header, stretcher… with each header over a stretcher's middle). `english` and `flemish` walls are one unit-length thick.
- **Ends and cuts:** the pattern is laid from the start and cut where it runs past the end, so a run ends in halves or cuts with no special case. A piece that is exactly half a unit uses `halfItem` when the catalog has one (CMU); other cuts are `cutUnit` parts, one whole unit bought for each.
- **Courses:** whole courses only, `floor((height + joint) / (unit height + joint))`; the built height is reported when it differs from `height`.
- **Corners:** `interlock` (the run that goes through swaps every course) or `butt`. Closed paths and several runs are supported; corners are assumed square.
- **Openings:** an `opening` assembly hosted on a straight masonry wall leaves a gap (units next to it are cut) and gets lintel units laid in the course above it (`lintelItem`), bearing 8" each side. Without a lintel item there is a `MASONRY_NO_LINTEL` warning. Openings on a bent wall are ignored with a warning.
- **Mortar:** one `mortar` bulk part: the wall's envelope minus the units. Hollow units (`hollow`) are face-shell bedded, so ×0.55.
- **Reinforcement:** vertical bars at `verticalSpacing` (`rebar/vertical/<run>.<k>`, set down `embed` into the footing), grout in the reinforced cells (or all cells), bond-beam courses every N with a continuous bar, and a `cap`.
- **Footing:** with `footing` set, a strip footing sits under the wall (`footing/<run>`, bulk concrete, drawn as `display/footing/<run>`) with continuous bars (`rebar/footing/<bar>/<run>.<i>`). The vertical bars then start `cover` (3") above the bottom of the footing, so they are set in the footing and stand up through the courses. In hollow block a bar is moved to the nearest core: a quarter of a module in from a block end and every half module after that.
- **Block sizes:** any unit in the catalog works. Concrete block of 4, 6, 8, 10 and 12 inch width is in the seed (`masonry.cmu.<w>x8x16`, with `<w>x8x8-half`); lintel, bond-beam and corner blocks exist for 8 inch only.
- **Hollow block:** a catalog unit with `unit.hollow` is drawn with its cores open (`hollowBlockOutline` in the geometry package), a cut block keeps its cores cut off where the block is, and the grout volume uses the real core area of the block rather than `coreFraction`.
- **Massing:** one `cutUnit` block per course and run; unit counts and the material list need a finer level of detail (`MASONRY_MASSING`).

Role keys: `course/<n>/unit/<run>.<i>`, `course/<n>/half/…`, `course/<n>/cut/…`, `course/<n>/lintel/…`, `course/<n>/bondBeam/…`, `cap/<run>.<i>`, `footing/<run>`, `rebar/footing/…`, `rebar/vertical/…`, `rebar/beam/<n>/…`, `mortar`, `grout`.

Hand-checked: a 20' × 4' wall of 8x8x16 block in running bond is 6 courses of 15 modules: 87 whole units and 6 halves (90 unit-equivalents); a 10' × 3' modular-brick wall is 13 courses, 189 whole bricks and 12 cut halves.
