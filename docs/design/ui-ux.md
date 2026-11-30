# Desktop UI/UX

## 1. Layout
```
┌───────────────────────────────────────────────────────────────────────────────┐
│ Menu / Title bar  ·  Phase: [New 1 ▾]  Option: [Deck: Composite ▾]  ☁ Publish  │
├──────────┬──────────────────────────────────────────────────────┬─────────────┤
│ Left     │                                                      │ Right       │
│ sidebar  │        Viewport (3D) │ Plan (2D) │ split views       │ Properties  │
│ tabs:    │        tabs per open view, drag to split             │ (contextual │
│ ▸ Project│                                                      │  form from  │
│   tree   │                                                      │  zod meta)  │
│ ▸ Catalog│                                                      │ ─────────── │
│ ▸ Layers │                                                      │ Diagnostics │
│ ▸ Views  │                                                      │ for select. │
├──────────┴──────────────────────────────────────────────────────┴─────────────┤
│ Tool palette (contextual) · Command line / numeric entry · Snap toggles · Units│
├───────────────────────────────────────────────────────────────────────────────┤
│ Bottom drawer (collapsible): Material List · Cut List · Problems · History     │
└───────────────────────────────────────────────────────────────────────────────┘
```

## 2. Tools (each one a state machine in `apps/desktop/src/tools/`)
| Group | Tools |
|---|---|
| Select | Select (click/box/lasso), Drill-in (Tab), Select Similar (same catalog item / type) |
| Edit | Move, Rotate, Copy, Array, Mirror, Align, Delete, Explode, Suppress Part, Replace Material, Demolish |
| Draw (2D) | Line, Polyline, Arc, Rectangle, Polygon, Circle, Offset, Trim/Extend: used by assembly tools for outlines/paths |
| Site | Boundary, Metes & Bounds editor, Spot Elevation, Contour, Grading Pad, Yard Zone, Tree, Path |
| Build | Wall, Opening (Door/Window), Floor, Slab, Roof, Stair, Foundation, Ceiling |
| Outdoor | Deck, Railing, Patio, Fence, Masonry Wall, Retaining Wall, Pool |
| Parts | Place Part (catalog), Cut/Miter/Bevel/Notch/Hole, Trim to Face, Layout on Center |
| Finish | Paint, Flooring, Tile, Trim Run, Siding (as wall layer), Apply Finish to Face |
| Annotate | Dimension (linear/aligned/angular/radial), Auto-dimension, Text, Leader, Tag, Section, Elevation marker |
| Measure | Distance, Area, Volume, Angle |

**The tool contract:** `onEnter`, `onPointer(ev, snap)`, `onKey`, `onNumericEntry(value)`, `preview(): PreviewGeometry`, `commit(): Command[]`, `onExit`.
Tools never mutate the document. They emit commands on commit and render previews through a transient preview layer.

## 3. Input and precision
- **Numeric entry:** while a tool is active, typing goes to the command line. It accepts `12'6"`, `12' 6-1/2"`, `150.5"`, `3.2m`, `450mm`,
  arithmetic (`8' - 3/4"`), and relative coordinates (`@3',4'`). Parsing lives in `packages/units`.
- **Snapping:** toggles for endpoint, midpoint, center, face, edge, grid, perpendicular, parallel, extension, and layout marks.
  Hold Shift to lock the axis, Ctrl/Cmd to disable snapping temporarily.
- **Working plane:** defaults to the active level floor. Click a face to set the working plane to it (handy for placing parts on a deck surface).

## 4. Navigation
- Orbit: middle-drag or Alt+left. Pan: Shift+middle. Zoom: wheel, toward the cursor. A view cube with standard views. "Zoom to selection" (F). Walk mode (C).
- 2D plan: pan and zoom only. Same tools, constrained to the working plane.

