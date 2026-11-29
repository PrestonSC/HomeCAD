import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

const IN = 25.4;

/** Adds the 12' × 16' reference deck through the real command bus, the way the creation tool will. */
async function addDeck(page: Page, params: Record<string, unknown> = {}): Promise<string> {
  return page.evaluate(
    ({ params, IN }) => {
      type App = {
        store: { getDoc(): { phases: Array<{ id: string; kind: string }> } };
        bus: { dispatch(c: unknown): { ok: boolean; error?: { message: string } } };
      };
      const app = (window as unknown as { __homecad: App }).__homecad;
      const phase = app.store.getDoc().phases.find((p) => p.kind === 'new')!.id;
      const id = '01JE5HC0DEDECK00000000000A';
      const r = app.bus.dispatch({
        type: 'assembly.create',
        payload: {
          assembly: {
            id,
            type: 'deck',
            name: 'Back deck',
            typeVersion: 1,
            phaseCreatedId: phase,
            host: { kind: 'site' },
            placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            params: {
              outline: {
                outer: [
                  { x: 0, y: 0 },
                  { x: 192 * IN, y: 0 },
                  { x: 192 * IN, y: 144 * IN },
                  { x: 0, y: 144 * IN },
                ],
              },
              height: 36 * IN,
              ...params,
            },
            relations: [],
            overrides: {},
          },
        },
      });
      if (!r.ok) throw new Error(r.error?.message);
      return id;
    },
    { params, IN },
  );
}

const vp = (page: Page) => page.getByTestId('viewport-3d');

test.describe('assemblies', () => {
  test('a deck assembly is drawn, listed for purchase and changes with its parameters', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await addDeck(page);
    // the viewport shows the generated parts (joists, decking, posts, tubes…): well over a hundred
    await expect
      .poll(async () => Number(await vp(page).getAttribute('data-parts')), { timeout: 15_000 })
      .toBeGreaterThan(60);
    await page.getByRole('tab', { name: 'Material List' }).click();
    const panel = page.getByTestId('panel-materials');
    await expect(panel).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
    await expect(panel.locator('tr[data-line^="decking.pt.5_4x6"]').first()).toBeVisible();
    await expect(panel.locator('tr[data-line^="pt-lumber.gc.2x8"]').first()).toBeVisible();

    const before = Number(await vp(page).getAttribute('data-parts'));
    // a wider deck: more joists and boards, and the viewport follows
    await page.evaluate(() => {
      const app = (window as unknown as { __homecad: { bus: { dispatch(c: unknown): unknown } } })
        .__homecad;
      app.bus.dispatch({
        type: 'assembly.updateParams',
        payload: {
          id: '01JE5HC0DEDECK00000000000A',
          patch: {
            outline: {
              outer: [
                { x: 0, y: 0 },
                { x: 240 * 25.4, y: 0 },
                { x: 240 * 25.4, y: 144 * 25.4 },
                { x: 0, y: 144 * 25.4 },
              ],
            },
          },
        },
      });
    });
    await expect
      .poll(async () => Number(await vp(page).getAttribute('data-parts')))
      .toBeGreaterThan(before);
  });

  test('a bad parameter is a problem in the Problems panel, and the deck stays', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    const id = await addDeck(page);
    await page.evaluate((id) => {
      const app = (window as unknown as { __homecad: { bus: { dispatch(c: unknown): unknown } } })
        .__homecad;
      app.bus.dispatch({ type: 'assembly.updateParams', payload: { id, patch: { height: -5 } } });
    }, id);
    await page.getByRole('tab', { name: 'Problems' }).click();
    await expect(page.getByTestId('panel-problems')).toContainText(/height/i, { timeout: 15_000 });
    // the deck is still there (the last good result is kept)
    expect(Number(await vp(page).getAttribute('data-parts'))).toBeGreaterThan(60);
  });
});
