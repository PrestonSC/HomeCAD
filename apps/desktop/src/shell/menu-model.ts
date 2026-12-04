import { ACTIONS, isEnabled, type ActionContext, type ActionDef, type MenuName } from './actions';
import { formatShortcut, nativeAccelerator, type Keymap } from './shortcuts';

/** Copy and paste of objects: the platform's own Copy and Paste items hold those keys in a native menu, and send them as clipboard events. */
export const PLATFORM_CLIPBOARD_ACTIONS: ReadonlySet<string> = new Set(['edit.copy', 'edit.paste']);

export type MenuEntry =
  | { readonly type: 'separator' }
  | {
      readonly type: 'action';
      readonly id: string;
      readonly label: string;
      /** For display, e.g. `⌘S` or `Ctrl+S`. */
      readonly shortcut: string | undefined;
      /** For a native menu, e.g. `CmdOrCtrl+S`. */
      readonly accelerator: string | undefined;
      readonly enabled: boolean;
    };

export interface Menu {
  readonly name: MenuName;
  readonly entries: readonly MenuEntry[];
}

const MENU_ORDER: readonly MenuName[] = ['File', 'Edit', 'View', 'Tools', 'Help'];

/**
 * The menus as data, built from the action list, the current keymap (so remapped shortcuts show up) and the current state.
 * Both the in-app menu bar and the native Tauri menu are rendered from this, so they cannot disagree.
 */
export function buildMenuModel(
  ctx: ActionContext,
  keymap: Keymap,
  isMac: boolean,
  actions: readonly ActionDef[] = ACTIONS,
): Menu[] {
  return MENU_ORDER.map((name) => {
    const items = actions.filter((a) => a.menu === name && a.inMenu !== false);
    const groups = [...new Set(items.map((a) => a.group))].sort((a, b) => a - b);
    const entries: MenuEntry[] = [];
    for (const g of groups) {
      if (entries.length > 0) entries.push({ type: 'separator' });
      for (const a of items.filter((x) => x.group === g)) {
        const first = keymap.byAction.get(a.id)?.[0];
        entries.push({
          type: 'action',
          id: a.id,
          label: a.title(ctx),
          shortcut: first ? formatShortcut(first, isMac) : undefined,
          // Copy and Paste belong to the platform's own Edit items (text fields need them); the model's are reached by the same keys
          // through the clipboard events
          accelerator:
            first && !PLATFORM_CLIPBOARD_ACTIONS.has(a.id)
              ? (nativeAccelerator(first) ?? undefined)
              : undefined,
          enabled: isEnabled(a, ctx),
        });
      }
    }
    return { name, entries };
  }).filter((m) => m.entries.length > 0);
}
