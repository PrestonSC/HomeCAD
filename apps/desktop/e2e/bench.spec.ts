import { expect, test } from '@playwright/test';

// A tiny run of the P2-01 benchmark: proves the harness works in CI. It does not assert on speed (CI has no GPU).
test('rendering benchmark runs and reports', async ({ page }) => {
  await page.goto('/?bench=1&seconds=1&instances=3000&warmup=2');
  await page.waitForFunction(() => window.__HOMECAD_BENCH__ !== undefined, null, {
    timeout: 90_000,
  });
  const r = await page.evaluate(() => window.__HOMECAD_BENCH__!);
  expect(r.schema).toBe(1);
  expect(r.runtime).toBe('web');
  expect(r.webgl?.version).toContain('WebGL 2');
  expect(r.scene).toMatchObject({
    instances: 3000,
    geometries: 20,
    materials: 3,
    batches: 60,
    drawCalls: 60,
  });
  expect(r.scene.triangles).toBe(3000 * 12);
  expect(r.orbit.frames).toBeGreaterThan(0);
  expect(r.orbit.avgFps).toBeGreaterThan(0);
  expect(r.uncapped.fps).toBeGreaterThan(0);
  expect(['pass', 'marginal', 'fail']).toContain(r.verdict);
  await expect(page.getByTestId('bench-summary')).toContainText('verdict:');
});
