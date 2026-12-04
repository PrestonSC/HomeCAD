import type { AppSnapshot } from '../app/app-controller';
import type { ToolId } from '../tools/tool-manager';
import { STANDARD_VIEWS, type StandardView } from '../viewport/view-state';
import { setCenterTab, resetLayout, togglePanel, type LayoutState } from './layout';

/** What an action needs to know to label itself and decide whether it is available. */
export interface ActionContext {
  readonly app: AppSnapshot;
  readonly layout: LayoutState;
}

export type MenuName = 'File' | 'Edit' | 'View' | 'Tools' | 'Help';

export interface ActionDef {
  /** Stable id: what `keybindings.json` refers to. Never rename one. */
  readonly id: string;
  /** Menu text; may depend on state ("Undo Rename project"). */
  readonly title: (ctx: ActionContext) => string;
  readonly menu: MenuName;
  /** Items in the same group sit together; groups are separated by a line. */
  readonly group: number;
  readonly shortcuts: readonly string[];
  /** `false` keeps it out of the menus (it is on the toolbar, a tab or the view cube) while its key and the search still work. */
  readonly inMenu?: false;
  readonly enabled?: (ctx: ActionContext) => boolean;
}

const t = (s: string) => () => s;

const TOOL_ACTIONS: readonly ActionDef[] = [
  {
    id: 'tool.select',
    title: t('Select'),
    menu: 'Tools',
    group: 0,
    shortcuts: ['V'],
    inMenu: false,
  },
  {
    id: 'tool.place',
    title: t('Place Part'),
    menu: 'Tools',
    group: 0,
    shortcuts: ['P'],
    inMenu: false,
  },
  {
    id: 'tool.fastener',
    title: t('Place Fastener'),
    menu: 'Tools',
    group: 0,
    shortcuts: [],
    inMenu: false,
  },
  { id: 'tool.move', title: t('Move'), menu: 'Tools', group: 1, shortcuts: ['M'], inMenu: false },
  { id: 'tool.copy', title: t('Copy'), menu: 'Tools', group: 1, shortcuts: ['C'], inMenu: false },
  {
    id: 'tool.rotate',
    title: t('Rotate'),
    menu: 'Tools',
    group: 1,
    shortcuts: ['R'],
    inMenu: false,
  },
  { id: 'tool.mirror', title: t('Mirror'), menu: 'Tools', group: 1, shortcuts: [], inMenu: false },
  { id: 'tool.array', title: t('Array'), menu: 'Tools', group: 1, shortcuts: ['A'], inMenu: false },
  {
    id: 'tool.layout',
    title: t('Layout on Center'),
    menu: 'Tools',
    group: 1,
    shortcuts: [],
    inMenu: false,
  },
  {
    id: 'tool.polar',
    title: t('Polar Array'),
    menu: 'Tools',
    group: 1,
    shortcuts: [],
    inMenu: false,
  },
  {
    id: 'tool.miter',
    title: t('Miter End'),
    menu: 'Tools',
    group: 3,
    shortcuts: [],
    inMenu: false,
  },
  {
    id: 'tool.bevel',
    title: t('Bevel End'),
    menu: 'Tools',
    group: 3,
    shortcuts: [],
    inMenu: false,
  },
  {
    id: 'tool.hole',
    title: t('Drill Hole'),
    menu: 'Tools',
    group: 3,
    shortcuts: [],
    inMenu: false,
  },
  {
    id: 'tool.notch',
    title: t('Cut Notch'),
    menu: 'Tools',
    group: 3,
    shortcuts: [],
    inMenu: false,
  },
  {
    id: 'tool.trim',
    title: t('Trim to Face'),
    menu: 'Tools',
    group: 3,
    shortcuts: [],
    inMenu: false,
  },
  {
    id: 'tool.extend',
    title: t('Extend to Face'),
    menu: 'Tools',
    group: 3,
    shortcuts: [],
    inMenu: false,
  },
  {
    id: 'tool.plane',
    title: t('Working Plane from Face'),
    menu: 'Tools',
    group: 2,
    shortcuts: [],
    inMenu: false,
  },
  {
    id: 'tool.resetPlane',
    title: t('Working Plane: Level Floor'),
    menu: 'Tools',
    group: 2,
    shortcuts: [],
    inMenu: false,
  },
];

