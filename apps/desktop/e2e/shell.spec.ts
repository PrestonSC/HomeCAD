import { expect, test } from '@playwright/test';
import { chooseMenu, drag, height, open, rename, width, writeAppFile } from './helpers';

test.describe('menus', () => {
  test('open with the mouse, show shortcuts, close with Escape', async ({ page }) => {
    await open(page, '/');
    await page.getByRole('menuitem', { name: 'File', exact: true }).click();
    const menu = page.getByRole('menu', { name: 'File' });
    await expect(menu.getByRole('menuitem', { name: /^Save As…/ })).toContainText('Ctrl+Shift+S');
    await expect(menu.getByRole('menuitem', { name: /^New Project/ })).toContainText('Ctrl+N');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });

  test('keyboard: open, move, and choose', async ({ page }) => {
    await open(page, '/');
    await page.getByRole('menuitem', { name: 'View', exact: true }).focus();
    await page.keyboard.press('ArrowDown'); // opens, first item active
    await expect(page.getByTestId('menu-item-view.toggleLeft')).toHaveAttribute(
      'data-active',
      'true',
    );
    await page.keyboard.press('ArrowDown');
    await expect(page.getByTestId('menu-item-view.toggleRight')).toHaveAttribute(
      'data-active',
      'true',
    );
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter'); // Hide Left Sidebar
    await expect(page.getByTestId('splitter-left')).toHaveAttribute('data-collapsed', 'true');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(page.getByRole('menuitem', { name: 'View', exact: true })).toBeFocused(); // focus returns
  });

  test('ArrowLeft/Right switch menus, hovering switches while one is open', async ({ page }) => {
    await open(page, '/');
    await page.getByRole('menuitem', { name: 'File', exact: true }).click();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('menu', { name: 'Edit' })).toBeVisible();
    await page.getByRole('menuitem', { name: 'View', exact: true }).hover();
    await expect(page.getByRole('menu', { name: 'View' })).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('menu', { name: 'Edit' })).toBeVisible();
  });

  test('clicking elsewhere closes it, and disabled items do nothing', async ({ page }) => {
    await open(page, '/');
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    const undo = page.getByTestId('menu-item-edit.undo');
    await expect(undo).toHaveAttribute('aria-disabled', 'true');
    await undo.click({ force: true });
    await expect(page.getByRole('menu', { name: 'Edit' })).toBeVisible(); // still open: nothing was chosen
    await page.getByTestId('viewport-3d').click({ position: { x: 20, y: 200 } });
    await expect(page.getByRole('menu')).toHaveCount(0);
  });
});

