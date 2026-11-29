# @homecad/units

Parse and format lengths, angles, areas and volumes. **The only place imperial exists** (ADR-0003): everything
else in the codebase is millimetres, radians, mm² and mm³. Pure TypeScript, no dependencies.

```ts
import { parseLength, formatLength, parsePitch, formatArea, unwrap } from '@homecad/units';

unwrap(parseLength(`12' 6-1/2"`));        // 3822.7 (mm)
formatLength(3822.7);                      // 12' 6-1/2"
formatLength(3822.7, { style: 'drafting' }); // 12'-6 1/2"
formatLength(450, { system: 'metric' });   // 450 mm
```

Parsers return `Result<T, { message, position }>`; they never throw on bad user input.

## Length input rules

| Input                                              | Meaning                                                |
| -------------------------------------------------- | ------------------------------------------------------ |
| `12'6"`, `12' 6"`, `12'-6"`, `12' 6`               | 12 ft 6 in (a hyphen with **no spaces** joins ft and in) |
| `12' - 6"`                                         | subtraction (spaces around the minus)                  |
| `6-1/2"`, `6 1/2"`, `3/4"`                         | mixed numbers and fractions                            |
| `10-1/2` vs `10 - 1/2`                             | 10.5 vs 9.5                                            |
| `3.2m`, `450mm`, `45cm`, `2yd`, `12 ft`, `7 in`   | explicit units (case-insensitive)                      |
| bare `12.5`                                        | default unit (inches unless `defaultUnit` is given)    |
| `2 * 3'`, `(4' + 6")/2`, `8'/2`, `8'/2'`           | arithmetic; length ÷ length is a bare number           |
| `12' + 6`                                          | a bare number meeting a length takes the default unit  |
| `@3',4'`, `3',4',8'`                               | coordinates via `parseCoordinate` (relative with `@`)  |

Not supported: composite metric (`1m 20cm`, write `1.2m`), polar coordinates (`@5'<45`).

## Formatting

Imperial rounds to the nearest 1/16 (or 1/32, 1/64), reduces fractions, and carries into inches and feet.
`parse(format(x))` is within half a precision step of `x`; this is covered by property tests.

Angles: `parseAngle` / `formatAngle` (degrees, radians, DMS). Roof pitch and slope: `parsePitch` (`6/12`, `6:12`,
`50%`, `26.57°`), `formatPitch`, `formatPercentSlope`. Areas and volumes: `formatArea`, `formatVolume`
(sq ft, acres, cu yd, US gallons, and metric equivalents).
