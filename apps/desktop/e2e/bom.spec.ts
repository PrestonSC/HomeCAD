import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

/** Places 10 studs of 2 430 mm (an 8 mm spare each) and one plywood sheet, through the real command bus. */
async function seed(page: Page): Promise<void> {
  await page.evaluate(() => {
    type App = {
      store: { getDoc(): { phases: Array<{ id: string; kind: string }> } };
      bus: { dispatch(c: unknown): { ok: boolean; error?: { message: string } } };
    };
    const app = (window as unknown as { __homecad: App }).__homecad;
    const phase = app.store.getDoc().phases.find((p) => p.kind === 'new')!.id;
    const add = (n: number, item: string, dims: unknown): void => {
      const r = app.bus.dispatch({
        type: 'part.create',
        payload: {
          part: {
            id: String(n).padStart(26, '0'),
            phaseCreatedId: phase,
            catalogItemId: item,
            transform: {
              position: { x: n * 100, y: 0, z: 0 },
              rotation: { x: 0, y: 0, z: 0, w: 1 },
            },
            dims,
            ops: [],
          },
        },
      });
      if (!r.ok) throw new Error(r.error?.message);
    };
    for (let i = 1; i <= 10; i++) add(i, 'lumber.spf.2x4', { kind: 'linear', length: 2430 });
    add(11, 'sheet.plywood.cdx.3_4', {
      kind: 'sheet',
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: 1219, y: 0 },
          { x: 1219, y: 610 },
          { x: 0, y: 610 },
        ],
      },
    });
  });
}

const materials = (page: Page) => page.getByTestId('panel-materials');
const ready = async (page: Page) =>
  expect(materials(page)).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
const studRow = (page: Page) => materials(page).locator('tr[data-line^="lumber.spf.2x4"]');

test.describe('material list and cut list', () => {
  test('lists what to buy, follows edits, and applies a waste override', async ({ page }) => {
    await open(page, '/?testhooks');
    await seed(page);
    await page.getByRole('tab', { name: 'Material List' }).click();
    await ready(page);
    await expect(materials(page).getByTestId('bom-table')).toBeVisible();
    await expect(studRow(page)).toHaveCount(1);
    // 8 mm spare per stud covers none of the 5% allowance, so one more is bought: 10 + 1
    await expect(studRow(page).getByTestId('bom-qty')).toContainText('11');
    await materials(page).getByRole('searchbox', { name: 'Filter lines' }).fill('plywood');
    await expect(materials(page).locator('tr[data-line]')).toHaveCount(1);
    await materials(page).getByRole('searchbox', { name: 'Filter lines' }).fill('');

    await studRow(page).getByTestId('bom-waste').fill('0');
    await page.keyboard.press('Enter');
    await expect(studRow(page).getByTestId('bom-qty')).toContainText('10');

    // an edit to the model updates the list
    await page.evaluate(() => {
      const app = (window as unknown as { __homecad: { bus: { dispatch(c: unknown): unknown } } })
        .__homecad;
      app.bus.dispatch({ type: 'part.delete', payload: { ids: ['00000000000000000000000001'] } });
    });
    await expect(studRow(page).getByTestId('bom-qty')).toContainText('9');
  });

  test('a line shows what uses it and selects those parts', async ({ page }) => {
    await open(page, '/?testhooks');
    await seed(page);
    await page.getByRole('tab', { name: 'Material List' }).click();
    await ready(page);
    await studRow(page).getByRole('button', { name: /2x4/ }).click();
    await expect(page.getByTestId('bom-usage')).toBeVisible();
    await page.getByTestId('bom-select-parts').click();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                __homecad: { selection: { selection: { items: unknown[] } } };
              }
            ).__homecad.selection.selection.items.length,
        ),
      )
      .toBe(10);
  });

  test('a saved scope is kept in the file', async ({ page }) => {
    await open(page, '/?testhooks');
    await seed(page);
    await page.getByRole('tab', { name: 'Material List' }).click();
    await ready(page);
    await page.getByTestId('bom-groupby').selectOption('department');
    await page.getByTestId('bom-save-scope').click();
    await page.getByTestId('bom-scope-name').fill('Framing');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('bom-scope')).toContainText('Framing');
    const saved = await page.evaluate(() =>
      Object.values(
        (
          window as unknown as {
            __homecad: {
              store: {
                getDoc(): { materialScopes: Record<string, { name: string; groupBy: string }> };
              };
            };
          }
        ).__homecad.store.getDoc().materialScopes,
      ),
    );
    expect(saved).toEqual([expect.objectContaining({ name: 'Framing', groupBy: 'department' })]);
  });

  test('the cut list draws each board and sheet, labelled', async ({ page }) => {
    await open(page, '/?testhooks');
    await seed(page);
    await page.getByRole('tab', { name: 'Cut List' }).click();
    await expect(page.getByTestId('panel-cutlist')).toHaveAttribute('data-status', 'ready', {
      timeout: 15_000,
    });
    // ten identical boards are one pattern with a count, not ten drawings
    await expect(page.getByTestId('cut-bar')).toHaveCount(1);
    await expect(page.getByTestId('cut-pattern')).toHaveAttribute('data-count', '10');
    await expect(page.getByTestId('cut-sheet')).toHaveCount(1);
    // a sheet is drawn lying down, never a tower, and says how big each piece is
    const sheet = page.getByTestId('cut-sheet');
    const box = (await sheet.boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(305);
    expect(box.width).toBeGreaterThan(box.height);
    await expect(sheet.locator('text').first()).toContainText('×');
    await expect(page.getByTestId('cut-bar').first().locator('[data-piece]')).toHaveCount(1);
    await expect(
      page.getByTestId('cut-bar').first().locator('[data-piece]').first(),
    ).toHaveAttribute('data-piece', /^P-\d\d$/);
  });

  test('Send to phone explains a build without a Supabase address', async ({ page }) => {
    await open(page, '/?testhooks&nofsa');
    await seed(page);
    await page.getByRole('tab', { name: 'Material List' }).click();
    await ready(page);
    await page.getByTestId('bom-publish').click();
    await expect(page.getByTestId('dialog-publish')).toBeVisible();
    await expect(page.getByTestId('publish-unconfigured')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('dialog-publish')).toHaveCount(0);
  });

  test('exports CSV, JSON and PDF files', async ({ page }) => {
    await open(page, '/?testhooks&nofsa');
    await seed(page);
    await page.getByRole('tab', { name: 'Material List' }).click();
    await ready(page);
    const get = async (testId: string) => {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByTestId(testId).click(),
      ]);
      return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
    };
    const csv = await get('bom-export-csv');
    expect(csv.name).toBe('Untitled-project-material-list.csv');
    expect(csv.bytes.toString('utf8')).toContain('Item,Variant');
    const json = await get('bom-export-json');
    expect(JSON.parse(json.bytes.toString('utf8')).lines.length).toBe(2);
    const pdf = await get('bom-export-pdf');
    expect(pdf.name).toBe('Untitled-project-material-list.pdf');
    expect(pdf.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });
});
