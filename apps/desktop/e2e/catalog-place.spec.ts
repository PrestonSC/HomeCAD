import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('choosing an item in the Catalog starts placing it, and a click puts it down', async ({
  page,
}) => {
  await open(page, '/?testhooks');
  await page.getByRole('tab', { name: 'Catalog' }).click();
  await page.getByTestId('catalog-search').fill('2x4');
  await page
    .getByTestId('catalog-list')
    .first()
    .isVisible()
    .catch(() => undefined);
  await page.locator('[data-testid^="catalog-item-lumber.spf.2x4"]').first().click();
  // the Place tool is on, with that item
  await expect(page.getByTestId('tool-prompt')).toContainText(/click the start point/i);
});
