import { expect, test } from '@playwright/test';
import { chooseMenu, open, rename } from './helpers';

test.describe('new project wizard', () => {
  test('creates a project from a template with the chosen name and units', async ({ page }) => {
    await open(page, '/?testhooks');
    await chooseMenu(page, 'File', 'New Project');
    const dialog = page.getByTestId('dialog-new');
    await expect(dialog).toBeVisible();
    await page.getByTestId('new-name').fill('Cabin');
    await dialog.getByLabel(/Metric/).check();
    await dialog.getByLabel(/House with one level/).check();
    await dialog.getByRole('button', { name: 'Create' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('project-name')).toHaveText('Cabin');
    await expect(
      page.getByTestId('project-tree').getByRole('treeitem', { name: 'House' }),
    ).toBeVisible();
    const units = await page.evaluate(
      () =>
        (
          window as unknown as {
            __homecad: { store: { getDoc(): { settings: { unitSystem: string } } } };
          }
        ).__homecad.store.getDoc().settings.unitSystem,
    );
    expect(units).toBe('metric');
    // a template is a starting point, not an edit
    await expect(page.getByTestId('project-name')).not.toContainText('●');
  });

  test('Ctrl+N opens it, Escape cancels, and Enter creates', async ({ page }) => {
    await open(page);
    await page.keyboard.press('Control+n');
    await expect(page.getByTestId('dialog-new')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('dialog-new')).toHaveCount(0);
    await page.keyboard.press('Control+n');
    await page.getByTestId('new-name').fill('Via Enter');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('project-name')).toHaveText('Via Enter');
  });

  test('Open Recent says so when there is nothing yet', async ({ page }) => {
    await open(page);
    await chooseMenu(page, 'File', 'Open Recent');
    await expect(page.getByTestId('dialog-recent')).toContainText('Nothing here yet');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('dialog-recent')).toHaveCount(0);
  });
});

test.describe('autosave and crash recovery', () => {
  test('unsaved work is offered back after the app is killed', async ({ page }) => {
    page.on('dialog', (d) => void d.accept()); // the "leave site?" prompt
    await open(page, '/?testhooks');
    await page.keyboard.press('F2');
    await page.getByTestId('project-name-input').fill('Lake house');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('project-name')).toContainText('Lake house');
    await page.evaluate(() =>
      (
        window as unknown as { __homecad: { autosaveNow(): Promise<void> } }
      ).__homecad.autosaveNow(),
    );

    // "kill" it: a fresh page load, with the same browser storage
    await page.goto('/?testhooks');
    await page.getByTestId('shell').waitFor();
    const dialog = page.getByTestId('dialog-recovery');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Lake house');
    await dialog.getByRole('button', { name: 'Recover' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('project-name')).toContainText('Lake house');
    await expect.poll(() => page.title()).toContain('●'); // still unsaved
  });

  test('Not now can be undone from File → Recover Unsaved Work', async ({ page }) => {
    page.on('dialog', (d) => void d.accept());
    await open(page, '/?testhooks');
    await rename(page, 'Garden shed');
    await page.evaluate(() =>
      (
        window as unknown as { __homecad: { autosaveNow(): Promise<void> } }
      ).__homecad.autosaveNow(),
    );
    await page.goto('/?testhooks');
    await page.getByTestId('shell').waitFor();
    const dialog = page.getByTestId('dialog-recovery');
    await dialog.getByRole('button', { name: 'Not now' }).click();
    await expect(dialog).toHaveCount(0);
    await chooseMenu(page, 'File', 'Recover Unsaved Work…');
    await expect(dialog).toContainText('Garden shed');
    await expect(dialog).toContainText('never saved');
    await dialog.getByRole('button', { name: 'Recover' }).click();
    await expect(page.getByTestId('project-name')).toContainText('Garden shed');
  });

  test('discarding removes the offer for good', async ({ page }) => {
    page.on('dialog', (d) => void d.accept());
    await open(page, '/?testhooks');
    await page.keyboard.press('F2');
    await page.getByTestId('project-name-input').fill('Throwaway');
    await page.keyboard.press('Enter');
    await page.evaluate(() =>
      (
        window as unknown as { __homecad: { autosaveNow(): Promise<void> } }
      ).__homecad.autosaveNow(),
    );

    await page.goto('/?testhooks');
    await page.getByTestId('shell').waitFor();
    const dlg = page.getByTestId('dialog-recovery');
    await dlg.getByRole('button', { name: 'Discard', exact: true }).click();
    await expect(dlg).toBeVisible(); // asks again before throwing the work away
    await dlg.getByRole('button', { name: 'Really discard' }).click();
    await expect(dlg).toHaveCount(0);

    await page.goto('/?testhooks');
    await page.getByTestId('shell').waitFor();
    await expect(page.getByTestId('dialog-recovery')).toHaveCount(0);
  });

  test('a clean project leaves nothing behind', async ({ page }) => {
    await open(page, '/?testhooks');
    await page.evaluate(() =>
      (
        window as unknown as { __homecad: { autosaveNow(): Promise<void> } }
      ).__homecad.autosaveNow(),
    );
    await page.goto('/?testhooks');
    await page.getByTestId('shell').waitFor();
    await expect(page.getByTestId('dialog-recovery')).toHaveCount(0);
  });
});
