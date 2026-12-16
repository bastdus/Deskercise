import { CountSchema, UuidSchema } from './primitives';
import { CarryOverSchema } from './summary';
import { z } from './zod';

/** Lifetime totals of one device, kept in the `aggregates` table under `totals`. */
export const DeviceTotalsSchema = z.object({
  breaks: CountSchema,
  countedBreaks: CountSchema,
  exercises: CountSchema,
  activeSeconds: CountSchema,
  sessionXp: CountSchema,
  bonusXp: CountSchema,
});
export type DeviceTotals = z.infer<typeof DeviceTotalsSchema>;

export const TotalsSchema = z.object({ devices: z.record(UuidSchema, DeviceTotalsSchema) });
export type Totals = z.infer<typeof TotalsSchema>;

export const EMPTY_TOTALS: Totals = { devices: {} };

/** Frozen per-device progress restored from the mirror (`aggregates` key `carryOver`). */
export const CarryOverMapSchema = z.record(UuidSchema, CarryOverSchema);
export type CarryOverMap = z.infer<typeof CarryOverMapSchema>;
