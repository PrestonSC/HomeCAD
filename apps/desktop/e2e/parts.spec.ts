import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

const vp = (page: Page) => page.getByTestId('viewport-3d');
const attr = async (page: Page, name: string): Promise<number> =>
  Number(await vp(page).getAttribute(name));

/** Places `count` bricks (or any seed unit item) in a grid through the real command bus. */
async function placeParts(page: Page, count: number, startAt = 0): Promise<string[]> {
  return page.evaluate(
    ({ count, startAt }) => {
      type App = {
        store: {
          getDoc(): { phases: Array<{ id: string; kind: string }>; parts: Record<string, unknown> };
        };
        bus: { dispatch(c: unknown): { ok: boolean; error?: { message: string } } };
      };
      const app = (window as unknown as { __homecad: App }).__homecad;
      const phase = app.store.getDoc().phases.find((p) => p.kind === 'new')!.id;
      const ids: string[] = [];
      for (let i = startAt; i < startAt + count; i++) {
        const id = String(i).padStart(26, '0'); // a valid ULID: 26 Crockford digits
        ids.push(id);
        const r = app.bus.dispatch({
          type: 'part.create',
          payload: {
            part: {
              id,
              phaseCreatedId: phase,
              catalogItemId: 'masonry.brick.modular',
              transform: {
                position: { x: (i % 40) * 250, y: Math.floor(i / 40) * 120, z: 0 },
                rotation: { x: 0, y: 0, z: 0, w: 1 },
              },
              dims: { kind: 'unit' },
              ops: [],
            },
          },
        });
        if (!r.ok) throw new Error(`part.create failed for ${id}: ${r.error?.message}`);
      }
      return ids;
    },
    { count, startAt },
  );
}

test.describe('parts in the viewport', () => {
  test('placed parts appear in a few instanced batches, not one object each', async ({ page }) => {
    await open(page, '/?testhooks');
    await expect(vp(page)).toHaveAttribute('data-parts', '0');
    await placeParts(page, 1000);
    await expect(vp(page)).toHaveAttribute('data-parts', '1000');
    // one shape and one material: a single draw call for a thousand bricks
    await expect(vp(page)).toHaveAttribute('data-batches', '1');
  });

  test('adding parts to a populated scene only writes the new ones', async ({ page }) => {
    await open(page, '/?testhooks');
    await placeParts(page, 1000);
    await expect(vp(page)).toHaveAttribute('data-parts', '1000');
    await placeParts(page, 500, 1000);
    await expect(vp(page)).toHaveAttribute('data-parts', '1500');
    expect(await attr(page, 'data-last-added')).toBe(500);
    expect(await attr(page, 'data-last-written')).toBe(500);
  });

  test('moving one part, deleting and undoing touch only that part', async ({ page }) => {
    await open(page, '/?testhooks');
    await placeParts(page, 300);
    await expect(vp(page)).toHaveAttribute('data-parts', '300');

    await page.evaluate(() => {
      const app = (window as unknown as { __homecad: { bus: { dispatch(c: unknown): unknown } } })
        .__homecad;
      app.bus.dispatch({
        type: 'part.place',
        payload: {
          id: '00000000000000000000000005',
          transform: { position: { x: 9, y: 9, z: 9 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
        },
      });
    });
    await expect.poll(() => attr(page, 'data-last-written')).toBe(1);
    expect(await attr(page, 'data-last-added')).toBe(0);

    await page.keyboard.press('Control+z');
    await expect.poll(() => attr(page, 'data-last-written')).toBe(1);
    await expect(vp(page)).toHaveAttribute('data-parts', '300');

    await page.evaluate(() => {
      const app = (window as unknown as { __homecad: { bus: { dispatch(c: unknown): unknown } } })
        .__homecad;
      app.bus.dispatch({ type: 'part.delete', payload: { ids: ['00000000000000000000000299'] } });
    });
    await expect(vp(page)).toHaveAttribute('data-parts', '299');
    expect(await attr(page, 'data-last-removed')).toBe(1);
    expect(await attr(page, 'data-last-written')).toBe(0); // the last instance: nothing to move
  });

  test('parts survive a switch to the Plan tab and back; frame-all fits them', async ({ page }) => {
    await open(page, '/?testhooks');
    await placeParts(page, 200);
    await expect(vp(page)).toHaveAttribute('data-parts', '200');
    await page.keyboard.press('Control+2');
    await page.keyboard.press('Control+1');
    await expect(vp(page)).toHaveAttribute('data-parts', '200');
    const before = await attr(page, 'data-distance');
    await page.keyboard.press('f');
    await expect.poll(() => attr(page, 'data-distance')).not.toBe(before);
    expect(await attr(page, 'data-distance')).toBeLessThan(before); // 10 m of bricks is smaller than the default 30 m lot
  });

  test('the scene is actually drawn (parts change the pixels)', async ({ page }) => {
    await open(page, '/?testhooks');
    await page.keyboard.press('1');
    await expect(vp(page)).toHaveAttribute('data-view', 'top');
    const shot = async (): Promise<string> => (await vp(page).screenshot()).toString('base64');
    const empty = await shot();
    await placeParts(page, 400);
    await page.keyboard.press('f');
    await expect.poll(async () => (await shot()) !== empty).toBe(true);
  });
});
