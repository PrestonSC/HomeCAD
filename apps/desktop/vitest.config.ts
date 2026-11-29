import { defineConfig } from 'vitest/config';

// Playwright specs live in e2e/ and run via `pnpm e2e`, not Vitest.
export default defineConfig({
  test: { include: ['src/**/*.test.{ts,tsx}'], passWithNoTests: true },
});