## 5. Keyboard shortcuts (defaults; remappable)
`V` select · `M` move · `R` rotate · `C` copy · `W` wall · `D` door · `N` window · `K` deck · `P` place part · `T` text ·
`Shift+D` dimension · `Del` delete · `Tab` drill in/out · `Esc` cancel · `Ctrl/Cmd+Z / Shift+Z` undo/redo · `Ctrl/Cmd+S` save ·
`1–6` standard views (`1` Top, `2` Front, `3` Right, `4` Back, `5` Left, `6` Bottom, `0` Isometric) · `F` frame selection · `H` hide · `Alt+H` unhide all · `X` section box · `L` toggle layers panel.

## 6. Properties panel
Generated from the assembly's zod param schema plus UI metadata (`.describe()` + `meta({ ui: { widget: 'length' | 'catalogPicker' | 'angle' | ... } })`).
Length fields use the units input. Catalog pickers filter by `category` and `kind`. When a generated part is selected, the panel shows
its role key, its catalog item, its dims (read-only unless overridden), and the override controls: Suppress, Replace, Move, Edit Dims, Reset Override.

## 7. Onboarding and templates
- New Project wizard: units, address (optional, for location), "Start from: Blank / Lot only / Simple house template."
- Templates: `examples/` projects double as templates (deck on a simple house, shed, basement finish).
- An interactive tutorial (C): "Build your first deck" guided steps.

## 8. The shell as built (P2-03)

`apps/desktop/src/shell` and `src/app`. The window follows the layout in §1; the contents of each panel arrive in their own tasks (placeholders until then).

- **Panels:** left sidebar (Project, Catalog, Layers, Views), the viewport area (3D and Plan tabs), a properties panel on the right and a bottom drawer (Material List, Cut List, Problems, History) that starts folded. Each can be dragged, resized from the keyboard (arrows, Shift for bigger steps, Home/End, Enter to fold, double-click to reset), folded, and chosen with tabs (arrow keys move between tabs). Sizes have limits, and when the window is small the sidebars shrink before the viewport is squeezed below 360 × 260 px. The saved sizes are never changed by that, so enlarging the window restores the layout.
- **Layout is remembered:** sizes, folded panels and tabs are saved to `layout.json` in the app data folder (debounced, and flushed when the window is hidden). A missing or damaged file means the default layout.
- **Menus:** File, Edit and View, defined once as data (`actions.ts`, `menu-model.ts`: titles that follow state, such as "Undo Rename project", enabled states, grouping, shortcuts). The desktop app shows them as the **native menu** (updated in place when labels or enabled states change, rebuilt when shortcuts change), the browser build as an **in-app menu bar** with full keyboard support (arrows, Home/End, Enter, Escape, hover to switch). The native menu includes the standard Cut/Copy/Paste/Select All, which text fields need on macOS, and the application menu on macOS.
- **Shortcuts:** one engine for everything (`shortcuts.ts`). `Mod` is Cmd on macOS and Ctrl elsewhere. Plain-key shortcuts and undo/redo are ignored while you type in a text field. Where the native menu owns a shortcut, the page does not handle it a second time, but extra bindings (like `Ctrl+Y` for redo) still work.
- **Unsaved changes:** the title shows `●` and New/Open ask before discarding. "Unsaved" means the history position differs from where it was saved, so undoing back to the saved state makes the project clean again. The browser build warns before the tab is closed with unsaved work.
- **Everything the UI does to the document goes through the command bus**; selecting and resizing are UI state and never enter undo history.

### `keybindings.json`
Optional file in the app data folder (the same folder as `layout.json`):

