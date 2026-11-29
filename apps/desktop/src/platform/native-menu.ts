import { Menu, MenuItem, PredefinedMenuItem, Submenu } from '@tauri-apps/api/menu';
import type { Menu as MenuModel } from '../shell/menu-model';

export interface NativeMenuHandle {
  /** Brings the menu in line with `model`: in place when only labels or enabled states changed, rebuilt when its structure or shortcuts did. */
  update(model: readonly MenuModel[]): Promise<void>;
}

interface Built {
  readonly menu: Menu;
  /** The action items by id, so their text and enabled state can change without rebuilding the menu. */
  readonly items: ReadonlyMap<string, MenuItem>;
}

async function build(
  model: readonly MenuModel[],
  run: (actionId: string) => void,
  isMac: boolean,
): Promise<Built> {
  const submenus: Submenu[] = [];
  const byId = new Map<string, MenuItem>();

  if (isMac) {
    // macOS expects the first menu to be the application menu (About, Hide, Quit…).
    submenus.push(
      await Submenu.new({
        text: 'HomeCAD',
        items: [
          await PredefinedMenuItem.new({ item: { About: null } }),
          await PredefinedMenuItem.new({ item: 'Separator' }),
          await PredefinedMenuItem.new({ item: 'Services' }),
          await PredefinedMenuItem.new({ item: 'Separator' }),
          await PredefinedMenuItem.new({ item: 'Hide' }),
          await PredefinedMenuItem.new({ item: 'HideOthers' }),
          await PredefinedMenuItem.new({ item: 'ShowAll' }),
          await PredefinedMenuItem.new({ item: 'Separator' }),
          await PredefinedMenuItem.new({ item: 'Quit' }),
        ],
      }),
    );
  }

  for (const menu of model) {
    const group: Array<MenuItem | PredefinedMenuItem> = [];
    for (const entry of menu.entries) {
      if (entry.type === 'separator') {
        group.push(await PredefinedMenuItem.new({ item: 'Separator' }));
        continue;
      }
      const item = await MenuItem.new({
        id: entry.id,
        text: entry.label,
        enabled: entry.enabled,
        ...(entry.accelerator ? { accelerator: entry.accelerator } : {}),
        action: () => run(entry.id),
      });
      byId.set(entry.id, item);
      group.push(item);
    }
    if (menu.name === 'Edit') {
      // Text fields (project name, later the numeric entry) need the standard clipboard commands: on macOS they only work through the menu.
      group.push(
        await PredefinedMenuItem.new({ item: 'Separator' }),
        await PredefinedMenuItem.new({ item: 'Cut' }),
        await PredefinedMenuItem.new({ item: 'Copy' }),
        await PredefinedMenuItem.new({ item: 'Paste' }),
        await PredefinedMenuItem.new({ item: 'SelectAll' }),
      );
    }
    submenus.push(await Submenu.new({ text: menu.name, items: group }));
  }
  return { menu: await Menu.new({ items: submenus }), items: byId };
}

/** What forces a rebuild if it changes: which menus and items exist, in what order, with which shortcuts. */
export const structureKey = (model: readonly MenuModel[]): string =>
  JSON.stringify(
    model.map((m) => [
      m.name,
      m.entries.map((e) => (e.type === 'separator' ? '-' : [e.id, e.accelerator ?? null])),
    ]),
  );

/**
 * Installs the native application menu built from the shared menu model. Later `update`s change item text and enabled state
 * in place; the menu is only rebuilt when its structure or shortcuts change (rebuilding makes GTK complain about the
 * accelerators it drops). Returns `null` if the platform refuses, in which case the caller falls back to the in-app menu bar
 * and keeps handling shortcuts itself.
 */
export async function installNativeMenu(
  model: readonly MenuModel[],
  run: (actionId: string) => void,
  isMac: boolean,
): Promise<NativeMenuHandle | null> {
  try {
    let built = await build(model, run, isMac);
    await built.menu.setAsAppMenu();
    let current = model;
    return {
      async update(next) {
        if (structureKey(next) !== structureKey(current)) {
          built = await build(next, run, isMac);
          await built.menu.setAsAppMenu();
        } else {
          const before = new Map(
            current
              .flatMap((m) => m.entries)
              .flatMap((e) => (e.type === 'action' ? [[e.id, e] as const] : [])),
          );
          for (const entry of next.flatMap((m) => m.entries)) {
            if (entry.type !== 'action') continue;
            const old = before.get(entry.id);
            const item = built.items.get(entry.id);
            if (!item) continue;
            if (old?.label !== entry.label) await item.setText(entry.label);
            if (old?.enabled !== entry.enabled) await item.setEnabled(entry.enabled);
          }
        }
        current = next;
      },
    };
  } catch {
    return null;
  }
}
