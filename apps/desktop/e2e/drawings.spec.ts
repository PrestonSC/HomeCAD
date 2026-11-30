import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

const ID = (n: number): string => String(n).padStart(26, '0');

/** A 4 m × 3 m room of four walls on a level, through the real command bus. */
async function seedRoom(page: Page): Promise<void> {
  await page.evaluate(
    (ids) => {
      type App = {
        store: { getDoc(): { phases: Array<{ id: string; kind: string }> } };
        bus: { dispatch(c: unknown): { ok: boolean; error?: { message: string } } };
      };
      const app = (window as unknown as { __homecad: App }).__homecad;
      const phase = app.store.getDoc().phases.find((p) => p.kind === 'new')!.id;
      const run = (c: unknown): void => {
        const r = app.bus.dispatch(c);
        if (!r.ok) throw new Error(r.error?.message);
      };
      const q = { x: 0, y: 0, z: 0, w: 1 };
      run({
        type: 'structure.create',
        payload: {
          structure: {
            id: ids.s,
            name: 'House',
            kind: 'house',
            phaseCreatedId: phase,
            transform: { position: { x: 0, y: 0, z: 0 }, rotation: q },
            levelIds: [],
          },
        },
      });
      run({
        type: 'level.create',
        payload: {
          level: {
            id: ids.l,
            structureId: ids.s,
            name: 'Main floor',
            elevation: 0,
            height: 2771.775,
            defaultWallHeight: 2466.975,
            phaseCreatedId: phase,
          },
        },
      });
      const wall = (id: string, x: number, y: number, angle: number, length: number): void =>
        run({
          type: 'assembly.create',
          payload: {
            assembly: {
              id,
              type: 'wall',
              name: 'Wall',
              typeVersion: 1,
              phaseCreatedId: phase,
              host: { kind: 'level', levelId: ids.l },
              placement: {
                position: { x, y, z: 0 },
                rotation: { x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) },
              },
              params: { length },
              relations: [],
              overrides: {},
            },
          },
        });
      wall(ids.w1, 0, 0, 0, 4000);
      wall(ids.w2, 4000, 0, Math.PI / 2, 3000);
      wall(ids.w3, 4000, 3000, Math.PI, 4000);
      wall(ids.w4, 0, 3000, -Math.PI / 2, 3000);
    },
    { s: ID(1), l: ID(2), w1: ID(3), w2: ID(4), w3: ID(5), w4: ID(6) },
  );
}

test.describe('drawings: views, dimensions, sheets', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, '/?testhooks&nofsa');
    await seedRoom(page);
    await page.getByRole('tab', { name: 'Views' }).click();
  });

  test('makes a plan, dimensions it and shows the drawing', async ({ page }) => {
    await page.getByTestId(`add-plan-${ID(2)}`).click();
    await expect(page.getByTestId('view-row')).toHaveCount(1);
    await page.getByTestId('view-dimension').click();
    await page.getByTestId('view-open').click();
    const preview = page.getByTestId('drawing-preview');
    await expect(preview.locator('svg')).toBeVisible();
    // 4 m = 13'-1 1/2": the overall dimension reads in drafting style
    await expect(preview.locator('text', { hasText: /13'-1/ }).first()).toBeVisible();
    await page.getByTestId('drawing-close').click();
    await expect(page.getByTestId('dialog-drawing')).toHaveCount(0);
  });

  test('a section follows its "Cut at" box, and an elevation opens', async ({ page }) => {
    await page.getByTestId('add-elevation').click();
    await page.getByTestId('add-section').click();
    await expect(page.getByTestId('view-row')).toHaveCount(2);
    const section = page.locator('[data-testid="view-row"][data-kind="section"]');
    const box = section.getByRole('textbox', { name: 'Cut at' });
    const before = await box.inputValue();
    await box.fill("10'");
    await box.press('Enter');
    await expect(box).not.toHaveValue(before);
    await section.getByTestId('view-open').click();
    await expect(page.getByTestId('drawing-preview').locator('svg')).toBeVisible();
    await page.getByTestId('drawing-close').click();
    await page
      .locator('[data-testid="view-row"][data-kind="elevation"]')
      .getByTestId('view-open')
      .click();
    await expect(page.getByTestId('drawing-preview').locator('svg')).toBeVisible();
  });

  test('puts views on a sheet and exports it as a PDF', async ({ page }) => {
    await page.getByTestId(`add-plan-${ID(2)}`).click();
    await page.getByTestId('add-elevation').click();
    await page.getByTestId('add-sheet').click();
    await expect(page.getByTestId('sheet-row')).toHaveCount(1);
    await expect(page.getByTestId('sheet-row')).toContainText('A-101');
    await page.getByTestId('sheet-open').click();
    await expect(page.getByTestId('drawing-preview').locator('svg')).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('drawing-pdf').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.pdf$/);
    expect(
      readFileSync(await download.path())
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-');
  });
});
