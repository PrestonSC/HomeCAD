import { expect, test } from '@playwright/test';

test('web build renders the shell', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'HomeCAD' })).toBeVisible();
  await expect(page.getByTestId('runtime')).toHaveText('Runtime: web');
});
