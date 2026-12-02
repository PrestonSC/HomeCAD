/** One line on what to do about a problem, by its code: shown under the message in the Problems tab. */
const HINTS: Readonly<Record<string, string>> = {
  JOIST_SPAN_EXCEEDED:
    'Use deeper joists, a closer spacing, or add a beam or a wall under the middle.',
  JOIST_SPAN_UNCHECKED:
    'This size is not in the span table: have it checked by an engineer or use a listed size.',
  HEADER_UNDERSIZED: 'Select the opening and make its header deeper, or make the opening narrower.',
  FOOTING_ABOVE_FROST:
    'Make the footing deeper in Properties, to below your frost depth (set in the project).',
  SETBACK_VIOLATION:
    'Move the building inside the dashed setback lines, or change the setbacks in the Site tab.',
  STAIR_RISER_LIMIT: 'Add a step or raise the run: risers over 7-3/4 in fail code.',
  STAIR_TREAD_LIMIT: 'Make the treads deeper (at least 10 in) or lengthen the stairs.',
  STAIR_HEADROOM: 'Raise the opening above the stairs: 6 ft 8 in of headroom is needed.',
  RAILING_LOW: 'Raise the railing to at least 36 in (42 in for commercial work).',
  RAILING_POST_SPACING: 'Add posts so they are no more than 6 ft apart.',
  RAILING_SPHERE_RULE: 'Add balusters or close up the spacing: a 4 in ball must not pass through.',
  EXIT_DOOR_SMALL:
    'Select an outside door and make its rough opening about 38 in wide and 82 in tall.',
  EGRESS_SILL_HIGH: 'Lower the window’s sill height to 44 in or less if it serves a bedroom.',
  NO_HOLD_DOWNS:
    'Place hold-downs at the ends of braced walls and straps or hurricane ties at the roof (Catalog → Hardware → Connectors).',
  SMOKE_ALARM_LEVEL: 'Place a smoke alarm in a ceiling on that level (Electrical → Smoke alarm).',
  BATH_NO_FAN: 'Place a bath exhaust fan (Plumbing → HVAC and gas) and run its duct outside.',
  RECEPTACLE_SPACING:
    'Add a receptacle along that wall (Electrical → Receptacle): one every 12 ft, and in every wall space 2 ft or wider.',
  ROOM_NO_DOOR: 'Add a door or a cased opening in one of the room’s walls.',
  ROOM_TOO_SMALL: 'Move a wall to make the room at least 70 sq ft and 7 ft across.',
  BEDROOM_NO_EGRESS:
    'Add a window of at least 5.7 sq ft with its sill at 44 in or lower, or an outside door, in the bedroom.',
  BEDROOM_NO_SMOKE_ALARM: 'Place a smoke alarm in the bedroom ceiling (Electrical → Smoke alarm).',
  BATH_NO_RECEPTACLE:
    'Place a GFCI receptacle in the bathroom, within 3 ft of the sink (Electrical → Receptacle).',
  WINDOW_EGRESS:
    'A bedroom window needs a clear opening of 5.7 sq ft: make it larger or use a casement.',
  CABLE_UNDERSIZED: 'Use heavier cable (12 AWG for 20 A) or a smaller breaker.',
  CABLE_VOLTAGE_DROP: 'Use heavier cable for a long run, or move the source closer.',
  CIRCUIT_OVERLOAD:
    'Move some of the load to another circuit or use a larger breaker with heavier cable.',
  GFCI_REQUIRED: 'Use a GFCI receptacle or a GFCI breaker on this circuit.',
  AFCI_RECOMMENDED: 'Use an arc-fault breaker on the circuit that leaves the panel.',
  PANEL_FULL: 'Add a sub-panel or use tandem breakers if the panel allows.',
  ELECTRICAL_NO_SMOKE_ALARM:
    'Add a smoke and CO alarm in each bedroom, outside each sleeping area and on every level.',
  LIGHT_NO_SWITCH: 'Place a switch and wire it to this light with the Electrical cable tool.',
  PIPE_DRAIN_SLOPE_LOW: 'Slope the drain at least 1/4 in per foot toward the stack.',
  PIPE_DRAIN_UPHILL: 'A drain must fall all the way to the stack: lower its far end.',
  PIPE_DRAIN_TOO_SMALL: 'Use a larger drain pipe for this many fixtures.',
  PIPE_VENT_TOO_SMALL: 'Use a larger vent pipe.',
  PIPE_SUPPLY_TOO_SMALL: 'Use a larger supply pipe for this many fixtures.',
  POOL_NO_BARRIER:
    'Draw a fence or wall around the pool, at least 48 in high with a self-latching gate.',
  POOL_BARRIER_LOW: 'Raise the barrier to at least 48 in.',
  ROOF_NEEDS_VENTILATION: 'Add ridge and soffit vents to the roof.',
  ROOF_LOW_SLOPE: 'Use a roofing that allows a low slope, or raise the pitch.',
  ROOF_RAFTER_TOO_LONG: 'Use a larger rafter, add a ridge beam, or add a support.',
  TRUSS_SPAN: 'Use an engineered truss rated for this span.',
  FENCE_GATE_FIT: 'Make the gate opening match a gate in the Catalog.',
  CABINET_NO_COUNTERTOP: 'Add a countertop to the run in Properties.',
  OPENING_OVERLAP: 'Move one of the openings: they cannot overlap.',
  OPENING_OUTSIDE_WALL: 'Move the opening back onto the wall.',
  BOX_OVERLAP: 'Select one of the boxes and move it, or delete it.',
  BOX_OUTSIDE_WALL: 'Move the box back onto the wall.',
  CLOSET_TOO_SHALLOW: 'Make the closet at least 24 in deep.',
  CLOSET_SHELF_TOO_LOW: 'Raise the top shelf, or lower the rod.',
  SWITCH_3WAY_ALONE: 'A 3-way switch needs a partner: add another 3-way switch for the same light.',
  SWITCH_4WAY_NEEDS_3WAY: 'A 4-way switch goes between two 3-way switches.',
  RACK_TOO_TALL: 'Use a taller rack or move something to another rack.',
  POE_BUDGET: 'Add a PoE switch or one with a larger budget.',
  BOM_UNPRICED: 'Set your own price for this item in the Catalog tab.',
  BOM_UNKNOWN_ITEM: 'The catalog item is missing: choose another in Properties.',
  FLOOR_NO_SUBFLOOR: 'Add a subfloor layer to the floor in Properties.',
};

/** Rules for the families of codes that have the same advice. */
const BY_PATTERN: ReadonlyArray<readonly [RegExp, string]> = [
  [
    /_NO_ITEM$|^UNKNOWN_ITEM$|_UNKNOWN$|^PART_UNKNOWN_ITEM$/,
    'An item is missing from the Catalog: select this and choose another in Properties.',
  ],
  [/_TOO_(SMALL|LOW|SHORT|NARROW)$|_UNDERSIZED$/, 'Make it larger in Properties.'],
  [/_TOO_(TALL|LONG|WIDE|DEEP|MANY)/, 'Make it smaller, or split it, in Properties.'],
  [/_MASSING$/, 'Switch the view to Framing detail to see the real parts.'],
];

/** The hint for a problem code, or `null` when there is nothing more to say than the message. */
export function hintFor(code: string): string | null {
  const exact = HINTS[code];
  if (exact) return exact;
  for (const [re, text] of BY_PATTERN) if (re.test(code)) return text;
  return null;
}
