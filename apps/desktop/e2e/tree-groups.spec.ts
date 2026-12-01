import { expect, test, type Page } from '@playwright/test';
import { open, pickTool } from './helpers';

const type = async (page: Page, text: string) => {
  await page.getByTestId('command-line').fill(text);
  await page.keyboard.press('Enter');
};

test('group two assemblies from the project tree, then ungroup', async ({ page }) => {
  await open(page, '/?testhooks');
  await page.evaluate(() => {
    const t = (
      window as unknown as {
        __homecadTools: { setSnaps(s: Set<string>): void; setGrid(n: null): void };
      }
    ).__homecadTools;
    t.setSnaps(new Set());
    t.setGrid(null);
  });
  await pickTool(page, 'build-slab');
  await type(page, '0,0');
  await type(page, "10',10'");
  await pickTool(page, 'build-footing');
  await type(page, "20',20'");
  const rows = page.getByTestId('project-tree').getByRole('treeitem');
  await expect(rows.filter({ hasText: 'Slab' })).toHaveCount(1);
  await expect(page.getByTestId('tree-group')).toBeDisabled();
  await rows.filter({ hasText: 'Slab' }).click();
  await rows.filter({ hasText: 'Footing' }).click({ modifiers: ['Shift'] });
  await expect(page.getByTestId('tree-group')).toBeEnabled();
  await page.getByTestId('tree-group').click();
  await expect(rows.filter({ hasText: 'Group 1' })).toHaveCount(1);
  await expect(page.getByTestId('tree-ungroup')).toBeEnabled();
  await page.getByTestId('tree-ungroup').click();
  await expect(rows.filter({ hasText: 'Group 1' })).toHaveCount(0);
  await expect(rows.filter({ hasText: 'Slab' })).toHaveCount(1);
});

test('a new group opens its name for typing, becomes where new things go, and says so', async ({
  page,
}) => {
  await open(page, '/?testhooks');
  await page.getByTestId('tree-new-group').click();
  const name = page.getByTestId('tree-rename');
  await expect(name).toBeFocused();
  await page.keyboard.type('Front Deck');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('group-active')).toContainText('New things go into Front Deck');
  await expect(page.getByTestId('group-active')).toHaveAttribute('data-on', 'true');
  // the coloured bar is not white
  const bg = await page
    .getByTestId('group-active')
    .evaluate((el) => getComputedStyle(el).borderLeftColor);
  expect(bg).not.toBe('rgb(255, 255, 255)');
  await page.getByTestId('active-group').selectOption('');
  await expect(page.getByTestId('group-active')).toContainText('not going into a group');
});