| OS | Folder |
|---|---|
| macOS | `~/Library/Application Support/dev.homecad.desktop/` |
| Windows | `%APPDATA%\dev.homecad.desktop\` |
| Linux | `~/.local/share/dev.homecad.desktop/` |

```json
{
  "view.toggleLeft": "Mod+Alt+L",
  "edit.redo": ["Mod+Shift+Z", "Mod+Y"],
  "edit.renameProject": null
}
```
A value replaces *all* default shortcuts of that action: a string, a list of strings, or `null` to remove it. Shortcuts are modifiers joined with `+` (`Mod`, `Ctrl`, `Alt`, `Shift`, `Meta`) and one key (`S`, `F2`, `Escape`, `Up`, `Space`, `/`, …), case-insensitive. Changes apply when the app starts. Mistakes never stop the app: unknown actions, invalid shortcuts and clashes (the shortcut stays with the action that had it first) are listed in the status bar's "keybindings.json problems" notice, and everything else still works.

| Action id | Default | Action id | Default |
|---|---|---|---|
| `file.new` | `Mod+N` | `view.toggleLeft` | `Mod+B` |
| `file.open` | `Mod+O` | `view.toggleRight` | `Mod+Alt+B` |
| `file.save` | `Mod+S` | `view.toggleBottom` | `Mod+J` |
| `file.saveAs` | `Mod+Shift+S` | `view.show3d` | `Mod+1` |
| `edit.undo` | `Mod+Z` | `view.showPlan` | `Mod+2` |
| `edit.redo` | `Mod+Shift+Z`, `Mod+Y` | `view.resetLayout` | (none) |
| `edit.renameProject` | `F2` | `view.camera.frame` | `F` |
| `view.camera.top` … `.iso` | `1` `2` `3` `4` `5` `6` `0` | `view.camera.projection` | `O` |

Tool shortcuts from §5 (`V`, `M`, `W`…) are added to this list when the tools exist.

Known limits: the native menu is only exercised against the real app on Linux in CI (macOS and Windows need a manual look); GTK logs a few harmless "no accelerator installed" warnings once, when the menu library registers shortcuts.

## 10. The 3D viewport as built (P2-04)

`apps/desktop/src/viewport`. Plain three.js (ADR-0007). The camera is a **turntable**: a target point, yaw, pitch (clamped at the poles) and distance, Z up, so the model never rolls.

| Input | Does |
|---|---|
| Middle-drag, or Alt + left-drag | Orbit |
| Shift + middle-drag (or Shift + Alt + left) | Pan: the point under the cursor stays under the cursor |
| Wheel / pinch | Zoom toward the cursor (the point under it stays put) |
| Left-drag | Nothing yet: reserved for selection and tools |
| Arrow keys / Shift + arrows / `+` `-` (viewport focused) | Orbit / pan / zoom, for keyboard-only use |
| `1`–`6`, `0` | Top, Front, Right, Back, Left, Bottom, Isometric (animated; instant with reduced motion) |
| `F` | Frame all (frame selection once selection exists) |
| `O` | Toggle perspective / orthographic |
| Click a face of the view cube | Look from that side |
| Click a part | Select it, or the **assembly** it belongs to; Shift-click adds or removes; click empty space (or Escape) clears |
| Tab / Shift+Tab (viewport focused) | From a selected assembly, select the part under the cursor / go back up to its assembly |
| Hover | Amber outline on what a click would select |

- The grid lies on the working plane, shows metric or imperial steps, and picks a spacing so lines stay 8–40 px apart as you zoom; the X and Y axes are coloured. It fades with distance.
- **Picking** is done on the GPU: parts are drawn in id colours (12 bits batch, 20 bits instance) into a 5×5 pixel target around the cursor, which is read back and decoded, so thin boards can be hit a pixel or two off. The cost does not grow with the number of parts beyond drawing them once, and hover picks at most once per frame. The selection outline (blue) and hover outline (amber) are drawn over everything; beyond 4,000 outlined parts the rest are selected but not outlined.
- Rendering happens only when something changed. The camera is kept when you switch to the Plan tab and back.
- **Plain keys and the native menu:** shortcuts without Cmd/Ctrl/Alt (`1`, `F`, `O`) are shown in the menu but are *not* native accelerators, because a native accelerator would eat the key while a text field has focus. The page handles them, and ignores them while you type.
- Tests: pure camera maths and grid spacing are unit and property tested; Playwright drives the real canvas (SwiftShader) and reads the camera from `data-view`, `data-projection`, `data-yaw`, `data-pitch`, `data-distance` and `data-target` on the viewport element.

## 9. Mobile web UI
See `cloud-sync-and-mobile.md` §6.

## 11. Panels, files and the plan as built (P2-07 to P2-09)

- **Project tree** (left, Project tab): Site, then each structure's levels; assemblies sit under the level or site they are built on, with the assemblies they host and the parts they own; loose parts sit under their level or the site; Groups are listed last. A node shows at most 300 children and then "… N more". Arrow keys move, Right and Left expand and collapse, Enter or Space selects (Shift/Ctrl adds). Selecting in the viewport opens the tree to that item.
- **Layers** (left, Layers tab): visibility and lock checkboxes, a count per layer, add and delete. They are commands (`layer.create`, `layer.update`, `layer.delete`), so they are undoable. What is hidden, on a hidden layer, or outside the current phase or option is not drawn or picked.
- **Properties** (right): for one selected part or assembly: name, notes, hidden, locked (built from the schema's field list with UI metadata: a new boolean or string field is one table row), layer, position and rotation (lengths accept `8' 6"`, `3m`, `450mm`, arithmetic, in the project's units), and a part's length. Enter commits and hands the keyboard back, so Ctrl+Z then undoes the document; Escape reverts; bad text is explained and nothing is dispatched.
- **New project** (File ▸ New Project…, `Ctrl+N`): name, units, and a start: Blank, House with one level, Shed. A template is the same commands you would run by hand, applied before the project opens, so it starts clean.
- **Open Recent…** lists recent files. **Recovery:** while there are unsaved changes the app writes a recovery copy every 60 s (`autosaveSeconds` in settings) to the app data folder and keeps it until the work is saved or discarded. After a crash the next start offers *Recover* or *Discard*; recovered work is shown as unsaved. Quitting the desktop app with unsaved changes asks first, and leaves a recovery copy if you quit anyway.
- **Plan tab:** the same viewport in `plan` mode: straight down, orthographic, north up. Drag (middle, or Alt + left) pans, the wheel zooms, nothing orbits and the view keys do nothing. The level picker chooses the floor; everything above 1.2 m over it is cut away (and cannot be picked). The 3D and plan tabs each remember their camera, and share the selection.

