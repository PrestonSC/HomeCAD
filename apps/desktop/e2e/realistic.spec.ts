import { expect, test } from '@playwright/test';
import { open } from './helpers';
import { vp } from './scene-helpers';

const IN = 25.4;

test('the realistic look puts textures on wood and shows no shader errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (/Failed to load resource/.test(m.text())) return; // a missing icon is not a shader
    if (m.type() === 'error' || /Shader Error|THREE\.WebGLProgram/.test(m.text()))
      errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await open(page, '/?testhooks');
  await page.evaluate((IN) => {
    type App = {
      store: { getDoc(): { phases: Array<{ id: string; kind: string }> } };
      bus: { dispatch(c: unknown): { ok: boolean; error?: { message: string } } };
    };
    const app = (window as unknown as { __homecad: App }).__homecad;
    const phase = app.store.getDoc().phases.find((p) => p.kind === 'new')!.id;
    const r = app.bus.dispatch({
      type: 'assembly.create',
      payload: {
        assembly: {
          id: '01JE5HC0DEDECK00000000000A',
          type: 'deck',
          name: 'Deck',
          typeVersion: 1,
          phaseCreatedId: phase,
          host: { kind: 'site' },
          placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
          params: {
            outline: {
              outer: [
                { x: 0, y: 0 },
                { x: 144 * IN, y: 0 },
                { x: 144 * IN, y: 120 * IN },
                { x: 0, y: 120 * IN },
              ],
            },
            height: 36 * IN,
          },
          relations: [],
          overrides: {},
        },
      },
    });
    if (!r.ok) throw new Error(r.error?.message);
  }, IN);
  await expect
    .poll(async () => Number(await vp(page).getAttribute('data-parts')), { timeout: 15_000 })
    .toBeGreaterThan(40);

  await expect(vp(page)).not.toHaveAttribute('data-realistic', 'on');
  await page.getByTestId('viewport-realistic').click();
  await expect(vp(page)).toHaveAttribute('data-realistic', 'on');
  await expect
    .poll(async () => Number(await vp(page).getAttribute('data-textured')))
    .toBeGreaterThan(0);
  await page.waitForTimeout(800); // a few frames, so a shader that does not compile would have said so
  expect(errors).toEqual([]);

  await page.getByTestId('viewport-realistic').click();
  await expect(vp(page)).toHaveAttribute('data-realistic', 'off');
  await expect(vp(page)).toHaveAttribute('data-textured', '0');
  expect(errors).toEqual([]);
});
