import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Many tests simulate months or years, and run in parallel: the default 5 s fails on a loaded machine.
    testTimeout: 30_000,
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts', 'tools/**/*.test.ts'],
  },
});
