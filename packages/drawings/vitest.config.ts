import { defineConfig } from 'vitest/config';

// The sheet tests build a whole house before they check anything, and a busy CI runner can take several times longer than a laptop.
export default defineConfig({ test: { testTimeout: 60_000, hookTimeout: 60_000 } });