const in3d = (c: ActionContext): boolean => c.layout.centerTab === '3d';
const VIEW_ORDER: readonly StandardView[] = [
  'top',
  'front',
  'right',
  'back',
  'left',
  'bottom',
  'iso',
];

/** Camera actions: plain keys, only meaningful while the 3D tab is showing. */
const VIEW_ACTIONS: readonly ActionDef[] = [
  ...VIEW_ORDER.map((v): ActionDef => ({
    id: `view.camera.${v}`,
    title: t(`${STANDARD_VIEWS[v].label} View`),
    menu: 'View',
    group: 3,
    shortcuts: [STANDARD_VIEWS[v].key],
    inMenu: false,
    enabled: in3d,
  })),
  {
    id: 'view.camera.frame',
    title: t('Frame All'),
    menu: 'View',
    group: 4,
    shortcuts: ['F'],
  },
  {
    id: 'view.fasteners',
    title: (c) =>
      `Fasteners: ${{ off: 'Off', selection: 'Selected parts', all: 'All' }[c.app.fasteners]} (click to change)`,
    menu: 'View',
    group: 4,
    shortcuts: [],
  },
  {
    id: 'view.camera.projection',
    title: t('Toggle Perspective / Orthographic'),
    menu: 'View',
    group: 4,
    shortcuts: ['O'],
    enabled: in3d,
  },
];