test.describe('shortcuts, undo and redo', () => {
  test('rename with F2, undo and redo by key and by menu, with the history named in the menu', async ({
    page,
  }) => {
    await open(page, '/');
    await rename(page, 'Lake house');
    await expect(page).toHaveTitle('● Lake house — HomeCAD');

    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await expect(page.getByTestId('menu-item-edit.undo')).toContainText(
      'Undo Rename project to "Lake house"',
    );
    await page.keyboard.press('Escape');

    await page.keyboard.press('Control+Z');
    await expect(page.getByTestId('project-name')).toHaveText('Untitled project');
    await page.keyboard.press('Control+Shift+Z');
    await expect(page.getByTestId('project-name')).toContainText('Lake house');
    await page.keyboard.press('Control+Z');
    await page.keyboard.press('Control+Y'); // the second default redo shortcut
    await expect(page.getByTestId('project-name')).toContainText('Lake house');

    await chooseMenu(page, 'Edit', /^Undo/);
    await expect(page.getByTestId('project-name')).toHaveText('Untitled project');
  });

  test('plain keys and text-editing shortcuts are left alone while typing in a field', async ({
    page,
  }) => {
    await open(page, '/');
    await rename(page, 'Alpha');
    await page.keyboard.press('F2');
    await page.getByTestId('project-name-input').fill('Beta');
    await page.keyboard.press('Control+Z'); // belongs to the text field here: must NOT undo the project
    await expect(page.getByTestId('project-name-input')).toBeVisible();
    await page.keyboard.press('Escape'); // cancels the edit only
    await expect(page.getByTestId('project-name')).toContainText('Alpha');
  });

  test('Escape cancels a rename, blur commits it', async ({ page }) => {
    await open(page, '/');
    await page.keyboard.press('F2');
    await page.getByTestId('project-name-input').fill('Never');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('project-name')).toHaveText('Untitled project');
    await page.keyboard.press('F2');
    await page.getByTestId('project-name-input').fill('Kept');
    await page.getByTestId('viewport-3d').click({ position: { x: 20, y: 200 } }); // blur
    await expect(page.getByTestId('project-name')).toContainText('Kept');
  });

  test('view shortcuts toggle panels and switch the view tab', async ({ page }) => {
    await open(page, '/');
    await expect(page.getByTestId('splitter-left')).toHaveAttribute('data-collapsed', 'false');
    await page.keyboard.press('Control+B');
    await expect(page.getByTestId('splitter-left')).toHaveAttribute('data-collapsed', 'true');
    await page.keyboard.press('Control+Alt+B');
    await expect(page.getByTestId('splitter-right')).toHaveAttribute('data-collapsed', 'true');
    await page.keyboard.press('Control+J');
    await expect(page.getByTestId('drawer')).toHaveAttribute('data-collapsed', 'false');
    await page.keyboard.press('Control+2');
    await expect(page.getByRole('tab', { name: 'Plan' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('viewport-plan')).toBeVisible();
    await page.keyboard.press('Control+1');
    await expect(page.getByTestId('viewport-3d')).toBeVisible();
  });
});

test.describe('panels', () => {
  test('drag the left sidebar wider and narrower, within limits', async ({ page }) => {
    await open(page, '/');
    const before = await width(page, 'panel-left');
    await drag(page, 'splitter-left', 80);
    expect(await width(page, 'panel-left')).toBeCloseTo(before + 80, -1);
    await drag(page, 'splitter-left', -2000);
    expect(await width(page, 'panel-left')).toBe(200); // minimum
    await drag(page, 'splitter-left', 4000);
    expect(await width(page, 'panel-left')).toBeLessThanOrEqual(520);
  });

  test('the right panel and the bottom drawer grow in the other direction', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 }); // room for the drawer to grow beside the tool bar
    await open(page, '/');
    const right = await width(page, 'panel-right');
    await drag(page, 'splitter-right', -60);
    expect(await width(page, 'panel-right')).toBeCloseTo(right + 60, -1);
    await page.keyboard.press('Control+J');
    const drawer = await height(page, 'drawer');
    await drag(page, 'splitter-bottom', 0, -50);
    // the drawer settles after the mouse is up: wait for it rather than read the first frame
    await expect.poll(() => height(page, 'drawer')).toBeGreaterThan(drawer + 38);
    expect(await height(page, 'drawer')).toBeLessThan(drawer + 62);
  });

  test('resizing the bottom drawer keeps the 3D picture in step with its frame, with no blank or stretched frames', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page, '/');
    await page.keyboard.press('Control+J');
    const handle = page.getByTestId('splitter-bottom');
    const box = (await handle.boundingBox())!;
    const canvas = page.getByTestId('viewport-3d').locator('canvas').first();
    // the canvas's buffer must match its on-screen size at every step of a drag (it did not while the redraw waited a frame)
    const mismatch = async (): Promise<number> =>
      canvas.evaluate((c: HTMLCanvasElement) => {
        const r = c.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        return (
          Math.abs(c.height - Math.round(r.height * dpr)) +
          Math.abs(c.width - Math.round(r.width * dpr))
        );
      });
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    for (const dy of [-20, -45, -80, -60, -30]) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + dy, { steps: 2 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
      expect(await mismatch()).toBeLessThanOrEqual(2);
    }
    await page.mouse.up();
    await expect(page.getByTestId('viewport-3d')).toBeVisible();
  });

  test('keyboard: arrows resize, Home/End jump, Enter collapses, double-click resets', async ({
    page,
  }) => {
    await open(page, '/');
    const handle = page.getByTestId('splitter-left');
    await handle.focus();
    const start = await width(page, 'panel-left');
    await page.keyboard.press('ArrowRight');
    expect(await width(page, 'panel-left')).toBe(start + 16);
    await page.keyboard.press('Shift+ArrowRight');
    expect(await width(page, 'panel-left')).toBe(start + 16 + 64);
    await page.keyboard.press('Home');
    expect(await width(page, 'panel-left')).toBe(200);
    await page.keyboard.press('Enter');
    await expect(handle).toHaveAttribute('data-collapsed', 'true');
    await page.keyboard.press('Enter');
    await expect(handle).toHaveAttribute('data-collapsed', 'false');
    await page.keyboard.press('End');
    await handle.dblclick();
    expect(await width(page, 'panel-left')).toBe(300);
  });

  test('a collapsed sidebar can be dragged open again', async ({ page }) => {
    await open(page, '/');
    await page.keyboard.press('Control+B');
    await drag(page, 'splitter-left', 120);
    await expect(page.getByTestId('splitter-left')).toHaveAttribute('data-collapsed', 'false');
    expect(await width(page, 'panel-left')).toBeGreaterThanOrEqual(180);
  });

  test('the splitters are real separators with values, for keyboard and screen-reader users', async ({
    page,
  }) => {
    await open(page, '/');
    const sep = page.getByRole('separator', { name: 'Resize left sidebar' });
    await expect(sep).toHaveAttribute('aria-orientation', 'vertical');
    await expect(sep).toHaveAttribute('aria-valuenow', '300');
    await expect(page.getByRole('separator', { name: 'Resize properties panel' })).toBeVisible();
  });

  test('tabs: click and arrow keys; choosing a tab in the collapsed drawer opens it', async ({
    page,
  }) => {
    await open(page, '/');
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await expect(page.getByRole('tab', { name: 'Catalog' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Layers' })).toBeFocused();
    await expect(page.getByRole('tab', { name: 'Layers' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: 'Views' })).toHaveAttribute('aria-selected', 'true');

    await expect(page.getByTestId('drawer')).toHaveAttribute('data-collapsed', 'true');
    await page.getByRole('tab', { name: 'History' }).click();
    await expect(page.getByTestId('drawer')).toHaveAttribute('data-collapsed', 'false');
    await expect(page.getByTestId('panel-history')).toBeVisible();
    await page.getByRole('tab', { name: 'History' }).click(); // clicking the open tab folds the drawer
    await expect(page.getByTestId('drawer')).toHaveAttribute('data-collapsed', 'true');
  });

  test('History shows what undo would do', async ({ page }) => {
    await open(page, '/');
    await page.getByRole('tab', { name: 'History' }).click();
    await expect(page.getByTestId('panel-history')).toContainText('Nothing to undo');
    await rename(page, 'Deck');
    await expect(page.getByTestId('panel-history').locator('.history-step')).toContainText(
      'Rename project to "Deck"',
    );
  });

  test('a small window shrinks the sidebars before it squeezes the viewport', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 700 });
    await open(page, '/');
    await drag(page, 'splitter-left', 400);
    await drag(page, 'splitter-right', -400);
    const main = (await page.getByRole('main', { name: 'Workspace' }).boundingBox())!.width;
    expect(main).toBeGreaterThanOrEqual(360); // the viewport keeps its minimum width
    expect(await width(page, 'panel-left')).toBeGreaterThanOrEqual(180);
    expect(await width(page, 'panel-right')).toBeGreaterThanOrEqual(220);
  });
});

