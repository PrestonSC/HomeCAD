import { expect, test } from '@playwright/test';
import { open } from './helpers';
import { loadGrid } from './scene-helpers';

test.describe('render view', () => {
  test('a Render tab shows the model with no grid, and the scene can be set up', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 4, 2);
    await page.getByRole('tab', { name: 'Render' }).click();
    const vp = page.getByTestId('viewport-render');
    await expect(vp).toBeVisible();
    await expect(vp).toHaveAttribute('data-look', 'render');
    await expect(page.getByTestId('render-controls')).toBeVisible();
    // the model is drawn, lit by the sun the settings aim, with shadows
    await expect(vp).toHaveAttribute('data-sun', 'look');
    await expect(vp).toHaveAttribute('data-realistic', 'on');
    // a preset changes the sky and the sun
    await page.getByTestId('render-preset-golden').click();
    await expect(page.getByTestId('render-sunElevation')).toHaveValue('12');
    await page.getByTestId('render-shadows').uncheck();
    await expect(vp).toHaveAttribute('data-realistic', 'on');
    // the choices are kept when the tab is left and come back
    await page.getByRole('tab', { name: '3D' }).click();
    await expect(page.getByTestId('viewport-3d')).not.toHaveAttribute('data-look', 'render');
    await page.getByRole('tab', { name: 'Render' }).click();
    await expect(page.getByTestId('render-sunElevation')).toHaveValue('12');
    await expect(page.getByTestId('render-shadows')).not.toBeChecked();
    // and it can be hidden to see the whole picture
    await page.getByTestId('render-toggle').click();
    await expect(page.getByTestId('render-controls')).toBeHidden();
  });
});
