import type { ToolId } from '../tools/tool-manager';

/** One piece of a help page. */
export type Block =
  | { readonly p: string }
  | { readonly h: string }
  | { readonly steps: readonly string[] }
  | { readonly list: readonly string[] }
  | { readonly tip: string }
  /** A button that starts the tool, so the person can try it at once. */
  | { readonly tryTool: ToolId; readonly label: string }
  /** A button that opens an example project (an id from `public/examples/index.json`). */
  | { readonly example: string; readonly label: string };

export interface Topic {
  readonly id: string;
  readonly group: string;
  readonly title: string;
  /** One line shown under the title and used by the search. */
  readonly summary: string;
  readonly blocks: readonly Block[];
}

const tool = (
  id: string,
  group: string,
  title: string,
  summary: string,
  tryTool: ToolId,
  blocks: readonly Block[],
  example?: string,
): Topic => ({
  id,
  group,
  title,
  summary,
  blocks: [
    ...blocks,
    { tryTool, label: `Try it: start ${title}` },
    ...(example ? [{ example, label: 'See it in an example project' } as Block] : []),
  ],
});

export const GROUPS: readonly string[] = [
  'Getting started',
  'Basic tools',
  'Selecting and changing',
  'Outdoor builds',
  'Building a house',
  'Furniture and appliances',
  'Plumbing',
  'Electrical',
  'Heating, cooling and gas',
  'The site',
  'Looks and finishes',
  'Checking the design',
  'Lists and prices',
  'Drawings',
  'Remodels',
  'Files',
  'Help',
];

