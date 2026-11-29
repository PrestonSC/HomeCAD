# ADR-0003: Millimetres internally, Z-up right-handed world

- Status: Accepted
- Date: 2026-11-29

## Decision
- All lengths in the document and in the domain packages are **millimetres as float64**. Angles are **radians**.
  Areas are mm², volumes mm³. Conversion happens only at the I/O boundary (`packages/units`).
- **World axes:** +X = project east, +Y = project north, +Z = up. Right-handed.
  `site.trueNorthAngle` rotates project north to true north for sun studies and GIS import.
- **Rotations** are stored as unit quaternions `{x,y,z,w}`. The UI shows Euler degrees, or a "rotation about Z" angle for most parts.
- three.js is Y-up by default. The viewport sets `camera.up = (0,0,1)` and leaves the scene unrotated. Do not convert coordinates.
- **Snapping and equality tolerance:** `EPS_LENGTH = 0.01 mm`, `EPS_ANGLE = 1e-6 rad`.
- **Display precision:** imperial to 1/16" by default, as feet-inches-fractions (`12' 3-5/8"`). Metric to 1 mm.

## Rationale
Imperial fractions (1/16" = 1.5875 mm) are exactly representable to well under the tolerance in float64 mm.
One canonical unit removes a whole class of bugs. Z-up matches CAD/BIM/GIS conventions and survey data.

## Consequences
- Catalog nominal sizes (for example "2x4") map to actual dimensions in mm (38.1 × 88.9).
- Stock lengths in the US catalog (8 ft = 2438.4 mm) are stored exactly.