## 12. History, problems and the catalog as built (P2-11, P3-06)

- **Undo and redo** buttons sit in the title bar (they name what they would do) next to Edit ▸ Undo/Redo and `Ctrl+Z`. The **History** panel lists every step, oldest first, with the current one marked; click a step to go back or forward to it. Steps you undid stay listed, dimmed, until you make a new change.
- **Problems** lists what is wrong with the project without stopping you: unknown catalog items (warning), dimensions that do not fit the item's kind, parts or assemblies whose owner, level or host is missing, assemblies that host each other, levels without a structure (errors). Click a problem to select the thing; the tab shows the count (`Problems (3)`).
- **Catalog** (left, Catalog tab): type to search (every word must match; the best name match first), narrow by category (counts follow your search), tick ★ only for favourites (kept in `favorites.json` in the app data folder). Click an item for its details and variants. Each variant has a **This project** price box: type a price to override the catalog price for this project only (undoable), clear it to go back. **Use for placing** (or double-click) marks the item the Place Part tool (P3-07) will place.

## 13. Tools as built (P3-04, P3-05, P3-07, P3-08, P3-11)

`apps/desktop/src/tools`. A **tool** is a small state machine (`tool.ts`): it gets pointer input and typed values, says what to do next (`prompt()`), draws a ghost (`preview()`), and when a step is complete returns **commands**. It never touches the document. The `ToolManager` runs the commands as one undo step, owns the working plane, and tells the toolbar what to show. Tools are chosen from the toolbar or the **Tools** menu; plain-key shortcuts work like the view keys (and never become native menu accelerators).