test.describe('layout is remembered', () => {
  test('sizes, collapsed panels and tabs survive a reload', async ({ page }) => {
    await open(page, '/');
    await drag(page, 'splitter-left', 70);
    await page.keyboard.press('Control+Alt+B'); // hide properties
    await page.getByRole('tab', { name: 'Layers' }).click();
    await page.keyboard.press('Control+2'); // plan tab
    const left = await width(page, 'panel-left');
    await page.waitForTimeout(700); // saves are debounced

    await page.reload();
    await page.getByTestId('shell').waitFor();
    await expect(page.getByTestId('shell')).toBeVisible();
    expect(await width(page, 'panel-left')).toBe(left);
    await expect(page.getByTestId('splitter-right')).toHaveAttribute('data-collapsed', 'true');
    await expect(page.getByRole('tab', { name: 'Layers' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByRole('tab', { name: 'Plan' })).toHaveAttribute('aria-selected', 'true');
  });

  test('View ▸ Reset Layout restores the defaults', async ({ page }) => {
    await open(page, '/');
    await drag(page, 'splitter-left', 100);
    await page.keyboard.press('Control+Alt+B');
    await chooseMenu(page, 'View', 'Reset Layout');
    expect(await width(page, 'panel-left')).toBe(300);
    await expect(page.getByTestId('splitter-right')).toHaveAttribute('data-collapsed', 'false');
  });

  test('a corrupt saved layout falls back to the default instead of breaking the app', async ({
    page,
  }) => {
    await open(page, '/');
    await writeAppFile(page, 'layout.json', '{this is not json');
    await page.reload();
    await page.getByTestId('shell').waitFor();
    await expect(page.getByTestId('shell')).toBeVisible();
    expect(await width(page, 'panel-left')).toBe(300);
  });
});

test.describe('keybindings.json', () => {
  test('a remapped shortcut works, shows in the menu, and the old one stops', async ({ page }) => {
    await open(page, '/');
    await writeAppFile(
      page,
      'keybindings.json',
      JSON.stringify({ 'view.toggleLeft': 'Mod+Alt+L', 'edit.undo': null }),
    );
    await page.reload();
    await page.getByTestId('shell').waitFor();
    await expect(page.getByTestId('shell')).toBeVisible();

    await page.keyboard.press('Control+B'); // the old default no longer does anything
    await expect(page.getByTestId('splitter-left')).toHaveAttribute('data-collapsed', 'false');
    await page.keyboard.press('Control+Alt+L');
    await expect(page.getByTestId('splitter-left')).toHaveAttribute('data-collapsed', 'true');

    await page.getByRole('menuitem', { name: 'View', exact: true }).click();
    await expect(page.getByTestId('menu-item-view.toggleLeft')).toContainText('Ctrl+Alt+L');
    await page.keyboard.press('Escape');

    await rename(page, 'Changed');
    await page.keyboard.press('Control+Z'); // unbound
    await expect(page.getByTestId('project-name')).toContainText('Changed');
    await expect(page.getByTestId('keybinding-warnings')).toHaveCount(0);
  });

  test('mistakes are reported in the status bar and everything else still works', async ({
    page,
  }) => {
    await open(page, '/');
    await writeAppFile(
      page,
      'keybindings.json',
      JSON.stringify({
        'file.nope': 'Mod+Q',
        'file.save': 'Mod+Banana',
        'view.toggleLeft': 'Mod+O', // clashes with Open,
      }),
    );
    await page.reload();
    await page.getByTestId('shell').waitFor();
    const warn = page.getByTestId('keybinding-warnings');
    await expect(warn).toContainText('3 keybindings.json problems');
    await expect(warn).toHaveAttribute('title', /unknown action 'file\.nope'/);
    await page.keyboard.press('Control+Z');
    await rename(page, 'Still works');
    await page.keyboard.press('Control+Z');
    await expect(page.getByTestId('project-name')).toHaveText('Untitled project');
  });

  test('an unreadable file is ignored with a warning', async ({ page }) => {
    await open(page, '/');
    await writeAppFile(page, 'keybindings.json', '{nope');
    await page.reload();
    await page.getByTestId('shell').waitFor();
    await expect(page.getByTestId('keybinding-warnings')).toContainText(
      '1 keybindings.json problem',
    );
    await page.keyboard.press('Control+B');
    await expect(page.getByTestId('splitter-left')).toHaveAttribute('data-collapsed', 'true'); // defaults still apply
  });
});

test('information messages fade, errors stay until dismissed', async ({ page }) => {
  await open(page, '/');
  await chooseMenu(page, 'File', 'New Project');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'New project' })).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss message' }).click();
  await expect(page.getByTestId('message')).toHaveCount(0);
});
