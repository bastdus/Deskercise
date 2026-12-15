import { ContentIdSchema, CountSchema, InstantSchema, LocalDateSchema, UuidSchema } from './primitives';
import { SettingsSchema } from './settings';
import { z } from './zod';

export const MAX_DEVICES = 16;

/** A grow-only counter: one entry per device, merged by taking the maximum of each entry. */
export const GCounterSchema = z
  .record(UuidSchema, CountSchema)
  .refine((counter) => Object.keys(counter).length <= MAX_DEVICES, { error: 'devices.tooMany' });
export type GCounter = z.infer<typeof GCounterSchema>;

/**
 * A few kilobytes in `storage.local` (key `critical`) that let the app restore the essentials
 * if IndexedDB is evicted or corrupted (see docs/STORAGE.md §7).
 */
export const CriticalStateSchema = z.object({
  v: z.literal(1),
  deviceId: UuidSchema,
  writeSeq: CountSchema,
  updatedAt: InstantSchema,
  progress: z.object({
    xp: GCounterSchema,
    breaks: GCounterSchema,
    activeSeconds: GCounterSchema,
  }),
  streak: z.object({
    evaluatedThrough: LocalDateSchema,
    current: CountSchema,
    best: CountSchema,
    freezes: z.int().min(0).max(10),
    lastActiveDate: LocalDateSchema.optional(),
  }),
  /** Last 120 days, one bit per day, as hex; bit 0 is `anchor`, the most recent day. */
  recentActivity: z.object({
    anchor: LocalDateSchema,
    bits: z.string().regex(/^[0-9a-f]{0,30}$/),
  }),
  /** Unlocked badge ids (a grow-only set). */
  badges: z.array(ContentIdSchema).max(500),
  milestones: z.array(ContentIdSchema).max(100),
  settings: SettingsSchema,
  lastBackupAt: InstantSchema.optional(),
});
export type CriticalState = z.infer<typeof CriticalStateSchema>;