| Tool | Key | How |
|---|---|---|
| Select | `V` | the default; clicking picks things |
| Place Part | `P` | whatever the Catalog has chosen (double-click an item, or "Use for placing"): a **board**: click the start, then the end (or type a length, which goes the way the cursor points); a **sheet**: click two corners or type `width,height`; a **unit**: click. The board lies on the working plane with its thickness up; the tool stays ready for the next one. |
| Place Fastener | | click a face: the chosen screw, nail or bolt is driven in with its head on the surface, square to the face |
| Move / Copy | `M` / `C` | click a base point, then where it goes (or type a distance, or `@x,y`). Copy keeps going until Escape. |
| Rotate | `R` | click the centre, a reference direction, then the new direction (snaps to 15°; Alt for free), or type an angle |
| Mirror | | two points define the mirror line; copies by default, Shift on the second click replaces the original |
| Array | `A` | base point, second point (the step), then how many in all |
| Layout on Center | | the line's start and end, then the spacing: `16"` along 8' gives 7 studs, the first on the first mark |
| Polar array | | the centre, then how many in all |
| Working plane from face | | click a face; tools then draw on it (a deck surface, a wall). **Floor** returns to the level floor. |

- **Snaps** (toolbar ▸ Snaps): endpoint, midpoint, centre, face, edge, grid (100 mm by default), perpendicular, parallel, extension, axis. A green cross marks the snap and a tooltip names it. Hold **Shift** to lock to an axis from the last point, **Ctrl/Cmd** to ignore snaps.
- **Command line** (in the toolbar while a tool wants a value): lengths take everything `packages/units` does (`12' 6-1/2"`, `3.2m`, `450mm`, `8' - 3/4"`; a bare number is inches in an imperial project, millimetres in a metric one), points are `x,y` or `@x,y` (relative to the last point). Typing a digit, `'`, `"`, `@`, `-` or `.` with the viewport focused starts it. Enter applies; a bad entry is explained and nothing happens.
- **What the transform tools act on:** selected *parts* (a click on a part that belongs to an assembly selects the assembly: drill in with Tab first). Assemblies are not moved by these tools yet. Copies are loose parts.
- **Mirror** places the mirrored copy by flipping the part about the middle of its own box, so a board, sheet or brick comes out exactly; parts with off-centre cuts or an unsymmetrical profile are mirrored as if symmetrical.
- **Fasteners on a part** (Properties ▸ Fasteners): rules like "2 per joint", "1 per inch", "40 per sq ft", "12 in all", each with a catalog fastener; the material list (P4) counts them with the placed ones.

## 14. Cuts, groups and components as built (P3-09, P3-10)

- **Cut tools** (toolbar and Tools menu), each a click on a part then a typed value:

| Tool | Click | Type |
|---|---|---|
| Miter / Bevel | a board near the end to cut | the angle in degrees (under 90) |
| Hole | a face, where the centre goes | the diameter |
| Notch | a face, where the middle of the notch goes | width and depth, like `1.5",0.75"` |
| Trim to face | the board to shorten, then the face of another part | (none) |
| Extend to face | the board to lengthen (near the end to extend), then a face | (none) |

  A cut is an op on the part (`ops`), so it is edited and undone like anything else. Trim adds a cut plane through the clicked face (facing into the other part); Extend sets the length so the board's end meets the face exactly. To click the side of another board, orbit to see it. The viewport draws the exact shape: the uncut part appears at once and is replaced by the cut one when the geometry worker has built it.