export const TOPICS: readonly Topic[] = [
  // ───────────────────────────── Getting started ─────────────────────────────
  {
    id: 'welcome',
    group: 'Getting started',
    title: 'Welcome to HomeCAD',
    summary: 'What the program does and how the window is laid out.',
    blocks: [
      {
        p: 'HomeCAD is for designing a house, deck, yard or remodel in 3D and getting what you need to build it: a shopping list, a cut list, and drawings. Everything is drawn in real sizes, so the lists are counted from the model, not guessed.',
      },
      { h: 'The window' },
      {
        list: [
          'Top: the menus (File, Edit, View, Tools, Help), the project name and the undo and redo buttons.',
          'Below that: the toolbar. Select is the arrow you come back to; Parts, Modify, Outdoor, Building and Cut are menus of tools.',
          'Left panel: Project (what is in the file), Catalog (materials), Layers, Site and Views.',
          'Middle: the 3D view, a Plan tab for a top-down view of one floor, and a Render tab for a clean picture with lighting you set up.',
          'Right panel: Properties of whatever is selected.',
          'Bottom drawer: Material List, Cut List, Problems and History. Press Ctrl+J to show or hide it.',
        ],
      },
      {
        tip: 'Press Ctrl+K at any time to search every command, tool, thing in your project, and catalog item.',
      },
      { example: 'stress-test', label: 'Open the big example project and look around' },
    ],
  },
  {
    id: 'first-project',
    group: 'Getting started',
    title: 'Your first project',
    summary: 'Make a new project, draw a deck, and see its shopping list.',
    blocks: [
      {
        steps: [
          'Choose File → New Project. Pick imperial or metric and a starting point: Blank is just the site; House and Shed also give you a building with a floor to draw on.',
          'Open the Outdoor menu on the toolbar and choose Deck.',
          "Click one corner of the deck in the 3D view, then the opposite corner. You can also type the size, like 16',12', and press Enter.",
          'The deck appears with joists, beams, posts and decking, and the Properties panel shows its settings. Change the height there and watch it rebuild.',
          'Press Ctrl+J, then choose Material List: every board, screw and bag of concrete is counted, with prices.',
          'File → Save As keeps your work in a .hcad file you can open again.',
        ],
      },
      {
        p: 'In the Catalog, click an item and then click in the view: a sheet or board goes down whole, centred where you click, with a shadow before you click. Press R to turn it a quarter, and hold Shift while you click if you want to size it yourself. A new, empty project shows a Start card over the 3D view with the first things to try: draw walls, draw a deck, browse the Catalog, open an example, or start from a ready-made house, deck, pool or room. Press "Do not show this again" to hide it for good. The Catalog can be narrowed by job (framing, plumbing, electrical…) as well as by category, and Ctrl+K searches commands, tools and items together.',
      },
      {
        tip: 'Made a mistake? Ctrl+Z undoes it. The History tab in the bottom drawer lists every step and you can click one to go back to it.',
      },
      { tryTool: 'build-deck', label: 'Try it: draw a deck' },
      { example: 'deck-stairs-railing', label: 'Open the finished deck example' },
    ],
  },
  {
    id: 'moving-around',
    group: 'Getting started',
    title: 'Moving around the 3D view',
    summary: 'Pan, orbit, zoom and the view cube.',
    blocks: [
      {
        list: [
          'Pan: with no tool active, drag with the left mouse button (a plain click still selects). Shift and middle-drag pans too. With a tool on (placing something, say), drag with the right mouse button to pan, or Shift and right-drag to orbit; a right-click that does not move still stops the tool.',
          'Snapping: the grid gets finer as you zoom in (down to ten-thousandths of an inch; every view, 3D and Render included, zooms in without stopping), and snapping follows it. A line close to square with the last point snaps to the right angle on its own, even with the grid off; hold Ctrl to switch all snapping off. Lengths while drawing: the length of the line you are drawing is shown on it as you move. Press Tab to jump to the entry box and type the exact length in inches (like 150, or 12\' 6" if you prefer), then Enter; Enter on an empty box finishes.',
          'Orbit: drag with the middle mouse button, or Alt and left-drag.',
          'Zoom: the mouse wheel, toward the cursor.',
          'Standard views: keys 1 to 6 for top, front, right, back, left and bottom, 0 for the isometric view; click a face of the view cube in the corner for the same.',
          'F frames everything. O switches between perspective and orthographic.',
          'No mouse? The arrow keys orbit, Shift and the arrow keys pan, and plus and minus zoom.',
        ],
      },
      {
        p: 'The Plan tab is a top-down view of one floor with a cut plane about 4 ft above it. Pick the floor from the Level list; you can pan and zoom there but not orbit.',
      },
    ],
  },
  {
    id: 'selecting',
    group: 'Getting started',
    title: 'Selecting and changing things',
    summary: 'Click to select, Tab to go inside, Properties to change.',
    blocks: [
      {
        list: [
          'Click a thing to select it. Click an assembly (a deck, a wall) and the whole thing is selected; press Tab to go inside it and select a single board, and Shift+Tab to come back out.',
          'Shift-click adds to the selection. Escape clears it. The Project tree on the left selects too, and follows what you click in the 3D view.',
          'The Properties panel shows what is selected. Every field is checked as you type, and every change can be undone.',
          'Ctrl+G groups the selected things; Ctrl+Shift+G ungroups them.',
          'Hidden and Locked checkboxes in Properties take things out of the way or stop them being changed.',
        ],
      },
      {
        tip: 'A generated board that you edit by hand (move it, cut it) keeps your edit when the assembly is rebuilt; the Problems panel tells you if an edit no longer fits.',
      },
    ],
  },
  {
    id: 'exact-values',
    group: 'Getting started',
    title: 'Typing exact sizes, snaps and planes',
    summary: 'The command line, units, snapping, axis lock and the working plane.',
    blocks: [
      {
        p: 'Whenever a tool is waiting for a length, an angle or a point you can just start typing: a digit goes into the command line in the toolbar. Press Enter to accept it and Escape to cancel.',
      },
      {
        list: [
          'Lengths: 3\' 6", 3.5\', 42", 2.4m, 450mm, even 8\' - 3/4". A bare number is inches in an imperial project and millimetres in a metric one.',
          "Points: 3',4' is an absolute point; @3',4' is relative to the last point.",
          "Sizes: 4',8' is a width and a height.",
          'Angles are in degrees, and roof pitch can be 6/12.',
        ],
      },
      { h: 'Snaps' },
      {
        p: 'Corners, midpoints, centres, edges and the grid snap as you move: the tooltip says what you are on. Hold Ctrl to turn snapping off for a moment, hold Shift to lock to an axis, and use the Snaps menu on the toolbar to choose which kinds are on.',
      },
      { h: 'The working plane' },
      {
        p: 'Things are drawn on a plane: by default the floor of the level you are on. Use "Plane from face" on the toolbar and click a face to draw on it instead (the top of a deck, for example); "Floor" puts it back.',
      },
    ],
  },

  // ───────────────────────────── Basic tools ─────────────────────────────
  {
    id: 'tool-select',
    group: 'Basic tools',
    title: 'Select',
    summary: 'The default tool: pick, drag to pan, Tab to go inside.',
    blocks: [
      {
        p: 'Press V (or click Select) to stop using a tool and go back to picking things. With nothing else active, dragging pans the view.',
      },
      { tryTool: 'place', label: 'Try it: go to Place Part, then press V to come back' },
    ],
  },
  tool(
    'tool-place',
    'Basic tools',
    'Place Part',
    'Put a single board, sheet or item where you click.',
    'place',
    [
      {
        steps: [
          'Open the Catalog tab and search for what you want, like 2x4 or plywood. Click it, then "Use for placing".',
          'Press P. For a board, click its start and its end, or click the start and type a length. For a sheet, click two corners or type its size. For a unit (a brick, a bag), just click.',
          'A ghost shows what you are about to place. The part lands on the working plane and snaps to what is near.',
        ],
      },
      { tip: 'Ctrl+K and typing a material name picks it for placing straight away.' },
    ],
  ),
  tool(
    'tool-fastener',
    'Basic tools',
    'Place Fastener',
    'Drive a screw or nail into a part.',
    'fastener',
    [
      {
        steps: [
          'Choose a fastener in the Catalog and "Use for placing".',
          'Start the tool and click the face of a part where the fastener goes.',
        ],
      },
      {
        p: 'Fasteners can also be counted without drawing each one: select a part and add a fastening rule in Properties, like 2 screws per joint or 1 nail per inch. The Material List counts them.',
      },
    ],
  ),
  tool(
    'tool-modify',
    'Basic tools',
    'Move, Copy, Rotate, Mirror',
    'Change where things are: Move (M), Copy (C), Rotate (R), Mirror.',
    'move',
    [
      {
        p: 'Select the parts you want to change first (a single board inside an assembly is selected with Tab), then pick the tool from the Modify menu or press its key. These tools work on parts; to move a whole assembly such as a deck, change its Position in Properties.',
      },
      {
        list: [
          'Move (M, or right-click and choose Move): press on a thing and drag it, then let go where it goes. Or click a base point, then click where it goes, or type a distance or @x,y. With Snap to floor on, it stays on the floor.',
          'Copy (C): like Move, but leaves the original. Keep clicking to make more copies.',
          'Copy and paste: select something and press Ctrl+C, then Ctrl+V. The copy goes down with its middle under the pointer and at the same height as the original (only left-right and front-back change); with the pointer off the view it steps aside instead. Ctrl+D makes a copy a step aside from the original. It works across levels and projects, and Ctrl+Z takes it back.',
          'Rotate (R): click the centre, click a reference direction, then click the new direction or type an angle.',
          'Mirror: click the first and second point of the mirror line. Hold Shift to replace the original.',
        ],
      },
      { tip: 'With nothing selected the tool says so; select first and try again.' },
    ],
  ),
  tool(
    'tool-array',
    'Basic tools',
    'Array, Layout on Center and Polar Array',
    'Repeat things in a line, at a spacing like 16 inches on center, or round a circle.',
    'array',
    [
      {
        list: [
          'Array (A): select parts, click a first point, click a second point (the distance between copies), then type how many in all.',
          'Layout on Center: click the start and the end of a line, then type the spacing on centre, like 16": studs or joists every 16 inches. One stud every 16 inches along an 8 ft line gives 7.',
          'Polar Array: click the centre and type how many in all; the copies go round it.',
        ],
      },
    ],
  ),
  tool(
    'tool-cuts',
    'Basic tools',
    'Miter, Bevel, Hole, Notch, Trim and Extend',
    'Cut the ends and faces of boards.',
    'miter',
    [
      {
        list: [
          'Miter and Bevel: click a board near the end to cut, then type the angle in degrees.',
          'Hole: click the face where the centre goes, then type the diameter, like 3/8" or 10mm.',
          'Notch: click the face where the middle of the notch goes, then type the width and depth, like 1.5",0.75".',
          'Trim to Face and Extend to Face: click the board near the end to change, then the face it should meet. The cut is exact, even against an angled board.',
        ],
      },
      { p: 'A cut part is drawn with the cut, and the Cut List knows its true length and angles.' },
    ],
  ),
  tool(
    'tool-plane',
    'Basic tools',
    'Working Plane from Face',
    'Draw on the top of a deck, the side of a wall, or any face.',
    'plane',
    [
      {
        steps: [
          'Click "Plane from face" on the toolbar.',
          'Click a face of any part. Its name appears next to the button: "Plane: top face".',
          'Draw as usual: new things go on that face. Click "Floor" to go back to the level floor.',
        ],
      },
      { tip: 'The deck railing in the deck example was put on the deck this way.' },
    ],
    'deck-stairs-railing',
  ),

  // ───────────────────────────── Outdoor builds ─────────────────────────────
  tool(
    'build-deck',
    'Outdoor builds',
    'Deck',
    'A framed deck: footings, posts, beams, joists, hangers and decking.',
    'build-deck',
    [
      {
        steps: [
          'Outdoor → Deck. Click one corner, then the opposite corner (or type the size).',
          'Select it and use Properties: height above the ground, joist size and spacing, beam, post and decking choices, and whether it hangs from a ledger on the house.',
        ],
      },
      {
        p: 'The Problems panel checks joist spans and beam clearance. Under a sloping lot the deck follows the ground. Everything is counted in the Material List and cut to length in the Cut List.',
      },
    ],
    'deck-stairs-railing',
  ),
  tool(
    'build-stair',
    'Outdoor builds',
    'Stairs',
    'Cut stringers, treads, risers, a concrete pad, and handrails.',
    'build-stair',
    [
      {
        steps: [
          'Outdoor → Stairs, then click near a deck’s open edge: one click puts the stairs there, square to the edge, centred on your click, with the rise taken from the deck (hold Alt to draw them by hand instead: click the middle of the top step, then the way the stairs go down). With a deck selected, the rise is its height; otherwise set Total rise in Properties.',
          'The stairs always start exactly where you first clicked and run out for as many steps as the rise needs (about 10 inches each), so there is no need to guess where the foot lands. A preview shows the footprint and step count.',
        ],
      },
      {
        p: 'Stringers are 2x12s cut with a notch for every tread, no more than 16 inches apart, with at least 3-1/2 inches of solid board left under each notch (a warning says if the board is too narrow). Each tread is two decking boards over a seat; risers are closed boards, as the code requires for stairs this high (open risers need gaps under 4 inches). The top of each stringer is tied to the deck’s rim with a connector, and the foot bears on a treated 2x4 kicker on a concrete pad.',
      },
      {
        p: 'Stairs with four or more risers get a handrail on each side: a railing bolted to the outside of each outer stringer. Change or delete them in the Project tree.',
      },
    ],
    'deck-stairs-railing',
  ),
  tool(
    'build-railing',
    'Outdoor builds',
    'Railing',
    'A guard bolted to the deck framing: posts, rails and balusters.',
    'build-railing',
    [
      {
        steps: [
          'Select the deck, then Outdoor → Railing. Click along the deck’s edges, one click at each corner, then press Enter.',
          'The railing is moved onto the inside face of the outermost joist: each 4x4 post stands against that face and is through-bolted with two 1/2" bolts, reaching down alongside the joist. Posts are no more than 6 feet apart; the top is 36 inches above the decking.',
          'Properties: post, rail and baluster choices, spacing, and the gaps. Balusters never leave a gap a 4-inch sphere can pass through.',
        ],
      },
      {
        tip: 'Leave a gap in the path where the stairs arrive: click along the edges but not across the stair opening.',
      },
      {
        p: 'On site the decking is notched around each post; here the post is simply drawn through the boards.',
      },
    ],
    'deck-stairs-railing',
  ),
  {
    id: 'deck-hardware',
    group: 'Outdoor builds',
    title: 'Deck hardware and fasteners',
    summary: 'What holds a deck together, and what the Material List counts for it.',
    blocks: [
      {
        p: 'Every connector, bolt, screw, nail and plug is a line in the Material List, counted from the model, so the list is what you buy. The counts follow typical installation schedules: check the sheet that comes with the exact connector you buy, and your local code.',
      },
      {
        list: [
          'Footings: a 1/2" J-bolt anchor cast in the concrete (with its nut and washer), an adjustable post base on top, nailed to the post.',
          'Posts and beams: a post cap under each beam; a hurricane tie where each joist sits on a beam; joist hangers at a ledger; structural screws through the rim into the joist ends; nails in the beam plies and blocking.',
          'Composite decking: hidden clips in the grooves of every board at every joist, start clips on the outside boards. A picture-frame border and the fascia are screwed through the face, with a plug in every hole.',
          'Wood decking: two deck screws at every joist crossing.',
          'Guard: each 4x4 post is bolted to the inside of the outermost joist with two 1/2" through-bolts.',
          'Stairs: a connector at the top of every stringer with SD screws, screws through every tread and riser, a kicker anchored to the concrete pad.',
        ],
      },
      {
        example: 'deck-stairs-railing',
        label: 'Open the deck example and look at its Material List',
      },
    ],
  },
  tool(
    'build-fence',
    'Outdoor builds',
    'Fence',
    'Posts, rails and pickets, with gates.',
    'build-fence',
    [
      {
        steps: [
          'Outdoor → Fence. Click the corners along the fence line, then press Enter.',
          'Properties: style (privacy, picket, shadowbox, panel), height, post spacing and concrete, gates.',
        ],
      },
      {
        p: 'The fence steps down a slope, or racks with it, depending on its Follow terrain setting.',
      },
    ],
    'pool-and-patio',
  ),
  tool(
    'build-patio',
    'Outdoor builds',
    'Patio',
    'Pavers (or a slab) over a compacted base, with edge restraint.',
    'build-patio',
    [
      {
        steps: [
          'Outdoor → Patio. Click two opposite corners.',
          'Properties: the paver, the laying pattern and angle, the base layers and their thickness, edging, joint sand.',
        ],
      },
      {
        p: 'Whole and cut pavers are counted separately, so you buy what you need. The patio sits on the ground, tilted to follow it.',
      },
    ],
    'patio-walk-and-lawn',
  ),
  tool(
    'build-path',
    'Outdoor builds',
    'Walkway',
    'A paver or slab path along a line, with a given width.',
    'build-path',
    [
      {
        steps: [
          'Outdoor → Walkway. Click points along the middle of the path, then press Enter.',
          'Set the width and surface in Properties.',
        ],
      },
    ],
    'patio-walk-and-lawn',
  ),
  tool(
    'build-slab',
    'Outdoor builds',
    'Slab',
    'A concrete slab with gravel base, mesh or rebar, and forms.',
    'build-slab',
    [
      {
        steps: [
          'Outdoor → Slab. Click two corners.',
          'Properties: thickness, thickened edge, base, reinforcement, finish.',
        ],
      },
      {
        p: 'The slab is laid along the slope of the ground, so a driveway meets the grade at both ends. Concrete is bought by the cubic yard in the Material List.',
      },
    ],
    'patio-walk-and-lawn',
  ),
  tool(
    'build-footing',
    'Outdoor builds',
    'Footing',
    'A concrete pier with a form tube, below frost depth.',
    'build-footing',
    [
      {
        steps: [
          'Outdoor → Footing, and click where it goes.',
          'The hole depth starts at the project’s frost depth; change it in Properties.',
        ],
      },
    ],
    'deck-stairs-railing',
  ),
  tool(
    'build-yardZone',
    'Outdoor builds',
    'Yard zone (lawn, bed, gravel)',
    'An area of lawn, mulch, garden soil, gravel or groundcover, with edging and plants.',
    'build-yardZone',
    [
      {
        steps: [
          'Outdoor → Yard zone. Click two corners.',
          'Choose the kind in Properties. Sod and seed are counted by area; mulch, soil and gravel by the cubic yard.',
        ],
      },
    ],
    'patio-walk-and-lawn',
  ),
  tool(
    'build-groundPaint',
    'Outdoor builds',
    'Ground paint',
    'Paint a driveway, court or parking pad straight onto the ground.',
    'build-groundPaint',
    [
      {
        steps: [
          'Outdoor → Ground paint. Click two corners of the area.',
          'Properties: pick the colour. The paint is drawn lying on the ground and follows its slope.',
        ],
      },
      {
        p: 'Nothing is built: only the paint or sealer is counted, by the area and number of coats, as gallons in the Material List.',
      },
    ],
    'patio-walk-and-lawn',
  ),
  tool(
    'build-masonryWall',
    'Outdoor builds',
    'Masonry wall',
    'Brick or block laid course by course in a bond, with mortar, ties and caps.',
    'build-masonryWall',
    [
      {
        steps: [
          'Outdoor → Masonry wall. Click the start, then the end.',
          'Properties: the unit, bond (running, stack, Flemish, English), height in courses, hollow and reinforced, cap.',
        ],
      },
    ],
    'masonry-and-retaining',
  ),
  tool(
    'build-retainingWall',
    'Outdoor builds',
    'Retaining wall',
    'Stacked block that holds back a slope, with base and drainage.',
    'build-retainingWall',
    [
      {
        steps: [
          'Outdoor → Retaining wall. Click the start, then the end. The face you see is on the right as you draw.',
          'Properties: block, height, setback per course, base and drainage.',
        ],
      },
      {
        p: 'The wall follows the ground. The Problems panel tells you about wall heights that need an engineer.',
      },
    ],
    'masonry-and-retaining',
  ),
  tool(
    'build-pool',
    'Outdoor builds',
    'Pool',
    'A gunite or vinyl pool with a depth profile, coping, tile and fittings.',
    'build-pool',
    [
      {
        steps: [
          'Outdoor → Pool. Click two corners.',
          'Properties: depth shallow to deep and where it changes, shell and plaster, tile, coping, fittings.',
          'Use "Add a paver patio round it" in Properties to make the surround.',
          'A pool is always flat. If the ground beside it is higher than the coping, Problems says so: use "Add a retaining wall where it cuts into the bank" in Properties to build a wall along each side the ground rises on, as high as the bank.',
        ],
      },
      {
        p: 'Shape: in Properties, "Start from a shape" gives a rectangle, rounded rectangle, Roman, oval, kidney or L-shape at the length and width you have; a freeform pool lists every corner so you can move, add or remove them. Choose a vinyl liner and the liner is drawn lining the floor and walls (with the wall panels behind it), in the colour you pick; a gunite pool is drawn with its finish (white plaster, quartz or pebble in the colour you choose) over the shotcrete, whose own colour you can set too. Tile and coping have colours of their own.',
      },
      {
        p: 'Steps (none, corner or the whole shallow end; how many, how deep, how far down) go down into the shallow end with a stainless handrail down each open side. The ladder stands at the deep end. Each light and skimmer can be left to be spaced for you or placed where you want it; every skimmer has a box and lid in the deck. The suction pipes (skimmers and drains to the pump) and return pipes (filter to the jets) are drawn with a 90 elbow at every turn and a tee at every branch, all counted, with their valves and unions. The pump, filter, heater, lights, skimmers, return jets, drains, ladder and light transformer are drawn as what they are.',
      },
      {
        p: 'The water volume and the dig are reported in Problems. Most codes need a barrier fence at least 48 inches high; choose yours in the pool’s Properties to clear the warning.',
      },
    ],
    'pool-and-patio',
  ),
  tool(
    'build-tree',
    'Outdoor builds',
    'Tree or shrub',
    'Shade, ornamental, evergreen and columnar trees, and shrubs, at planted or mature size.',
    'build-tree',
    [
      {
        steps: [
          'Outdoor → Tree or shrub, and click where it stands.',
          'Properties: the kind, a species name, and "Show mature" to see it fully grown.',
        ],
      },
      {
        p: 'Trees stand on the ground. The nursery plant is counted in the Material List. A tree that is already there can be put in the Existing phase and demolished to take it out.',
      },
    ],
    'lot-and-trees',
  ),

  // ───────────────────────────── Building a house ─────────────────────────────
  {
    id: 'levels',
    group: 'Building a house',
    title: 'Buildings and levels',
    summary: 'Make a building with floors to draw walls and floors on.',
    blocks: [
      {
        steps: [
          'In the Project tab, open Levels and choose Add building. Add more levels to it (an upper floor, a basement) and set each one’s height above the ground.',
          'Click a level to draw on it: the working plane, new walls and floors, and the Plan tab all follow it. Hide a level to take what is on it out of the view.',
        ],
      },
      {
        tip: 'A basement is just a level below zero. The house does not have to sit on top of the ground.',
      },
      { example: 'house-with-roof', label: 'See a two-story house' },
    ],
  },
  {
    id: 'floor-on-walls',
    group: 'Building a house',
    title: 'A floor on top of walls',
    summary: 'One click builds a floor over your walls. No level or building needed.',
    blocks: [
      {
        steps: [
          'Select the walls: click one, then Shift-click (or Ctrl-click) the others in the 3D view or the Project tab.',
          'Right-click and choose “Build a floor on top of these walls”, or press the same button in Properties (it shows for one wall or many). Four walls make one floor.',
          'The floor follows the walls’ corners and sits at the top of them, ready for walls to be drawn on it. Change its joists, spacing or subfloor in Properties.',
        ],
      },
      {
        tip: 'You only need a building with levels when you want several stories that you switch between. Walls and floors work fine straight on the ground.',
      },
    ],
  },
  tool(
    'build-wall',
    'Building a house',
    'Walls',
    'Framed walls with studs, plates, headers and sheathing, drywall and insulation layers.',
    'build-wall',
    [
      {
        steps: [
          'Pick a level, then Building → Wall.',
          'Click the corners one after another (counter-clockwise puts the inside on the left). Click the first corner again to close a room, or press Enter to stop. Type a length at any point.',
          'Walls join at the corners and to walls already there. Properties: stud size and spacing, plates, and the layers on each side.',
        ],
      },
    ],
    'room-with-finishes',
  ),
  tool(
    'build-door',
    'Building a house',
    'Doors and windows',
    'Openings with king and jack studs, headers, sills, and casing.',
    'build-door',
    [
      {
        steps: [
          'Building → Door (or Window), then click the wall where it goes.',
          'Properties: the offset along the wall, width, height, sill height and header.',
        ],
      },
      { p: 'The wall frames around the opening, and drywall and sheathing are cut for it.' },
    ],
    'room-with-finishes',
  ),
  tool(
    'build-floor',
    'Building a house',
    'Floor framing',
    'Joists, rim, blocking, beams and subfloor sheets.',
    'build-floor',
    [
      {
        steps: [
          'Building → Floor. Click two corners.',
          'Properties: joist size and spacing, direction, blocking, beams, subfloor.',
        ],
      },
      { p: 'The Problems panel checks the joist span against a table.' },
    ],
    'house-with-roof',
  ),
  tool(
    'build-foundation',
    'Building a house',
    'Foundation',
    'A stem wall or strip footing with rebar and anchor bolts.',
    'build-foundation',
    [
      {
        steps: [
          'Building → Foundation. Click two corners.',
          'Properties: footing width and depth, stem wall height, rebar and anchor bolts.',
        ],
      },
    ],
    'house-with-roof',
  ),
  tool(
    'build-cabinetRun',
    'Building a house',
    'Cabinets',
    'A run of base cabinets filled to length, with a countertop.',
    'build-cabinetRun',
    [
      {
        steps: [
          'Building → Cabinets. Click the start and end of the run along a wall; the fronts face the right as you draw.',
          'Properties: choose the cabinets, add wall cabinets, the countertop and pulls.',
        ],
      },
    ],
    'room-with-finishes',
  ),
  {
    id: 'roof-ceiling',
    group: 'Building a house',
    title: 'Roofs and ceilings',
    summary: 'Gable, hip and shed roofs, and ceiling joists and drywall.',
    blocks: [
      {
        p: 'A roof is a rafter-framed gable, hip or shed over a rectangle. In the example it was placed on top of the upper walls; select it and change the pitch (rise in 12), overhangs, rafter size and fascia in Properties.',
      },
      {
        p: 'The roof is a full shingle system, all in the Material List: OSB sheathing, underlayment held with cap nails, ice and water shield up the eaves (as many courses as it takes to reach 24 inches inside the wall), drip edge, starter strip, architectural shingles with roofing nails, ridge caps, a ridge vent along the ridge (or box vents when you turn it off), and roof cement. Set the number of pipe boots and the length of any wall that meets the roof (step flashing) under Flashing in Properties. Problems tells you if the attic has too little vent area.',
      },
      {
        p: 'The ceiling covers a room outline with furring or joists and drywall, with taped joints.',
      },
      { example: 'house-with-roof', label: 'See a house with a roof' },
    ],
  },
  tool(
    'build-furniture',
    'Furniture and appliances',
    'Furniture, TVs and appliances',
    'Beds, dressers, sofas, tables, TVs, refrigerators and more, placed from the Catalog.',
    'place',
    [
      {
        steps: [
          'Open the Catalog tab and choose the Furniture or Appliance category (or search: queen, dresser, television 55, refrigerator). Double-click an item to choose it.',
          'Choose Place part. Click where the item goes, then click the way its front faces. Click the same spot twice to leave it facing up the page. Place part stays on, so you can put down the next one.',
          'A TV on a stand: set the working plane height or move it up afterwards with Properties (a 24 inch stand puts the TV at 24 inches).',
        ],
      },
      {
        p: 'The built-in pieces are drawn in detail at real sizes and colours, from flat pieces: a refrigerator has doors, handles and a kick plate, a range has an oven door with a window, burners and knobs, a cabinet has shaker doors, drawers and pulls, a bed has a headboard, rails, mattress and pillows. They are generic, not a particular brand. The range includes: beds in twin, full, queen and king, nightstands, dressers and wardrobes, sofas, chairs and tables, desks and bookshelves, TVs from 32 to 75 inches, a refrigerator, dishwasher, washer, dryer and other appliances, kitchen, bath, pantry and garage cabinets, and outdoor furniture. They show on the Material List with a price you can change.',
      },
      {
        p: 'Lights, speakers, TVs on the wall, mirrors, towel racks, screens and alarms fix to what they belong on. Choose one in the Catalog and move over a wall: it snaps to the face at its usual height (a sconce at 5 ft, a vanity bar at 6 ft 2 in, a wall TV centred at eye level, an in-wall speaker at ear height), back to the wall and facing out, with a ghost showing where it lands and the height. Chandeliers, pendants, flush lights, smoke alarms, in-ceiling speakers and ceiling projectors snap up against the underside of a ceiling. Hold Alt to put a wall item at exactly the height you click, or a ceiling item anywhere. Under Place, Speakers 5.1, 7.1, 5.1.2 and 7.1.4 lay out a whole surround system: click where the listener sits, then click toward the screen wall. A speaker for every channel goes where its direction from the listener meets the wall (fronts and the subwoofer on the floor, sides and rears on the walls, height speakers in the ceiling), each turned to face the listener, as one undo step.',
      },
      { h: 'Making your own' },
      {
        steps: [
          'In the Catalog, choose + New item. Give it a name, a kind (furniture, appliance or other), a shape (block or round), a width, depth and height (type 5\', 30" or 90 cm; a bare number is in inches, or millimetres in a metric project), a colour and an optional price.',
          'Or select any item and choose Make my own version: it starts as a copy you can resize and rename.',
          'Your items are saved inside the project file, appear in the Catalog under their kind, and are placed and counted like any other. Remove from this project takes one away again.',
          'Tick Keep it in my library (it is on by default) and the item is also kept on this computer for every project: it shows in the Catalog whatever is open, and using it copies it into the project so the project file carries it. Export library saves them all as a file you can keep or open on another computer with Import library.',
        ],
      },
      {
        tip: 'To build something out of boards instead (a workbench or a bookcase you will make yourself), draw it with parts and group it as a component: then the Cut List and Material List count the lumber.',
      },
    ],
    'furnished-home',
  ),
  tool(
    'build-fixture',
    'Plumbing',
    'Fixtures',
    'Toilets, sinks, tubs, showers, a washer box, a dishwasher and a water heater, with their traps and stops.',
    'build-toilet',
    [
      {
        steps: [
          'Choose Plumbing and a fixture. Click where its back goes, against the wall, then click the way it faces (into the room).',
          'Each fixture is a real item in the Material List and brings its own hardware: a toilet gets a closet flange, wax ring, angle stop and supply line; a sink gets a P-trap, two stops and two supply lines; a water heater gets an expansion tank and shut-off valves.',
          'Connection points (hot, cold, drain, vent) are marked when you pick a pipe tool, and the Problems panel tells you if one has nothing joined to it.',
        ],
      },
      {
        tip: 'Toilets drain through the floor 12 inches from the wall (3 inch pipe); sinks and washers drain through the wall at their rough-in height.',
      },
    ],
    'bathroom-kitchen-plumbing',
  ),
  tool(
    'build-pipe',
    'Plumbing',
    'Pipes: drain, vent, hot and cold',
    'Click a fixture connection, then where the pipe should go: the route is worked out for you.',
    'pipe-drain',
    [
      {
        steps: [
          'Choose Plumbing → Drain pipe (or Vent, Hot, Cold). The connections of that kind are marked on the fixtures. Click one to start.',
          'Move the cursor: a see-through route is proposed, with square turns, kept clear of fixtures. Drains drop into the joist bay and then fall a quarter inch for every foot; supplies and vents leave straight up or down.',
          'Click another fixture connection, or on an existing pipe of the same kind, to finish and join it (a tee is counted). Click anywhere else to fix the route to that point and carry on from there.',
          'Enter finishes where you are. Escape steps back one turn, then cancels. Each pipe is one undo step.',
        ],
      },
      {
        p: 'Drains are ABS and sized from the fixture units they carry (a toilet needs 3 inch); vents are ABS, and hot and cold lines are PEX in red and blue with brass fittings and clamps. The Material List has the pipe by stock length, elbows and tees, hangers every 32 inches (PEX) or 4 feet (drain), clamps, solvent cement and pipe insulation on hot lines.',
      },
      {
        p: 'Water comes in through a meter: place a Water meter where the service enters the house, then a Pressure reducing valve and a Whole-house filter (or the two-stage one), and run a Cold pipe from one to the next. Put a Cold manifold (6, 8 or 10 ports) after them and a Hot manifold after the water heater, then run one 1/2 inch pipe from each port to its fixture. Pipe that goes through the meter, filter or manifold carries the water units of everything it feeds, so the main is sized for the whole house. You choose what the filter feeds: run its outlet to the manifold, or run a separate cold line to the water heater from before the filter if the heater should not be filtered.',
      },
      {
        p: 'Runs are drawn into the framing: where a pipe or cable passes through a joist or stud, the hole is cut and shown. Routes go straight first, turn only when they need to, and steer round joists and studs that would be cut badly.',
      },
      {
        p: 'Where a run crosses floor joists or wall studs, Problems checks the hole against the residential code: a bored hole in a solid joist is at most a third of its depth and 2 inches from the edges, an I-joist takes holes in its web only (small ones past 6 inches from the support, bigger ones further out), an open-web floor truss lets pipes and ducts through its open panels with nothing cut, and a stud loses at most 60 percent of its depth (40 percent in a bearing wall), so a 3 inch drain needs a 2x6 wall. Runs that cross nothing are fine, and runs along the bay between joists are never an issue. Problems also warns of a drain that falls less than a quarter inch a foot or runs uphill, a drain too small for its fixture units, a vent under 1-1/2 inch, and any fixture connection with nothing joined to it.',
      },
    ],
    'bathroom-kitchen-plumbing',
  ),
  tool(
    'build-electrical',
    'Electrical',
    'Panels, devices and cables',
    'A panel, receptacles, switches, lights and alarms, joined by cables with the right size for the breaker.',
    'build-panel',
    [
      {
        steps: [
          'Choose Electrical and a device (panel, receptacle, switch, light…). For one on a wall, click where its back goes, against the wall, then the way it faces. They go at the usual heights: receptacles 16 inches up, switches 48 inches.',
          'Choose Electrical → Electrical cable. The power connections are marked: click the panel, then the device it feeds. The cable is routed for you and sized by the load: 14/2 on a 15 amp breaker for lights, 12/2 on 20 amps for receptacles, 10/3 on 30 amps for a dryer, 6/3 on 50 amps for a range.',
          'Electrical → Conduit draws conduit between the same boxes and panels (EMT 3/4 in, or the conduit you chose in the Catalog). It is not a circuit: the list counts the lengths, couplings or elbows, straps and connectors.',
          'To carry on to the next device, start the next cable at the device you have just wired: it is on the same circuit, with the same cable. Each cable that leaves the panel starts a new circuit.',
        ],
      },
      {
        p: 'The Material List has the panel, the cable by the roll, staples every 4-1/2 feet, boxes, cover plates, wire connectors and clamps. Problems warns when a breaker is bigger than its cable allows, when a circuit is loaded past 80 percent of its breaker, when the voltage drop is over 3 percent, when a receptacle you marked "Wet" has no ground-fault protection at or before it on its circuit, and when a device has no cable or there is no smoke alarm.',
      },
      {
        tip: 'Select a receptacle and tick Wet for a bathroom, kitchen counter, garage, basement or outdoor receptacle. A GFCI receptacle protects itself and everything wired after it.',
      },
    ],
    'electrical-hvac-gas',
  ),
  tool(
    'build-duct',
    'Heating, cooling and gas',
    'Ducts, equipment and registers',
    'A furnace or air handler with supply and return ducts sized for their airflow.',
    'build-furnace',
    [
      {
        steps: [
          'Place the equipment (furnace, air handler, condenser) and the registers, grilles and fans, from HVAC and gas.',
          'Choose Supply duct (or Return, or Exhaust). Click a register, then the furnace connection, or click an existing duct of the same kind to branch from it with a tee. The duct is sized from the airflow it carries: a 6 inch flex duct takes about 80 CFM, 8 inch about 170, 10 inch about 315.',
          'Range hood and dryer exhaust are drawn as rigid metal duct, the code says no flex there. Click the fan, then anywhere outside the wall.',
        ],
      },
      {
        p: 'The Material List has the duct, elbows, collars, tees, hangers, foil tape, mastic, zip ties and duct wrap. Problems warns of a duct too small for its air, long flex runs, and a return that is under 80 percent of the supply.',
      },
    ],
    'electrical-hvac-gas',
  ),
  tool(
    'build-gas',
    'Heating, cooling and gas',
    'Gas pipe',
    'Black iron pipe from the meter to each appliance, sized from the load.',
    'pipe-gas',
    [
      {
        p: 'Place a gas meter and the gas appliances (furnace, range, dryer, fireplace, water heater), then use Gas pipe: click an appliance connection, then the meter, or the side of a pipe already run. A pipe that joins another adds its appliance load to it, so the shared pipe is sized for both. Problems errors when a run is too small for its load (IFGC table 402.4: for example 1/2 inch carries 82 thousand BTU over 40 feet).',
      },
      {
        p: 'Each appliance brings its shut-off valve, flexible connector and sediment trap, and the Material List counts straps, fittings and thread sealant rated for gas.',
      },
    ],
    'electrical-hvac-gas',
  ),
  tool(
    'build-lowvoltage',
    'Electrical',
    'Data, coax and thermostat wire',
    'Cat 6, RG6 and thermostat cable between jacks, the media panel and equipment.',
    'cable-low',
    [
      {
        p: 'Place data and coax jacks, a media panel and a thermostat, then use Low-voltage cable: click a jack, then the media panel (or from the thermostat to the furnace). The cable type follows from the devices at its ends. Keep low-voltage cable at least 12 inches from power cable where it runs alongside.',
      },
    ],
    'electrical-hvac-gas',
  ),
  {
    id: 'floors-tile',
    group: 'Looks and finishes',
    title: 'Flooring and tile',
    summary: 'Hardwood, laminate, vinyl plank, carpet and tile, with everything under them.',
    blocks: [
      {
        p: 'Select a floor and choose Flooring or Tile in Properties. Boards are laid and drawn: a random stagger, running bond, stack or herringbone, along x or y, whole where they fit and cut at the walls, with a gap at the edge for the floor to move. Choose the product from solid hardwood (red or white oak, maple, hickory, walnut, cherry), engineered hardwood, bamboo, laminate, vinyl plank (click, glue-down or rigid core), cork, carpet or sheet vinyl.',
      },
      {
        p: 'The installation decides what goes under it and what holds it: solid hardwood is nailed (cleat nails over rosin paper), glue-down plank takes adhesive by the gallon, click-lock floors float on foam or their own pad, and carpet gets a pad, tack strip round the walls and seam tape. A warning tells you if you float solid hardwood.',
      },
      {
        p: 'Tile is a system: cement board with screws and mesh tape on a wood floor, an uncoupling membrane (or crack-isolation sheet) as the barrier between the tile and what moves under it, thinset by the bag (the trowel is chosen from the tile size, and large tile is back-buttered), spacers for the joint, leveling clips on big tile, grout (sanded for 1/8 inch joints and up, unsanded under that, with a warning if you choose wrong), a caulked movement joint round the edge, and optional sealer.',
      },
      { example: 'flooring-and-tile', label: 'See the four floors' },
    ],
  },
  {
    id: 'sketching',
    group: 'Building a house',
    title: 'Sketch a floor plan first',
    summary: 'Lay out lines and rooms quickly, then build walls, block walls and slabs along them.',
    blocks: [
      {
        steps: [
          "Choose Sketch → Sketch a rectangle: click two corners, or click one and type @width,height (for example @30',20'). Or Sketch lines: click the corners one after another, type a length to go that far the way the cursor points, and press Enter to end (or click the first point to close the shape).",
          'Or open the Sketch tab next to Plan: it starts the sketch tool for you, with the floor plan under it to trace over. Sketches show in the 3D and Plan views too. Right-click a sketch line to build a wall right on it and pick its kind and thickness: 2×4 or 2×6 wood (outside or inside), 4 to 12 inch block, or brick. Press Hide next to a sketch (or untick Show in the views in its Properties) to take it out of every view without deleting it.',
          'Select the sketch (click its name under Sketches in the Project tab). Properties show each piece with its length and the area.',
          'Under "Build along it" choose Walls, Interior walls, a Block or brick wall (for a basement), Foundation, Floor, Slab or pad, Patio, Deck, Pool, Fence or Walkway. Walls and block walls follow the lines; the rest fill a closed shape. The sketch stays, so you can build the foundation from it and the walls from it.',
        ],
      },
      {
        p: 'Sketch corners and the middle of each side are snap points for everything you draw afterwards, so a wall, a slab and a patio all line up with the same layout. Turn on Grid, Endpoints and Ortho in the toolbar for exact, square rooms.',
      },
    ],
  },
  {
    id: 'snapping',
    group: 'Building a house',
    title: 'Snapping and square corners',
    summary: 'Grid, endpoints, midpoints and ortho: the tick boxes on the toolbar.',
    blocks: [
      {
        p: 'Grid: points land exactly on the grid. Auto follows the grid lines you can see (finer as you zoom in); or pick 1 inch up to 4 feet (millimetres in a metric project). With Ortho on, the length of a line along its direction lands on the grid too. Endpoints and Midpoints: the ends and middles of walls (their centre lines), the corners of slabs, decks and boards, and the corners of sketches. Ortho: every line goes straight along x or y from the last point (holding Shift does this for one click). Together they make a perfectly square wall: grid on, ortho on, click the corners. "More snaps" has the rest (perpendicular, parallel, extension, face centres). Hold Ctrl to place a point without any snapping.',
      },
    ],
  },
  {
    id: 'groups-tree',
    group: 'Building a house',
    title: 'Groups and the project tree',
    summary:
      'Group things, name the groups, put new work straight into one, and drag things between groups.',
    blocks: [
      {
        p: 'In the Project tab: click a row to select it; Ctrl-click another row to select everything between them; Shift-click adds or removes one row from the selection.',
      },
      {
        steps: [
          'New group makes an empty group (the Group button groups what you have selected). Double-click a group to rename it.',
          'Choose "Put new things in" a group (or click the circle beside it): everything you then draw or place goes into that group, so a "Front Deck" group fills itself as you build the deck.',
          'Drag any assembly or part (or the whole selection) onto a group to move it there; drop it on the Groups heading to take it out of its group.',
        ],
      },
      {
        p: 'Right-click any row (or a part in the 3D view) for quick actions: zoom to it, hide, group, move to a group, explode, delete. Delete removes the selection. Delete on a group removes only the group; what was in it stays, no longer grouped. The menu closes when you press Esc, click elsewhere or select something else.',
      },
      {
        p: 'If you explode an assembly into parts, select one of the parts and use "Rebuild the assembly": it comes back with the settings it had and the parts made from it are replaced.',
      },
    ],
  },
  {
    id: 'price-sources',
    group: 'Looks and finishes',
    title: 'Where the prices come from',
    summary:
      'The built-in prices are placeholders; use your own, or update them all from a spreadsheet.',
    blocks: [
      {
        p: 'The built-in catalog prices are placeholder estimates (the month is shown beside each price), not live store prices, and they do not update by themselves. Check them before you buy. In the Catalog tab, "Where the prices come from" under "My items, library and prices" lets you export every price as a spreadsheet, change the ones that moved, and import it back as this project\'s own prices (one undo step). You can also type a price for one item in the "This project" column. The Material List says how many of its prices are yours.',
      },
    ],
  },
  {
    id: 'walls-finishes',
    group: 'Looks and finishes',
    title: 'Drywall, paint, brick and stone',
    summary:
      'Screws in the code pattern, painted walls, painted block basements, brick and stone veneer.',
    blocks: [
      {
        p: 'Drywall is screwed to the code pattern (GA-216, IRC R702.3.5): every 8 inches along the edges and every 16 inches across the field on walls, every 12 inches on ceilings. The screws are drawn that way and counted in the Material List (about 1.4 a square foot on a wall, 1.7 on a ceiling).',
      },
      {
        p: "Insulation (batts in every stud bay), house wrap and siding (courses, with the exposure and colour you choose) are drawn on the wall as well as counted, and the outside face moves out for them. Every wall has its own layers: select a wall and look under Layers in Properties. Add, remove, reorder or change any of them (an interior wall has no sheathing; a garage wall may have drywall on one side), or start from a type: exterior, interior, insulated interior, drywall one side, bare framing. Building → Interior wall draws walls with drywall on both faces. A wall keeps its length when you change its studs from 2x4 to 2x6: where it meets another wall it stops at that wall's face.",
      },
      {
        p: 'Select a wall face (or a block wall) and choose Paint in Properties: pick the colour and the number of coats, with or without primer. Block walls take block filler first, then masonry paint, elastomeric coating or basement waterproofing paint.',
      },
      {
        p: 'Brick or stone: select a wall or block wall and choose Brick or stone veneer. Brick stands off the wall on a 1 inch air gap, held by ties (one for each 2.67 square feet) over flashing with weep holes no more than 33 inches apart. Thin and manufactured stone is stuck on over metal lath and a scratch coat. Pick the unit from the Masonry catalog.',
      },
    ],
  },
  {
    id: 'house-details',
    group: 'Looks and finishes',
    title: 'Trim, hardware, fans and everything in the house',
    summary:
      'Moulded casing, base and crown; door hardware; blinds, curtains and shutters; ceiling fans; bath, closet, stair and smart-home parts.',
    blocks: [
      {
        p: 'Trim is drawn with its real moulded profile, not a plain board: colonial, craftsman and fluted casing, ranch, colonial, craftsman and flat baseboard, three crowns, cove, bed mould, chair rail, picture rail, wainscot cap, window stool and apron, jamb, door stop, threshold, stair nosing, skirt board, handrail, corner guard, and exterior PVC trim, brick mould, drip cap, frieze and rake boards. Select a wall face, choose Baseboard in Properties, and pick the profile.',
      },
      {
        p: 'Open the Catalog to place the rest: levers, knobs, deadbolts, handlesets and smart locks in five finishes; hinges, closers, kick plates and door stops; mini, wood, cellular, roman and roller blinds, curtains, and interior and exterior shutters; ceiling fans (hugger, three to six blades, with or without lights, outdoor); towel bars, rings, paper holders, hooks, grab bars, shelves and soap dishes; picture frames, mirrors, clocks and shelves; TV mounts; balusters and newel posts; closet rods and wire shelves; cameras, video doorbells, Wi-Fi access points, keypads and sensors; fire extinguishers; house numbers, hose bibs, dryer vent hoods and a garage door opener; faucets, waste bins, pot racks, drying racks, hampers and floor registers; window and cabinet hardware, bidets, tankless heaters, sprinklers, fire alarm panels, shop machines, houseplants, bedding, lamps, small kitchen appliances, EV chargers, generators, solar panels, mini-splits, sheds, pergolas, hot tubs and other garage and yard items; flooring transitions; rosettes, plinth blocks and ceiling medallions; beadboard, shiplap and wainscot panels. Each is built from many pieces and counted once in the Material List.',
      },
    ],
  },
  {
    id: 'windows-doors',
    group: 'Building a house',
    title: 'Windows and doors',
    summary:
      'Double-hung, slider, casement, awning, picture windows and many door styles, drawn in detail.',
    blocks: [
      {
        p: 'Choose a door or window in the Catalog (double-click it), then Building → Door or Window and click on a wall: the rough opening is made to its size, with a header and trim. Windows come as double-hung, single-hung, slider, casement, awning, picture, hopper and skylight in many sizes, with colonial grid versions and white, black and bronze frames. Doors come as flush, six-panel, shaker, glass French, steel and fiberglass entry doors, sliding patio doors, garage doors, bifold closet doors and a barn door.',
      },
      {
        p: 'They are drawn in detail: frame, sashes, glass, grid bars, sill, hardware, door panels, hinges and levers. Select an opening to change its frame colour and which way a door is hinged.',
      },
    ],
  },
  {
    id: 'trusses-joists',
    group: 'Building a house',
    title: 'Trusses and I-joists',
    summary: 'Roof trusses of seven kinds, I-joists and open-web floor trusses.',
    blocks: [
      {
        p: 'Select a roof and set Framing → System to Trusses. Choose fink (the W), king post, queen post, howe, scissor (a vaulted ceiling), attic (a room in the roof) or, on a shed roof, mono trusses. They are placed at the spacing you set (24 inches is usual), counted by span with the hurricane ties and lateral bracing, and drawn from their chords and webs. Trusses are engineered by the manufacturer: Problems reminds you to send them the plan and loads. Hip roofs keep their rafters.',
      },
      {
        p: 'For floors, set the joist item to an I-joist (9-1/2 to 18 inch, drawn as a real I with a thin web) or an open-web floor truss (12 to 20 inch, drawn with chords and webs). Both are counted by length like any joist, and the framing, hangers and subfloor follow.',
      },
      { example: 'house-with-roof', label: 'See trusses and floor framing' },
    ],
  },
  {
    id: 'components-groups',
    group: 'Building a house',
    title: 'Groups and components',
    summary: 'Treat several parts as one, or make a part you can insert again.',
    blocks: [
      {
        list: [
          'Group: select parts and press Ctrl+G. They move and select together.',
          'Component: in the Project tab, Components, select parts, type a name and Save. Insert places another copy wherever you click. Edit changes every copy at once.',
        ],
      },
    ],
  },

  // ───────────────────────────── The site ─────────────────────────────
  {
    id: 'site-boundary',
    group: 'The site',
    title: 'Property boundary and survey',
    summary: 'Enter the lot from its survey calls, with setbacks.',
    blocks: [
      {
        steps: [
          "Open the Site tab. Under Property boundary type one call per line, like N12-30-15E 125.40' or CURVE R=100' L=50' RIGHT.",
          'The closure error shows as you type. Click Draw boundary to make the lot.',
          'Under Setbacks give a distance for each edge. The buildable area appears in green, and the Problems panel warns about anything outside it.',
        ],
      },
      { example: 'lot-and-trees', label: 'See a lot with setbacks' },
    ],
  },
  {
    id: 'site-terrain',
    group: 'The site',
    title: 'Terrain and contours',
    summary: 'Flat, a plane slope, or a surveyed surface from spot elevations.',
    blocks: [
      {
        steps: [
          'Site tab → Terrain. Choose Flat, a 5% slope, or "Spot elevations".',
          'For a surveyed surface, paste survey points (x, y, z on a line) or use the Spot elevations tool to click a place and type its height.',
          'Contours draw every 250 mm to 2 m, or off, under View.',
        ],
      },
      {
        p: 'Things on the site stand on the terrain: trees, footings and stairs at the ground under them, and slabs, patios, lawns and paths laid along the slope. Decks, fences and retaining walls follow it as they are built.',
      },
      { tryTool: 'spot', label: 'Try it: spot elevations' },
      { example: 'masonry-and-retaining', label: 'See walls on a slope' },
    ],
  },
  {
    id: 'site-grading',
    group: 'The site',
    title: 'Grading pad and cut and fill',
    summary: 'Level a pad for the house and see how much soil moves.',
    blocks: [
      {
        p: 'A grading pad is a level area at a chosen elevation. It buys the fill it needs and reports the cut to haul away in Problems. Use it under a house or a slab on a slope.',
      },
      { example: 'lot-and-trees', label: 'See a grading pad' },
    ],
  },
  {
    id: 'site-sun',
    group: 'The site',
    title: 'Sun and shadows',
    summary: 'Light the model from the right direction for a date and time.',
    blocks: [
      {
        p: 'Set the lot’s latitude and longitude and the true-north angle in the Site tab, then turn on Sun and choose a date and hour. The model is lit from where the sun is, and the Realistic look draws shadows.',
      },
    ],
  },
  {
    id: 'site-underlays',
    group: 'The site',
    title: 'Underlays: plats, plans and photos',
    summary: 'Trace over a DXF, PDF or picture, and calibrate it to scale.',
    blocks: [
      {
        steps: [
          'Site tab → Underlay → choose a DXF (a surveyor’s drawing), a PDF, or a PNG or JPEG.',
          'A DXF comes in at true size. A PDF is drawn to a picture of its first page. A picture comes in about 30 m wide: use the Opacity slider, then Calibrate.',
          "Calibrate: click two places on the picture whose real distance you know (a property line), then type the distance, like 100'. The picture is rescaled about the first point.",
        ],
      },
      {
        tip: 'Calibrate is one undo step. Remove deletes the underlay and its file from the project.',
      },
    ],
  },
  {
    id: 'site-ifc',
    group: 'The site',
    title: 'Importing an IFC model',
    summary: 'Bring walls and slabs in from another program.',
    blocks: [
      {
        p: 'Site tab → Import IFC. Walls become straight massing walls and slabs become outlines with their thickness, all on the site at the height they have in the model. Everything else is counted and left out. Use them to build on or trace over.',
      },
    ],
  },

  // ───────────────────────────── Looks and finishes ─────────────────────────────
  {
    id: 'finishes',
    group: 'Looks and finishes',
    title: 'Paint, flooring, tile and baseboard',
    summary: 'Finishes go on the faces of walls, floors and ceilings.',
    blocks: [
      {
        steps: [
          'Select a wall, floor or ceiling. In Properties, open Surfaces.',
          'Choose Paint, Flooring, Tile or Baseboard for a surface and set the product, coats and colour.',
          'The Material List counts gallons of paint (and primer), boxes of flooring, tile and grout, and lengths of trim, with waste.',
        ],
      },
      { example: 'room-with-finishes', label: 'See a room with finishes' },
    ],
  },
  {
    id: 'realistic',
    group: 'Looks and finishes',
    title: 'The Realistic look',
    summary: 'Textures and shadows on the 3D view.',
    blocks: [
      {
        p: 'Click the "Shaded" button in the corner of the 3D view to switch to Realistic: wood grain, brick, drywall and other textures drawn on the surfaces, with shadows from the sun. It is only how the view looks; nothing in the project changes.',
      },
    ],
  },
  {
    id: 'masonry-wall-details',
    group: 'Building a house',
    title: 'Block walls: size, rebar, footing and fill',
    summary: 'Choose the block, stand rebar up from a footing into the cores, and fill them.',
    blocks: [
      {
        p: 'A new masonry wall starts as the usual block wall: 8 inch block, a #4 bar every 32 inches in the cores (the cores with a bar are grouted), on a 16 by 8 inch footing. Select the wall and use "Block, rebar and footing" in Properties to change any of it.',
      },
      {
        steps: [
          'Block: 4, 6, 8, 10 or 12 inch concrete block, or a brick. Each block size has its own half blocks, so the ends of a run are not cut from whole ones. Lintel and bond-beam blocks are 8 inch only.',
          'Rebar in the cores: bar size (#3 to #6) and how far apart the bars are (16 to 48 inches). Each bar is moved to the middle of a core and goes down into the footing, 3 inches above its bottom, and up to the top of the wall.',
          'Fill with concrete: nothing, the cores that have a bar, or every core. The fill is counted as grout on the material list.',
          'Footing under the wall: width, depth and the bars that run along it. Turn it off if the wall stands on a slab or a foundation you drew separately; then the bars go down a set distance instead.',
        ],
      },
      {
        tip: 'The blocks are solid boxes in the picture, so to look at the rebar, select the wall (the bars show in the outline) or hide the wall’s masonry layer from the Layers tab.',
      },
    ],
  },
  {
    id: 'wall-detail',
    group: 'Building a house',
    title: 'Digging into a wall: layers, boxes, tape and screws',
    summary:
      'Strip a wall back layer by layer, see every sheet and screw, and put boxes beside studs.',
    blocks: [
      {
        steps: [
          'Select a wall. In Properties, "Inside this object" lists its layers: framing, openings, the sheathing, insulation, drywall, tape and joint compound. Untick a layer to hide it, press "only" to see just that layer, "Show all layers" to bring them back. This changes only what you see, not the project.',
          'Every sheet of OSB and drywall is drawn on its own, with a seam where two meet. "Draw screws and nails" shows the fasteners for this wall.',
          '"Tape and joint compound" draws paper tape over each seam, compound over the tape (hide the compound layer to see the tape under it) and a spot of compound over every screw head. They are also counted on the material list.',
        ],
      },
      {
        steps: [
          'Electrical > "Outlet or switch box", then click the face of a wall. The box goes beside the nearest stud, against its side, with its front flush with the drywall, and the drywall is cut for it. Hold Alt to put it exactly where you click.',
          'The height lands on a standard one when you are near it: 16 or 18 inches for a receptacle, 44 for a counter, 48 for a switch. Change the box (1, 2, 3 or 4 gang new work, 1 or 2 gang old work, low-voltage bracket, weatherproof), the height or the side in Properties; the boxes are drawn as they are: a gray plastic shell open at the front, with the screw posts for the devices, the cable knockouts and the nail into the stud; "Move beside the nearest stud" puts it back after you slide it.',
        ],
      },
      {
        steps: [
          'In Properties choose what goes in each gang of a box: a receptacle (15 or 20 A), a GFCI, a switch, a 3-way, a dimmer or nothing; the colour and style (flat rocker or toggle), and the cover plate. A 20 A receptacle has the T-shaped slot.',
          'Wire a panel to a box with the Electrical cable tool, and set the cable and the breaker on the cable that leaves the panel. Cables are shown in the jacket colour that goes with the size: 14 AWG white (15 A), 12 yellow (20 A), 10 orange (30 A), 8 and 6 black.',
          'Problems tells you when it is wrong. A 15 A receptacle on a 20 A breaker, or cable that cannot carry the breaker (14 AWG on 20 A), is an error. A 20 A receptacle on a 15 A circuit, or heavier cable than needed, is only information: it is safe.',
        ],
      },
      {
        tip: 'Ceiling boxes and recessed lights that snap to the ceiling drywall and joists are next; for now a ceiling light is placed as a part.',
      },
    ],
  },
  {
    id: 'ceiling-lights',
    group: 'Building a house',
    title: 'Ceiling lights and the switches that control them',
    summary:
      'Lights on boxes or recessed, snapped to joists and drywall, and wired to their switches.',
    blocks: [
      {
        steps: [
          'Electrical > "Ceiling light (on a box)", then click the underside of a ceiling. The octagon box goes against the side of the nearest joist (the joists are read from the floor or trusses above) and the drywall is cut for it. Pick the kind in the Catalog first, or change it in Properties: flush, pendant, chandelier or ceiling fan (a fan gets a fan-rated box).',
          'Electrical > "Recessed light (no box)" puts a 6 inch light, or a slim 4 inch one, straight into the drywall: it has no box and a round hole is cut for it. If you click on a joist it moves into the bay beside it. Hold Alt to put either exactly where you click.',
          'A see-through ghost shows where each will land. After placing, Properties has the kind, the colour and what switches it.',
        ],
      },
      {
        steps: [
          'To wire a switch to a light, select the switch box and the light (Ctrl-click) and press "Wire this switch to the light" in Properties. The cable is made in the size the switch’s circuit needs: 14/2 white on 15 A, 12/2 yellow on 20 A, 10/2 orange on 30 A.',
          'Problems says when a light has no switch (information), a switch controls nothing (information), a 3-way switch has no partner (warning), or two 3-way switches are joined by 2-conductor cable (error: they need 14/3 or 12/3).',
        ],
      },
    ],
  },
  {
    id: 'network-racks',
    group: 'Building a house',
    title: 'Network racks and access points',
    summary: 'Server racks with switches, gateways and patch panels, and ceiling access points.',
    blocks: [
      {
        steps: [
          'Electrical > "Equipment rack", then click the floor. Properties has the rack (42U cabinet, 25U open frame, 12U or 9U wall rack), a glass door and side panels for the cabinet, and a list of gear.',
          'Pick gear from "Add gear" (Dream Machine, 48 port switches, patch panels, UPS, PDU, servers, shelves, blanks) and it goes in the lowest free unit. Change the unit number to move it; the map shows which units are used.',
          'Problems warns when two things share a unit, when gear is above the top, or when a server is deeper than a wall rack. Gear sizes are approximate: check the maker’s sheet before buying a rack.',
          'Problems adds up the power the ceiling access points draw against the PoE switches in your racks (and their ports). Access points are ceiling lights: choose the UniFi U6 Pro or U6 Lite in the Catalog, then use "Recessed light (no box)". It hangs from the ceiling with only a small cable hole.',
        ],
      },
    ],
  },
  {
    id: 'bay-fit',
    group: 'Building a house',
    title: 'Insulation, blocking and draft stops that snap into bays',
    summary: 'Pieces that fit between two studs or two joists, cut to the bay you point at.',
    blocks: [
      {
        steps: [
          'In the Catalog search "Rockwool", "fiberglass batt", "foam board", "blocking", "draft stop" or "baffle" and choose a piece whose name says it is cut to a bay (these are the ones that snap).',
          'Choose the piece, then move over a framed wall or a floor, ceiling or roof with joists. The outline shows the bay it would fill. Click to place it. A batt fills the bay between two studs (or two joists) and is as thick as the batt, squeezed to the depth of the cavity when that is less; it sits against the face you point at.',
          'Blocking is cut to the width of the bay at the height of your pointer in a wall (fire blocking, laid flat) or stood on edge across a joist bay (bridging). A draft stop stands across a joist bay, as deep as the joists.',
          'Hold Alt to place a piece freely instead of snapping it. Each piece is on the cut list, cut from the stock batt, board or sheet.',
        ],
      },
      {
        p: 'Rockwool Comfortbatt (R-15, R-23, R-30), Safe’n’Sound and ComfortBoard are in the Catalog both as a wall layer (Properties > Layers > Insulation, drawn between every pair of studs) and as pieces to fit by hand. R-values and prices are typical, so check the bag.',
      },
    ],
  },
  {
    id: 'enclosures',
    group: 'Building a house',
    title: 'Animal enclosures',
    summary: 'Reptile cabinets, aquariums, cages and stands from the Catalog.',
    blocks: [
      {
        steps: [
          'Search the Catalog for "reptile", "aquarium", "cage" or "crate" and place one like any furniture. The standard 4 x 2 x 2 ft reptile enclosure is 48 x 24 x 24 in; there are also 36 x 18 x 18, 48 x 24 x 18, 72 x 24 x 24 and 96 x 24 x 24.',
          'Reptile cabinets have two sliding glass doors, vent slots and a light bar. Put them on an enclosure stand (two or three shelves) to stack them up a wall of a reptile room; each is counted in the material list. A reptile cabinet comes with a rock-look background panel, a hide and a water dish drawn inside.',
        ],
      },
    ],
  },
  {
    id: 'closets',
    group: 'Building a house',
    title: 'Open doorways and closets',
    summary: 'A wide opening with no door, and a closet with a rod and shelves behind it.',
    blocks: [
      {
        steps: [
          'Doors and windows > "Open doorway (cased opening)", then click a wall. It is a 6 ft wide opening framed to the floor with a header and casing, and no door. Change its width and height in Properties (a wide opening gets a header warning if the header is too small).',
          '"Closet shelves and rod" then click the wall where the closet is. It goes on the side you click, 6 ft wide and 2 ft deep: set width, depth, rod height (or double hang), the top shelf, extra shelves and wire or wood shelving in Properties. Rods and shelves are counted in the stock lengths (48, 72, 96 in).',
          'Set the shelving to "builtin" for a built-in closet: side panels, a back and fixed shelves of 3/4 in plywood from the floor to the top shelf, with the rod between the sides. Each panel is counted and goes on the cut list. It has a toe kick (set it to 0 for none), and you can add up to five 8 in drawers at the left and up to four doors beside them. Slides, hinges and pulls are counted for each. Up to three towers (full-depth shelf stacks with their own dividers and tops, 14 in wide and 84 in tall unless you change them) stand at the right end.',
          'Problems warns when a closet is too shallow for hangers or the shelf is too close to the rod.',
        ],
      },
    ],
  },
  {
    id: 'stretch-and-lights',
    group: 'Selecting and changing',
    title: 'Stretching walls, light grids and breakers',
    summary: 'Move one end of a wall, lay out recessed lights, and choose breaker protection.',
    blocks: [
      {
        steps: [
          'Select one wall and choose Modify > "Stretch wall end". Click near the end you want to move, then click where it goes (or type a point). The other end stays; the wall changes length and angle, and its corners are joined again.',
          'Select a ceiling and press "Lay out recessed lights" in Properties: lights 4, 5 or 6 ft apart, centred, at least half the spacing from the walls and in the bay beside any joist.',
          'A ceiling under a sloped roof: select it and set the pitch (rise in 12) and the direction it rises in Properties. Its drywall, lights and the recessed grid tilt with it, and a roof’s rafters are read as the framing to keep lights off.',
          'On a cable from the panel, Properties has "Breaker protection": standard, arc-fault or ground-fault. Problems suggests arc-fault on ordinary circuits (information), and a ground-fault breaker covers wet receptacles on its circuit.',
          'A switch wired from its light (a switch loop) needs 3-conductor cable so the box has a neutral; a box with two switches wants a cable leaving for each.',
          'To wire a 3-way (or 4-way) set, Ctrl-click the switch boxes in order from the feed to the light, add the light, and press "Wire these as a 3-way set": 3-conductor cable goes between the switches and 2-conductor to the light. A 4-way switch goes between the two 3-way switches, never at an end. A weatherproof box outside gets an in-use cover with a clear bubble. A ceiling fan must be fixed to a joist or a brace.',
        ],
      },
    ],
  },
  {
    id: 'whats-missing',
    group: 'Checking the design',
    title: 'What is still missing',
    summary: 'Problems lists the steps a house still needs, not only what is wrong.',
    blocks: [
      {
        steps: [
          'Plumbing, stairs and the site are in the list too: a water heater, pipes to the fixtures, stairs between floors, and a silt fence while you build. Open the Problems tab. Besides errors and warnings, items in blue say what is not there yet: a foundation, house wrap, siding, insulation, drywall, a roof, gutters, a door, windows, a main panel, paint, floor finishes.',
          'Each says how many walls it applies to, once for the whole project, and what to add. Click it to select the first one. Nothing is wrong with a house that is half drawn: use the list as the next steps.',
        ],
      },
    ],
  },
  {
    id: 'move-3d',
    group: 'Selecting and changing',
    title: 'Moving things in 3D',
    summary: 'Move and copy walls, boxes and parts in any direction, including up.',
    blocks: [
      {
        steps: [
          'Select what to move (parts, or walls, slabs, openings, boxes: anything in the Project tab) and choose Move (or Copy to leave the original).',
          'Click a base point, then click where it goes. It follows snaps in 3D, so snapping to the top of a wall lifts it there.',
          'Press X, Y or Z to hold the move to that axis (Z is up and down). With an axis held, the height of the mouse sets how far; press the key again to let go.',
          'Or type: a distance moves it along the held axis (or toward the cursor), @x,y,z moves it by that much (z is up), and x,y,z puts it exactly there.',
        ],
      },
      {
        p: 'With nothing else active, a selected part or assembly shows three arrows (x, y and z). Drag an arrow to slide the selection along that axis in half-inch steps; it moves when you let go, as one undo step. Shift-click and Ctrl-click still add to the selection, even over an arrow.',
      },
      {
        p: 'An opening or a box on a wall slides along the wall and up or down it; how far it stands out of the wall is the wall’s own business. Move a wall and what is built on it goes with it. Walls you move are joined to their neighbours again (corners and tees follow).',
      },
      {
        p: 'Rotate, Array, Polar array and Layout also take walls, slabs and other assemblies: they turn or repeat about the same point. Mirror is for parts only. An opening or box on a wall slides along it and is not turned on its own.',
      },
    ],
  },
  {
    id: 'render-view',
    group: 'Looks and finishes',
    title: 'The Render tab',
    summary: 'See the model on its own, lit the way you choose, and save a picture.',
    blocks: [
      {
        p: 'The Render tab (Ctrl+3) shows the model with no grid, guides, outlines or tools: just the building, the sky, the sun and the shadows. Orbit and zoom as in the 3D view.',
      },
      {
        steps: [
          'Start from a preset: Sunny day, Golden hour, Overcast, Dusk or Studio.',
          'Aim the sun with Sun heading (the compass direction it shines from) and Sun height; set how strong it is, how much sky light there is, and the exposure.',
          'Change the sky colours, turn shadows on or off, and show or hide the site’s ground. A flat ground disc is there for studio looks, but it hides anything dug below ground (a pool), so leave it off for those.',
          'Save picture writes a PNG of what you see. Hide the settings with the button in the corner to see the whole view.',
        ],
      },
      {
        p: 'Your choices are remembered on this computer. They are not part of the project file.',
      },
    ],
  },
  {
    id: 'layers',
    group: 'Looks and finishes',
    title: 'Layers and visibility',
    summary: 'Hide whole groups of things.',
    blocks: [
      {
        p: 'In the Layers tab, add a layer and give things to it from Properties. Hiding or locking a layer hides or locks everything on it. Things with no layer are always shown.',
      },
    ],
  },

  // ───────────────────────────── Lists and prices ─────────────────────────────
  {
    id: 'material-list',
    group: 'Lists and prices',
    title: 'The Material List',
    summary: 'Everything to buy, with quantities and prices.',
    blocks: [
      {
        list: [
          'Open it from the bottom drawer (Ctrl+J). Choose a Scope: the whole project, a level, selected things, a phase, or a saved scope.',
          'Group by category, department, assembly or phase. The Filter box finds an item.',
          'Waste is added for each material; change it per line. Pick another Variant (a different package size) to see the price change.',
          'Export CSV, JSON or PDF, or send the list to your phone.',
        ],
      },
      { example: 'deck-stairs-railing', label: 'Open an example and look at its list' },
    ],
  },
  {
    id: 'cut-list',
    group: 'Lists and prices',
    title: 'The Cut List',
    summary: 'How to cut boards and sheets from stock with the least waste.',
    blocks: [
      {
        p: 'The Cut List shows each board of stock with the pieces to cut from it, the kerf, and what is left over, and nests sheets on full sheets. Click a piece to select the part in the model.',
      },
    ],
  },
  {
    id: 'prices',
    group: 'Lists and prices',
    title: 'Prices and the catalog',
    summary: 'Set your local prices, search materials, favourites.',
    blocks: [
      {
        list: [
          'Catalog tab: search by name, narrow by category, click a star to make a favourite.',
          'Click an item to see its sizes and variants. Type a price in the "This project" column to override it for this project only; clear it to go back to the built-in price.',
          'Built-in prices are placeholders: put in what your store charges.',
        ],
      },
    ],
  },
  {
    id: 'phone',
    group: 'Lists and prices',
    title: 'Shopping list on your phone',
    summary: 'Send the list to the phone app and tick items off in the store.',
    blocks: [
      {
        p: 'Sign in once: in the Material List choose Send to phone and use your email and password. From then on, with "Keep my phone up to date automatically" ticked (it is by default), every project you open sends its Whole project list and each saved list to the phone a few seconds after the list changes, grouped under the project’s name. You never need to press Send again. Items you tick off on the phone show on the computer (press Refresh), and the list works offline in the store.',
      },
      {
        p: 'Only lists that changed are sent, and a list you already ticked items off keeps them. A project is sent when it is open on the computer, so open a project once to get its lists on the phone. Untick the box to go back to sending by hand.',
      },
    ],
  },

  // ───────────────────────────── Drawings ─────────────────────────────
  {
    id: 'views-sheets',
    group: 'Drawings',
    title: 'Plans, elevations, sections and sheets',
    summary: 'Make drawings to scale and lay them out on a sheet.',
    blocks: [
      {
        steps: [
          'Views tab: add a plan for the current level, an elevation (north, south, east or west) or a section.',
          'Add a sheet from your views: they are placed at scale (1/4" = 1\' is typical) with a title block.',
          'Export the view or the sheet as PDF (true size) or DXF.',
        ],
      },
      {
        p: 'Drafting tools (Line, Region, Note) draw on the active level. Auto-dimension adds dimension chains to a plan; dimensions follow the model when it changes.',
      },
      { example: 'drawings-and-sheets', label: 'See views and a sheet' },
    ],
  },

  // ───────────────────────────── Remodels ─────────────────────────────
  {
    id: 'phases',
    group: 'Remodels',
    title: 'Existing, demolition and new work',
    summary: 'Model what is there, what comes out, and what is new.',
    blocks: [
      {
        steps: [
          'Project tab → Phases. "Existing" is what stands now; "New Construction" is what you are adding. Choose which phase you are working in.',
          'Draw the existing building in the Existing phase. Switch to New Construction and draw the new work.',
          'To take something out, select it and press Demolish selection. It is drawn as coming out, and listed for removal rather than purchase.',
          '"Show" chooses the view: Complete, Existing plus demolition, New only, or All phases.',
        ],
      },
      {
        tip: 'Existing things are locked against accidental edits. Tick "Edit existing construction" to change them on purpose.',
      },
      { example: 'remodel-phases-options', label: 'Open the remodel example' },
    ],
  },
  {
    id: 'options',
    group: 'Remodels',
    title: 'Design options',
    summary: 'Compare two ways of doing something.',
    blocks: [
      {
        steps: [
          'Project tab → Design options → add a set (for example "Back deck") with two or more options.',
          'Select things and assign them to an option. Only the chosen option is drawn and counted.',
          'Choose the option to see in the panel. The compare dialog shows the difference in the material list and the cost between them.',
        ],
      },
      { example: 'remodel-phases-options', label: 'Open the example with two options' },
    ],
  },

  // ───────────────────────────── Files ─────────────────────────────
  {
    id: 'files',
    group: 'Files',
    title: 'Saving, opening and recovering',
    summary: '.hcad files, autosave, and double-clicking a project.',
    blocks: [
      {
        list: [
          'File → Save (Ctrl+S) and Save As keep your project in one .hcad file, with the underlays inside it. Saving keeps the last version as a .bak copy.',
          'File → Open (Ctrl+O) and Open Recent. In the desktop app you can also double-click a .hcad file.',
          'HomeCAD keeps recovery copies as you work. If it closes with unsaved work, it offers to bring it back next time. If you pick Not now, File → Recover Unsaved Work brings the offer back; discarding asks twice.',
          'File → Export 3D model (GLB) and Export selection (STL) write models for other programs. The material lists export from their panel.',
        ],
      },
    ],
  },
  {
    id: 'updates',
    group: 'Files',
    title: 'Updates',
    summary: 'Check for a newer version.',
    blocks: [
      {
        p: 'Help → Check for Updates asks GitHub for the latest release and, if there is a newer one, opens its download page. Nothing is installed for you: download it and install it over the old one; your projects are not touched. You can also tick "Look for updates when HomeCAD starts".',
      },
    ],
  },

  // ───────────────────────────── Help ─────────────────────────────
  {
    id: 'examples',
    group: 'Help',
    title: 'Example projects',
    summary: 'Ready-made projects for each part of the program.',
    blocks: [
      {
        p: 'These open as new projects. Look around, change things, and press Ctrl+Z: nothing is saved to the example unless you choose Save As.',
      },
    ],
  },
  {
    id: 'troubleshooting',
    group: 'Help',
    title: 'When something looks wrong',
    summary: 'Common questions.',
    blocks: [
      { h: 'I cannot see what I drew' },
      {
        p: 'Press F to frame everything. Check the Layers tab and the phase “Show” setting; a hidden layer or the wrong phase view hides things. On the Plan tab, things above the cut plane are not drawn.',
      },
      { h: 'A wall or floor is below the ground' },
      {
        p: 'Things on a level are placed at the level’s height. Check the level’s elevation (Project tab, Levels) against the terrain; a house on a hillside usually needs its main floor raised to the ground there.',
      },
      { h: 'A drawing tool does nothing' },
      {
        p: 'The toolbar shows what the tool wants next. Escape steps back, and Select (V) leaves the tool. Typing a digit with the 3D view focused starts the command line.',
      },
      { h: 'The Problems tab has warnings' },
      {
        p: 'Click one to select what it is about. Warnings are advice (a barrier fence, a span over the table); errors mean something could not be built.',
      },
      { h: 'I lost work' },
      {
        p: 'Reopen HomeCAD: unsaved work is offered back. Saved projects also keep the previous version in a .bak file beside them.',
      },
    ],
  },
  {
    id: 'about',
    group: 'Help',
    title: 'About HomeCAD',
    summary: 'Version and where things live.',
    blocks: [
      {
        p: 'HomeCAD is a personal home design tool. Projects are local .hcad files; nothing leaves your computer unless you choose to send a shopping list to your phone. Source and releases: github.com/PrestonSC/HomeCAD.',
      },
    ],
  },
];

/** The text of a block, for searching. */
export function blockText(b: Block): string {
  if ('p' in b) return b.p;
  if ('h' in b) return b.h;
  if ('tip' in b) return b.tip;
  if ('steps' in b) return b.steps.join(' ');
  if ('list' in b) return b.list.join(' ');
  return b.label;
}

export const topicText = (t: Topic): string =>
  `${t.title} ${t.summary} ${t.blocks.map(blockText).join(' ')}`;
