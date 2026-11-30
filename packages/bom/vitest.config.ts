import { defineConfig } from 'vitest/config';

// Some tests build a large scene or a whole house, and a busy CI runner can take several times longer than a laptop.
export default defineConfig({ test: { testTimeout: 60_000, hookTimeout: 60_000 } });
