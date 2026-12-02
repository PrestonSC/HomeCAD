/* eslint-disable @typescript-eslint/no-explicit-any -- these tests reach into the app through the test hook */
import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('a sloped ceiling: pitch it, and its recessed light grid follows the slope', async ({
  page,
}) => {
  await open(page, '/?testhooks');
  const id = String(700).padStart(26, '0');
  await page.evaluate((id) => {
    const app = (window as any).__homecad;
    const doc = app.store.getDoc();
    const r = app.bus.dispatch({
      type: 'assembly.create',
      payload: {
        assembly: {
          id,
          type: 'ceiling',
          name: 'Cathedral ceiling',
          typeVersion: 1,
          phaseCreatedId: doc.settings.currentPhaseId,
          host: { kind: 'site' },
          placement: { position: { x: 0, y: 0, z: 2438 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
          params: {
            outline: {
              outer: [
                { x: 0, y: 0 },
                { x: 5000, y: 0 },
                { x: 5000, y: 3600 },
                { x: 0, y: 3600 },
              ],
            },
          },
          relations: [],
          overrides: {},
        },
      },
    });
    if (!r.ok) throw new Error(r.error.message);
    app.selection.select([{ kind: 'assembly', id }], 'replace');
  }, id);
  await page.getByTestId('ceiling-pitch').selectOption('6');
  await expect
    .poll(() =>
      page.evaluate(
        (id) => (window as any).__homecad.store.getDoc().assemblies[id].placement.rotation.y,
        id,
      ),
    )
    .toBeLessThan(-0.1);
  await page.getByTestId('recessed-layout').click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          Object.values((window as any).__homecad.store.getDoc().assemblies).filter(
            (a: any) => a.type === 'ceilingFixture',
          ).length,
      ),
    )
    .toBeGreaterThan(5);
  // the lights further along the slope are higher: the trims' heights span about half the run
  await expect
    .poll(() =>
      page.evaluate(() => {
        const zs = (window as any).__homecad
          .parts()
          .parts.filter((p: any) => /#light$/.test(p.id))
          .map((p: any) => p.bbox.min.z);
        return Math.max(...zs) - Math.min(...zs);
      }),
    )
    .toBeGreaterThan(1000);
});
