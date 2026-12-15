export interface Measurement {
  name: string;
  p50: number;
  p95: number;
  budget: number;
}

const percentile = (sorted: readonly number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] ?? 0;

/**
 * 3 warm-up runs, then 15 measured runs (STORAGE §10). `prepare` runs before each run, outside
 * the timing (a new session to complete, say).
 */
export async function measure<T>(
  name: string,
  budget: number,
  run: (prepared: T) => Promise<unknown>,
  prepare: () => Promise<T> = async () => undefined as T,
  { warmUp = 3, runs = 15 } = {},
): Promise<Measurement> {
  const times: number[] = [];
  for (let index = 0; index < warmUp + runs; index++) {
    const prepared = await prepare();
    const start = performance.now();
    await run(prepared);
    const elapsed = performance.now() - start;
    if (index >= warmUp) {
      times.push(elapsed);
    }
  }
  times.sort((a, b) => a - b);
  return { name, p50: percentile(times, 0.5), p95: percentile(times, 0.95), budget };
}

export function report(results: readonly Measurement[]): string {
  const rows = results.map(
    (result) =>
      `${result.p50 <= result.budget ? '✔' : '✖'} ${result.name.padEnd(34)} p50 ${result.p50.toFixed(1).padStart(7)} ms  p95 ${result.p95.toFixed(1).padStart(7)} ms  budget ${result.budget.toFixed(0).padStart(4)} ms`,
  );
  return rows.join('\n');
}
