/* global window -- used inside page.evaluate / waitForFunction callbacks, which run in the browser */
// Runs the rendering benchmark in Chromium and prints/saves the JSON report.
//   pnpm bench:web                 headless (software GL unless the machine exposes a GPU to headless Chromium)
//   pnpm bench:web -- --headed     real window: use this on a machine with a GPU
//   options: --seconds=8  --instances=50000  --dpr=1  --warmup=60
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .filter((a) => a.startsWith('--'))
    .map((a) => {
      const [k, v] = a.slice(2).split('=');
      return [k, v ?? true];
    }),
);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = 4180;

const server = spawn('pnpm', ['exec', 'vite', 'preview', '--port', String(port), '--strictPort'], {
  cwd: root,
  stdio: 'ignore',
  shell: process.platform === 'win32',
});
const stop = () => server.kill();
process.on('exit', stop);

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`http://localhost:${port}/`)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('preview server did not start (run `pnpm build` first)');
}

try {
  await waitForServer();
  const browser = await chromium.launch({
    headless: !args.headed,
    ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    args: [
      '--ignore-gpu-blocklist',
      '--enable-unsafe-swiftshader',
      ...(args.headed ? [] : ['--use-angle=swiftshader']),
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const qs = new URLSearchParams({ bench: '1', seconds: String(args.seconds ?? 8) });
  if (args.instances) qs.set('instances', String(args.instances));
  if (args.dpr) qs.set('dpr', String(args.dpr));
  if (args.warmup) qs.set('warmup', String(args.warmup));
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`http://localhost:${port}/?${qs}`);
  const seconds = Number(args.seconds ?? 8);
  await page.waitForFunction(() => window.__HOMECAD_BENCH__ !== undefined, null, {
    timeout: (seconds + 120) * 1000,
  });
  const report = await page.evaluate(() => window.__HOMECAD_BENCH__);
  await browser.close();

  const outDir = join(root, 'bench-results');
  mkdirSync(outDir, { recursive: true });
  const file = join(
    outDir,
    `web-${process.platform}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
  );
  writeFileSync(file, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.error(`\nsaved ${file}`);
} finally {
  stop();
}
