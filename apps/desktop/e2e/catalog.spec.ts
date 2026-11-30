import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

const catalog = (page: Page) => page.getByTestId('panel-catalog');

test.describe('catalog browser', () => {
  test('search finds 2x4 lumber quickly and narrows by category', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await expect(catalog(page)).toBeVisible();
    await page.getByTestId('catalog-search').fill('2x4');
    const first = catalog(page).locator('.catalog-item').first();
    await expect(first).toContainText(/2x4/i);
    const count = await page.getByTestId('catalog-count').innerText();
    expect(count).toMatch(/\d+ items?|Showing/);

    const options = await page.getByTestId('catalog-category').locator('option').allInnerTexts();
    expect(options.length).toBeGreaterThan(1);
    await page.getByTestId('catalog-category').selectOption({ index: 1 });
    await expect(page.getByTestId('catalog-count')).not.toHaveText(count);
  });

  test('"no match" is said plainly', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await page.getByTestId('catalog-search').fill('zzzzqqq');
    await expect(page.getByTestId('catalog-count')).toHaveText('No items match.');
  });

  test('favourites are kept across a reload', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await page.getByTestId('catalog-search').fill('2x4');
    await catalog(page)
      .getByRole('button', { name: /^Add .* to favorites$/ })
      .first()
      .click();
    await expect(
      catalog(page).getByRole('button', { name: /^Remove .* from favorites$/ }),
    ).toHaveCount(1);

    // the file is written in the background: reload only once it is there
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            new Promise<boolean>((resolve) => {
              const open = indexedDB.open('homecad');
              open.onerror = () => resolve(false);
              open.onsuccess = () => {
                const db = open.result;
                const get = db.transaction('kv').objectStore('kv').get('app:favorites.json');
                get.onsuccess = () => (db.close(), resolve(get.result !== undefined));
                get.onerror = () => (db.close(), resolve(false));
              };
            }),
        ),
      )
      .toBe(true);

    await page.reload();
    await page.getByTestId('shell').waitFor();
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await page.getByTestId('catalog-favorites-only').check();
    await expect(catalog(page).locator('.catalog-item')).toHaveCount(1);
  });

  test('item details show variants; a project price is set, undone and cleared', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await page.getByTestId('catalog-search').fill('2x4');
    await catalog(page).locator('.catalog-item').first().click();
    const detail = page.getByTestId('catalog-detail');
    await expect(detail).toBeVisible();
    const row = detail.locator('tbody tr').first();
    const price = row.getByRole('textbox');

    await price.fill('banana');
    await price.press('Enter');
    await expect(price).toHaveAttribute('aria-invalid', 'true');

    await price.fill('9.99');
    await price.press('Enter');
    const overrides = () =>
      page.evaluate(
        () =>
          (
            window as unknown as {
              __homecad: { store: { getDoc(): { catalog: { priceOverrides?: unknown[] } } } };
            }
          ).__homecad.store.getDoc().catalog.priceOverrides ?? [],
      );
    await expect.poll(async () => (await overrides()).length).toBe(1);
    expect(JSON.stringify(await overrides())).toContain('9.99');

    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await overrides()).length).toBe(0);
    await expect(price).toHaveValue('');

    await price.fill('5');
    await price.press('Enter');
    await expect.poll(async () => (await overrides()).length).toBe(1);
    await price.fill('');
    await price.press('Enter');
    await expect.poll(async () => (await overrides()).length).toBe(0);
  });

  test('"Use for placing" marks the item the Place tool will use', async ({ page }) => {
    await open(page, '/?testhooks');
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await page.getByTestId('catalog-search').fill('brick');
    await catalog(page).locator('.catalog-item').first().click();
    await page.getByTestId('catalog-use').click();
    await expect(page.getByTestId('catalog-use')).toHaveText('✓ Will be placed');
    const active = await page.evaluate(
      () =>
        (
          window as unknown as {
            __homecad: { getSnapshot(): { activeCatalogItemId: string | null } };
          }
        ).__homecad.getSnapshot().activeCatalogItemId,
    );
    expect(active).toContain('brick');
    await page.getByTestId('catalog-use').click();
    await expect(page.getByTestId('catalog-use')).toHaveText('Use for placing');
  });
});