export const ACTIONS: readonly ActionDef[] = [
  { id: 'file.new', title: t('New Project…'), menu: 'File', group: 0, shortcuts: ['Mod+N'] },
  { id: 'file.open', title: t('Open…'), menu: 'File', group: 0, shortcuts: ['Mod+O'] },
  { id: 'file.openRecent', title: t('Open Recent…'), menu: 'File', group: 0, shortcuts: [] },
  {
    id: 'file.recover',
    title: t('Recover Unsaved Work…'),
    menu: 'File',
    group: 0,
    shortcuts: [],
    enabled: (ctx) => ctx.app.recoverable.length > 0,
  },
  {
    id: 'file.openExample',
    title: t('Open Example Project…'),
    menu: 'File',
    group: 0,
    shortcuts: [],
  },
  { id: 'file.save', title: t('Save'), menu: 'File', group: 1, shortcuts: ['Mod+S'] },
  { id: 'file.saveAs', title: t('Save As…'), menu: 'File', group: 1, shortcuts: ['Mod+Shift+S'] },
  {
    id: 'file.exportGlb',
    title: t('Export 3D model (GLB)…'),
    menu: 'File',
    group: 2,
    shortcuts: [],
  },
  {
    id: 'file.exportStl',
    title: t('Export selection (STL)…'),
    menu: 'File',
    group: 2,
    shortcuts: [],
  },

  {
    id: 'edit.undo',
    title: (c) => (c.app.undoLabel ? `Undo ${c.app.undoLabel}` : 'Undo'),
    menu: 'Edit',
    group: 0,
    shortcuts: ['Mod+Z'],
    enabled: (c) => c.app.canUndo,
  },
  {
    id: 'edit.redo',
    title: (c) => (c.app.redoLabel ? `Redo ${c.app.redoLabel}` : 'Redo'),
    menu: 'Edit',
    group: 0,
    shortcuts: ['Mod+Shift+Z', 'Mod+Y'],
    enabled: (c) => c.app.canRedo,
  },
  { id: 'edit.copy', title: t('Copy objects'), menu: 'Edit', group: 2, shortcuts: ['Mod+C'] },
  { id: 'edit.paste', title: t('Paste objects'), menu: 'Edit', group: 2, shortcuts: ['Mod+V'] },
  {
    id: 'edit.duplicate',
    title: t('Duplicate'),
    menu: 'Edit',
    group: 2,
    shortcuts: ['Mod+D'],
  },
  {
    id: 'edit.delete',
    title: t('Delete'),
    menu: 'Edit',
    group: 2,
    shortcuts: ['Delete'],
  },
  {
    id: 'edit.group',
    title: t('Group'),
    menu: 'Edit',
    group: 2,
    shortcuts: ['Mod+G'],
    inMenu: false,
  },
  {
    id: 'edit.ungroup',
    title: t('Ungroup'),
    menu: 'Edit',
    group: 2,
    shortcuts: ['Mod+Shift+G'],
    inMenu: false,
  },
  {
    id: 'edit.search',
    title: t('Search…'),
    menu: 'Edit',
    group: 3,
    shortcuts: ['Mod+K'],
  },
  {
    id: 'edit.renameProject',
    title: t('Rename Project…'),
    menu: 'Edit',
    group: 1,
    shortcuts: ['F2'],
  },

  {
    id: 'view.toggleLeft',
    title: (c) => (c.layout.left.collapsed ? 'Show Left Sidebar' : 'Hide Left Sidebar'),
    menu: 'View',
    group: 0,
    shortcuts: ['Mod+B'],
  },
  {
    id: 'view.toggleRight',
    title: (c) => (c.layout.right.collapsed ? 'Show Properties' : 'Hide Properties'),
    menu: 'View',
    group: 0,
    shortcuts: ['Mod+Alt+B'],
  },
  {
    id: 'view.toggleBottom',
    title: (c) => (c.layout.bottom.collapsed ? 'Show Bottom Drawer' : 'Hide Bottom Drawer'),
    menu: 'View',
    group: 0,
    shortcuts: ['Mod+J'],
  },
  {
    id: 'view.show3d',
    title: t('3D View'),
    menu: 'View',
    group: 1,
    shortcuts: ['Mod+1'],
    inMenu: false,
  },
  {
    id: 'view.showPlan',
    title: t('Plan View'),
    menu: 'View',
    group: 1,
    shortcuts: ['Mod+2'],
    inMenu: false,
  },
  {
    id: 'view.showRender',
    title: t('Render View'),
    menu: 'View',
    group: 1,
    shortcuts: ['Mod+3'],
    inMenu: false,
  },
  ...VIEW_ACTIONS,
  ...TOOL_ACTIONS,
  { id: 'help.guide', title: t('Help and Guides'), menu: 'Help', group: 0, shortcuts: ['F1'] },
  { id: 'help.examples', title: t('Example Projects…'), menu: 'Help', group: 0, shortcuts: [] },
  { id: 'help.tour', title: t('Take a One-Minute Tour'), menu: 'Help', group: 0, shortcuts: [] },
  { id: 'help.shortcuts', title: t('Keyboard Shortcuts'), menu: 'Help', group: 0, shortcuts: [] },
  {
    id: 'help.checkUpdates',
    title: t('Check for Updates…'),
    menu: 'Help',
    group: 1,
    shortcuts: [],
  },
  { id: 'view.resetLayout', title: t('Reset Layout'), menu: 'View', group: 2, shortcuts: [] },
];

export const DEFAULT_SHORTCUTS: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  ACTIONS.map((a) => [a.id, a.shortcuts]),
);

export interface ActionDeps {
  readonly app: {
    newProject(): Promise<void>;
    openFile(): Promise<void>;
    save(): Promise<void>;
    saveAs(): Promise<void>;
    exportGlb(): Promise<boolean>;
    exportStl(): Promise<boolean>;
    undo(): void;
    redo(): void;
    groupSelection(): void;
    ungroupSelection(): void;
    deleteSelection(): void;
    cycleFasteners(): void;
  };
  readonly layout: { update(fn: (s: LayoutState) => LayoutState): void };
  /** The 3D camera, if a viewport is showing. */
  readonly viewport: {
    goTo(view: StandardView): void;
    frame(): void;
    toggleProjection(): void;
  };
  /** Activates a tool (`null`: back to selecting) or resets the working plane. */
  readonly tools: {
    activate(id: ToolId | null): void;
    resetPlane(): void;
    copySelection(): void;
    paste(): void;
    duplicate(): void;
  };
  /** Opens one of the app's dialogs. */
  readonly showDialog: (
    name:
      | 'new'
      | 'recent'
      | 'search'
      | 'updates'
      | 'help'
      | 'help:examples'
      | 'help:shortcuts'
      | 'tour'
      | 'recovery',
  ) => void;
  /** Puts the project name field into edit mode. */
  readonly focusProjectName: () => void;
}

