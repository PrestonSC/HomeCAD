import { expect, test } from '@playwright/test';
import { open, pickTool } from './helpers';

const type = async (page: import('@playwright/test').Page, text: string) => {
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
