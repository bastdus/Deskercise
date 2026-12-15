import {
  type CarryOverMap,
  CarryOverMapSchema,
  EMPTY_TOTALS,
  type StreakState,
  StreakStateSchema,
  type Totals,
  TotalsSchema,
} from '@/core/schemas/aggregates';
import { LocalDateSchema } from '@/core/schemas/primitives';
import { z } from '@/core/schemas/zod';
import type { LocalDate } from '@/core/time/local-date';
import type { DeskerciseDb } from './schema';

/**
 * Typed keys of the `aggregates` cache. Values are validated on read: a damaged row is treated as
 * missing and rebuilt, it never crashes a view.
 */
const AGGREGATE_SCHEMAS = {
  totals: TotalsSchema,
  carryOver: CarryOverMapSchema,
  streak: StreakStateSchema,
  /** Active days restored from the mirror after a data loss (their summaries are gone). */
  restoredActivity: z.array(LocalDateSchema).max(366),
} as const;

export interface AggregateValues {
  totals: Totals;
  carryOver: CarryOverMap;
  streak: StreakState;
  restoredActivity: LocalDate[];
}

export type AggregateKey = keyof AggregateValues;

export async function getAggregate<K extends AggregateKey>(
  db: DeskerciseDb,
  key: K,
): Promise<AggregateValues[K] | undefined> {
  const row = await db.aggregates.get(key);
  if (!row) {
    return undefined;
  }
  const parsed = AGGREGATE_SCHEMAS[key].safeParse(row.value);
  return parsed.success ? (parsed.data as AggregateValues[K]) : undefined;
}

export async function setAggregate<K extends AggregateKey>(
  db: DeskerciseDb,
  key: K,
  value: AggregateValues[K],
): Promise<void> {
  await db.aggregates.put({ key, value });
}

export async function getTotals(db: DeskerciseDb): Promise<Totals> {
  return (await getAggregate(db, 'totals')) ?? EMPTY_TOTALS;
}

export async function getCarryOver(db: DeskerciseDb): Promise<CarryOverMap> {
  return (await getAggregate(db, 'carryOver')) ?? {};
}
