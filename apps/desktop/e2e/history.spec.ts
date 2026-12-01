import { expect, test } from '@playwright/test';
import { open, rename } from './helpers';
import { loadGrid } from './scene-helpers';

test.describe('history', () => {
  test('toolbar buttons undo and redo, and say what they would do', async ({ page }) => {
    await open(page);
    await expect(page.getByTestId('undo-button')).toBeDisabled();
    await rename(page, 'First');
    await expect(page.getByTestId('undo-button')).toBeEnabled();
    await expect(page.getByTestId('undo-button')).toHaveAttribute(
      'title',
      'Undo Rename project to "First"',
    );
    await page.getByTestId('undo-button').click();
    await expect(page.getByTestId('project-name')).toContainText('Untitled project');
    await expect(page.getByTestId('redo-button')).toBeEnabled();
    await page.getByTestId('redo-button').click();
    await expect(page.getByTestId('project-name')).toContainText('First');
  });

  test('the History panel lists steps and jumps to one', async ({ page }) => {
    await open(page);
    for (const n of ['One', 'Two', 'Three']) await rename(page, n);
    await page.keyboard.press('Control+j');
    await page.getByRole('tab', { name: 'History' }).click();
    const steps = page.getByTestId('panel-history').locator('.history-step');
    await expect(steps).toHaveCount(3);
    await steps.nth(0).click(); // back to just after the first rename
    await expect(page.getByTestId('project-name')).toContainText('One');
    await expect(steps).toHaveCount(3); // the other two are now redo steps
    await expect(steps.nth(2)).toHaveAttribute('data-state', 'undone');
    await steps.nth(2).click(); // forward again
    await expect(page.getByTestId('project-name')).toContainText('Three');
  });
});

test.describe('problems', () => {
  test('lists what is wrong, counts it on the tab, and selects the thing on click', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await page.keyboard.press('Control+j');
    await page.getByRole('tab', { name: 'Problems' }).click();
    await expect(page.getByTestId('panel-problems')).toContainText('No problems found');

    await loadGrid(page, 3, 3);
    // make one brick a loose reference: an item that is in no catalog
    await page.evaluate(() => {
      const app = (window as unknown as { __homecad: { bus: { dispatch(c: unknown): unknown } } })
        .__homecad;
      app.bus.dispatch({
        type: 'part.update',
        payload: { id: '00000000000000000000000002', patch: { catalogItemId: 'nowhere.nothing' } },
      });
    });
    await expect(page.getByRole('tab', { name: 'Problems (1)' })).toBeVisible();
    const problem = page.getByTestId('panel-problems').locator('.problem');
    await expect(problem).toHaveAttribute('data-code', 'PART_UNKNOWN_ITEM');
    // coloured by concern: red for an error, orange for a warning, never white
    const severity = (await problem.getAttribute('data-severity')) as 'error' | 'warning' | 'info';
    const [r, g, b] = (await problem.evaluate((el) =>
      getComputedStyle(el).borderLeftColor.match(/\d+/g)!.map(Number),
    )) as number[];
    expect(r! - Math.max(g!, b!)).toBeGreaterThan(60);
    await expect(page.getByTestId(`problem-count-${severity}`)).toContainText('1 ');
    await problem.click();
    const sel = await page.evaluate(
      () =>
        (window as unknown as { __homecad: { selection: { selection: { items: unknown[] } } } })
          .__homecad.selection.selection.items,
    );
    expect(sel).toEqual([{ kind: 'part', id: '00000000000000000000000002' }]);
    await expect(page.getByTestId('panel-properties')).toContainText('nowhere.nothing');
  });
});