- **Groups:** `Ctrl+G` groups the selected parts, `Ctrl+Shift+G` breaks a group up. Clicking a grouped part selects the group (Tab goes into it, Shift+Tab back out); move, copy, rotate and the other transform tools act on all its parts.
- **Components** (Project tab, under the tree): select parts, type a name, **Save**. The selection becomes the first instance, and a hidden master copy is kept (it is never bought: material lists skip it). **Insert** places another instance wherever you click. **Edit** shows the master; change it with any tool and press **Done**: every instance is rebuilt from it, as one undo step. A component can be deleted once no instance is left (ungroup or delete them first).
- The tool bar's prompt row is always there, so choosing a tool never moves the viewport under the cursor.
- **Material List and Cut List** (bottom drawer): the scope bar picks what the list is about (whole project, selection, or a saved scope), how it is grouped, and whether existing work counts; "Save scope…" keeps the choice in the file. The Material List groups lines, sorts by item/quantity/price/total, filters by words, takes a waste % per line (blue outline when you changed it; clear it to go back) and a variant pin, and a click on a line shows what uses it, with "Select these parts". CSV, JSON and PDF buttons save through the platform. The Cut List draws every board and sheet to scale, each cut labelled `W1-07` style. Both update about 120 ms after you stop editing. Details: `docs/design/material-lists-and-cutlists.md` §10.
- **Building** (toolbar: Deck, Stairs, Railing, Fence, Patio, Slab, Footing): choose one and follow the prompt. Corners and points are clicked or typed (`0,0`, then `16',12'`); a path ends with Enter. The new assembly is selected and its **Parameters** appear in the Properties panel. Select a deck before drawing a railing or stairs and they attach to it. Select any part of an assembly to hide it or change its material; **Explode into parts** at the assembly level makes everything ordinary.
- **Site** (left tab): enter the survey calls and press Draw boundary; set setbacks per edge; paste survey points or use Spot elevations for the ground; set the location to light the scene from the sun. See `docs/design/site-and-landscape.md`.
- **Levels** (Project tab, under the tree): add a building and its levels; click a level to draw on it (the working plane, new walls and floors, and the Plan follow it); Hide/Show a level to take what is on it out of the view; edit its elevation and heights under its name.

## Views panel (as built)
The left **Views** tab lists saved plans, elevations and sections and the sheets. Add a plan per level, an elevation for any side, or a section looking any way (it comes with its marker; the **Cut at** box slides it). **Dimension** makes the level's automatic dimensions again (replacing the earlier ones). Tick views and press **Sheet** to pack them on a new sheet at the biggest scale that fits; with nothing ticked all views go on it. **Open** shows a view or sheet in a dialog with PDF, DXF and SVG export. Drawings are made on the main thread when the dialog opens (fast for houses; a worker comes later for big projects).
Not built: marker tools in the plan, dragging viewports, drafting tools.

## Search palette (as built)
Ctrl+K (Edit → Search…) opens a palette over the app. One box finds four kinds of thing, listed in this order: **Commands** (every menu action, with its shortcut; unavailable ones are dimmed), **Tools** (the assembly builders, as "Draw deck", "Draw wall"…), **In this project** (assemblies, and parts someone named by hand; choosing one selects it) and **Catalog** (items matching the text; choosing one makes it the part to place and starts the Place Part tool). Up/Down move, Enter does it, Escape closes. With nothing typed, it lists a few commands and tools to browse.

Matching is by words: every word typed must appear in the title or kind; the start of a title beats the start of a word, which beats the middle of one; shorter titles win ties. The model (`shell/search-model.ts`) is pure and unit-tested; `dialogs/SearchDialog.tsx` is only the list and the keys.

Ideas not built: fuzzy matching and typo tolerance, recent searches, searching part names inside generated assemblies, and settings (keybindings) as results.

## Dragging in the viewport
With no tool active, dragging the left button pans the view (after 4 pixels of movement, so a plain click still selects). Middle-drag orbits, Shift+middle-drag pans, Alt+left-drag orbits. While a tool is active, a left click belongs to the tool.

## Help (as built)
Help → Help and Guides (F1) opens a window: topics on the left in groups (Getting started, Basic tools, Outdoor builds, Building a house, The site, Looks and finishes, Lists and prices, Drawings, Remodels, Files, Help), a search box, and the page on the right. Tool pages have "Try it", which closes Help and starts the tool, and links to example projects. Help → Keyboard Shortcuts lists every shortcut as currently set. Help → Example Projects lists the examples in `public/examples/index.json`; choosing one opens it as a new, unsaved project. The text is in `src/help/content.ts`; add a topic there when a tool is added.
