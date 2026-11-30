import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const { version } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as {
  version: string;
};

// Playwright specs live in e2e/ and run via `pnpm e2e`, not Vitest.
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  test: { include: ['src/**/*.test.{ts,tsx}'], passWithNoTests: true },
});
