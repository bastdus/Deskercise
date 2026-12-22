import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
  // Gives tests the same aliases as the extension (`@/…`) and an in-memory fake `browser`.
  plugins: [WxtVitest()],
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['tests/setup/indexeddb.ts'],
    restoreMocks: true,
    // The heaviest tests take about 0.5 s alone, but over the default 5 s on a busy machine.
    testTimeout: 20_000,
    coverage: {
      provider: 'v8',
      // The 80 % gate applies to the pure core; other layers are covered by integration and E2E tests.
      include: ['src/core/**/*.ts'],
      exclude: ['**/*.test.ts', '**/*.d.ts'],
      reporter: ['text', 'html', 'lcov'],
      thresholds: {
        lines: 80,
        branches: 80,
        functions: 80,
        statements: 80,
      },
    },
  },
});
