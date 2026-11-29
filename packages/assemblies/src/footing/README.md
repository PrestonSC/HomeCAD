# footing

A pier (round hole with a form tube) or a strip footing under a path. Frame: z = 0 is the ground.

| Role key                    | What                                    | Kind   |
| --------------------------- | --------------------------------------- | ------ |
| `concrete`                  | pier concrete above the gravel          | bulk   |
| `gravel`                    | pier gravel base                        | bulk   |
| `tube/<k>`                  | form tube, split at the stock length    | linear |
| `concrete/<seg>`            | strip footing concrete per path segment | bulk   |
| `rebar/<bar>/<seg>/<piece>` | continuous bars along the strip, lapped | linear |

The tube is chosen by diameter (8, 10, 12 and 16 inch). The deck generator uses the pier generator for its footings.