/** Runs an action by id. Unknown ids do nothing (a stale shortcut must not throw). Returns whether it ran. */
export function runAction(id: string, deps: ActionDeps): boolean {
  const layout = deps.layout.update;
  switch (id) {
    case 'file.new':
      return (deps.showDialog('new'), true);
    case 'help.guide':
      return (deps.showDialog('help'), true);
    case 'file.recover':
      return (deps.showDialog('recovery'), true);
    case 'file.openExample':
      return (deps.showDialog('help:examples'), true);
    case 'help.examples':
      return (deps.showDialog('help:examples'), true);
    case 'help.tour':
      return (deps.showDialog('tour'), true);
    case 'help.shortcuts':
      return (deps.showDialog('help:shortcuts'), true);
    case 'help.checkUpdates':
      return (deps.showDialog('updates'), true);
    case 'edit.search':
      return (deps.showDialog('search'), true);
    case 'file.openRecent':
      return (deps.showDialog('recent'), true);
    case 'file.open':
      return (void deps.app.openFile(), true);
    case 'file.save':
      return (void deps.app.save(), true);
    case 'file.saveAs':
      return (void deps.app.saveAs(), true);
    case 'file.exportGlb':
      return (void deps.app.exportGlb(), true);
    case 'file.exportStl':
      return (void deps.app.exportStl(), true);
    case 'edit.undo':
      return (deps.app.undo(), true);
    case 'edit.redo':
      return (deps.app.redo(), true);
    case 'edit.copy':
      return (deps.tools.copySelection(), true);
    case 'edit.paste':
      return (deps.tools.paste(), true);
    case 'edit.duplicate':
      return (deps.tools.duplicate(), true);
    case 'edit.delete':
      return (deps.app.deleteSelection(), true);
    case 'edit.group':
      return (deps.app.groupSelection(), true);
    case 'edit.ungroup':
      return (deps.app.ungroupSelection(), true);
    case 'edit.renameProject':
      return (deps.focusProjectName(), true);
    case 'view.toggleLeft':
      return (layout((s) => togglePanel(s, 'left')), true);
    case 'view.toggleRight':
      return (layout((s) => togglePanel(s, 'right')), true);
    case 'view.toggleBottom':
      return (layout((s) => togglePanel(s, 'bottom')), true);
    case 'view.show3d':
      return (layout((s) => setCenterTab(s, '3d')), true);
    case 'view.showPlan':
      return (layout((s) => setCenterTab(s, 'plan')), true);
    case 'view.showRender':
      return (layout((s) => setCenterTab(s, 'render')), true);
    case 'view.resetLayout':
      return (layout(() => resetLayout()), true);
    case 'tool.select':
      return (deps.tools.activate(null), true);
    case 'tool.resetPlane':
      return (deps.tools.resetPlane(), true);
    case 'view.fasteners':
      return (deps.app.cycleFasteners(), true);
    case 'view.camera.frame':
      return (deps.viewport.frame(), true);
    case 'view.camera.projection':
      return (deps.viewport.toggleProjection(), true);
    default: {
      const tool =
        /^tool\.(place|fastener|move|copy|rotate|mirror|array|layout|polar|plane|miter|bevel|hole|notch|trim|extend)$/.exec(
          id,
        );
      if (tool) {
        deps.tools.activate(tool[1] as ToolId);
        return true;
      }
      const m = /^view\.camera\.(top|front|right|back|left|bottom|iso)$/.exec(id);
      if (!m) return false;
      deps.viewport.goTo(m[1] as StandardView);
      return true;
    }
  }
}

export function isEnabled(def: ActionDef, ctx: ActionContext): boolean {
  return def.enabled ? def.enabled(ctx) : true;
}
