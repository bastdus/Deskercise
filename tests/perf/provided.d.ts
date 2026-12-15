/** Values `vitest.perf.config.ts` provides to the perf suite (`inject`). */
import 'vitest';

declare module 'vitest' {
  export interface ProvidedContext {
    perfFactor: number;
    perfDataset: 'steady' | 'pre-rollup';
  }
}
