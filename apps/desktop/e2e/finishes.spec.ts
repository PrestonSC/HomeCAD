import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

const ID = (n: number): string => String(n).padStart(26, '0');

/** A 12 ft wall with a floor, through the real command bus, and the wall selected. */
async function seed(page: Page): Promise<void> {
  await page.evaluate(
    (id) => {
      type App = {
        store: { getDoc(): { phases: Array<{ id: string; kind: string }> } };
        bus: { dispatch(c: unknown): { ok: boolean; error?: { message: string } } };
        selection: { select(items: unknown[], mode: string): void };
      };
      const app = (window as unknown as { __homecad: App }).__homecad;
      const phase = app.store.getDoc().phases.find((p) => p.kind === 'new')!.id;
      const run = (c: unknown): void => {
        const r = app.bus.dispatch(c);
        if (!r.ok) throw new Error(r.error?.message);
      };
      const q = { x: 0, y: 0, z: 0, w: 1 };
      run({
        type: 'assembly.create',
        payload: {
          assembly: {
            id: id.wall,
            type: 'wall',
            name: 'Room wall',
            typeVersion: 1,
            phaseCreatedId: phase,
            host: { kind: 'site' },
            placement: { position: { x: 0, y: 0, z: 0 }, rotation: q },
            params: {
              length: 3657.6,
              height: 2438.4,
              layers: [{ kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' }],
            },
            relations: [],
            overrides: {},
          },
        },
      });
      app.selection.select([{ kind: 'assembly', id: id.wall }], 'replace');
    },
    { wall: ID(1) },
  );
}

test('paint a wall from its surfaces and see the paint in the material list', async ({ page }) => {
  await open(page, '/?testhooks');
  await seed(page);
  const surfaces = page.getByTestId('surfaces');
  await expect(surfaces).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('surface-row')).toHaveCount(2);
  await expect(surfaces).toContainText('Interior face');
  await expect(surfaces).toContainText('96 sq ft');

  await page.locator('[data-surface$="#interior"]').getByTestId('finish-paint').click();
  await expect(page.getByTestId('properties-assembly')).toContainText('paint');

  await page.getByRole('tab', { name: 'Material List' }).click();
  await expect(page.getByTestId('panel-materials')).toContainText(/eggshell/i, { timeout: 15_000 });
});
