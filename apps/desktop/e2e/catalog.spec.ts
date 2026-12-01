import { expect, test, type Page } from '@playwright/test';
import { open, waitForAppFile } from './helpers';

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
    // clicking an item chooses it for placing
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

test.describe('seeing an item and where its price comes from', () => {
  test('clicking an item shows a picture of it you can turn, and says its price is an estimate', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await page.getByTestId('catalog-search').fill('french door refrigerator');
    await catalog(page).locator('.catalog-item').first().click();
    const preview = page.getByTestId('item-preview');
    await expect(preview).toBeVisible();
    await expect(preview).toHaveAttribute('data-kind', 'solid');
    expect(Number(await preview.getAttribute('data-triangles'))).toBeGreaterThan(50);
    // turning it redraws the picture
    const canvas = preview.locator('canvas');
    await canvas.scrollIntoViewIfNeeded();
    const before = await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + 100, box.y + 100);
    await page.mouse.down();
    await page.mouse.move(box.x + 180, box.y + 110, { steps: 4 });
    await page.mouse.up();
    expect(await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL())).not.toBe(before);
    // where the price comes from
    await expect(page.getByTestId('catalog-detail')).toContainText('Placeholder estimate');
    await page.getByTestId('catalog-more').locator('summary').first().click();
    await page.getByTestId('catalog-prices').locator('summary').click();
    await expect(page.getByTestId('catalog-prices')).toContainText('not live store prices');
  });
});

test.describe('furniture, appliances and items of your own', () => {
  test('the built-in catalog has beds, dressers, TVs and appliances', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Catalog' }).click();
    for (const [q, re] of [
      ['queen', /queen/i],
      ['dresser', /dresser/i],
      ['television 55', /55"/],
      ['refrigerator', /refrigerator/i],
    ] as const) {
      await page.getByTestId('catalog-search').fill(q);
      await expect(catalog(page).locator('.catalog-item').first()).toContainText(re);
    }
    await page.getByTestId('catalog-search').fill('');
    const options = await page.getByTestId('catalog-category').locator('option').allInnerTexts();
    expect(options.join('|')).toMatch(/furniture/);
    expect(options.join('|')).toMatch(/appliance/);
  });

  test('New item makes a piece of your own, with its size, and it can be removed again', async ({
    page,
  }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await page.getByTestId('catalog-more').locator('summary').first().click();
    await page.getByTestId('catalog-new-item').click();
    await page.getByTestId('custom-create').click();
    await expect(page.getByTestId('custom-error')).toContainText('name');
    await page.getByTestId('custom-name').fill('Test workbench');
    await page.getByTestId('custom-width').fill("7'");
    await page.getByTestId('custom-keep').uncheck(); // only for this project
    await page.getByTestId('custom-create').click();
    await expect(page.getByTestId('dialog-custom-item')).toHaveCount(0);
    await page.getByTestId('catalog-search').fill('Test workbench');
    await page.getByTestId('catalog-item-custom.test-workbench').click();
    await expect(page.getByTestId('catalog-detail')).toContainText('custom.test-workbench');
    await page.getByTestId('catalog-remove').click();
    await page.getByTestId('catalog-search').fill('Test workbench');
    await expect(page.getByTestId('catalog-count')).toHaveText('No items match.');
  });

  test('Make my own version starts from an existing item', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await page.getByTestId('catalog-search').fill('dresser, six');
    await page.locator('.catalog-item').first().click();
    await page.getByTestId('catalog-copy').click();
    await expect(page.getByTestId('custom-name')).toHaveValue(/\(mine\)/);
    await expect(page.getByTestId('custom-width')).toHaveValue(/5'/);
  });
});

test.describe('my library', () => {
  test('a made item is kept for every project: it is still there after a reload, and using it copies it into the project', async ({
    page,
  }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await page.getByTestId('catalog-more').locator('summary').first().click();
    await page.getByTestId('catalog-new-item').click();
    await page.getByTestId('custom-name').fill('Library bench');
    await page.getByTestId('custom-create').click();
    await waitForAppFile(page, 'user-library.json');
    await page.reload();
    await page.getByTestId('shell').waitFor();
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await page.getByTestId('catalog-search').fill('Library bench');
    await expect(catalog(page).locator('.catalog-item').first()).toContainText('Library bench');
    // using it puts a copy in the project, so the project file carries it
    await catalog(page).locator('.catalog-item').first().dblclick();
    await page.getByTestId('catalog-item-custom.library-bench').click();
    await expect(page.getByTestId('library-remove')).toBeVisible();
    await page.getByTestId('library-remove').click();
    await expect(page.getByTestId('library-save')).toBeVisible(); // it is still in the project
  });
});
