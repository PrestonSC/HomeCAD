# opening

A door or window, built on a wall (`host`), in the wall's frame (x along it, y across, z up). The wall frames round it (`opening:<id>/…` in the
wall's README); the opening is its fixture and trim.

| Role key                                               | What                                                                           |
| ------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `fixture`                                              | the door or window unit (a size-matched default unless `fixtureItemId` is set) |
| `trim/<interior\|exterior>/casing/<left\|right\|head>` | casing round the rough opening                                                 |

`offset` is from the wall's start to the middle of the rough opening; `sillHeight` is 0 for a door. Moving an opening keeps edits to its king studs
and the rest of its framing, because those keys do not change. Checks: `HEADER_UNDERSIZED` (from `data/span-tables/irc-headers.json`, which is
unverified), `WINDOW_EGRESS` (info), `WINDOW_AT_FLOOR`, `DOOR_RAISED`.
