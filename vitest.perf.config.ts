import { resolve } from 'node:path';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

/**
 * Performance budgets on real Chromium IndexedDB (docs/STORAGE.md §10, D14): the background code
 * runs in a browser page against a synthetic history. `pnpm test:perf`.
 */
export default defineConfig({
  // WXT's Vitest plugin is Node-only; the background code under test only needs the `@` alias.
  resolve: { alias: { '@': resolve(import.meta.dirname, 'src') } },
  test: {
    include: ['tests/perf/**/*.perf.ts'],
    // The budget report is printed even when every budget holds.
    silent: false,
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      instances: [{ browser: 'chromium' }],
    },
    // Seeding the history takes a while; the nightly pre-rollup run much longer.
    testTimeout: 30 * 60_000,
    hookTimeout: 30 * 60_000,
    provide: {
      perfFactor: Number(process.env.PERF_BUDGET_FACTOR ?? '1'),
      perfDataset: process.env.PERF_DATASET === 'pre-rollup' ? 'pre-rollup' : 'steady',
    },
  },
});
