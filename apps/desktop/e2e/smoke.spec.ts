import { expect, test } from '@playwright/test';

test('web build renders the shell', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('runtime')).toHaveText('web');
  await expect(page.getByRole('menubar', { name: 'Application menu' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Left sidebar' })).toBeVisible();
  await expect(page.getByRole('main', { name: 'Workspace' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Properties' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Bottom drawer' })).toBeVisible();
  await expect(page.getByTestId('project-name')).toHaveText('Untitled project');
  await expect(page).toHaveTitle('Untitled project — HomeCAD');
});
