import type { Instant } from '../time/instant';
import { InstantCodec, type InstantKind, InstantSchema, LocaleSchema, TimeOfDaySchema, UuidSchema } from './primitives';
import { z } from './zod';

export const THEMES = ['system', 'light', 'dark'] as const;

const TimeRangeSchema = z
  .object({ start: TimeOfDaySchema, end: TimeOfDaySchema })
  .refine((range) => range.start < range.end, { error: 'time.endBeforeStart', path: ['end'] });

/**
 * Settings are split into sections. Each section has its own `updatedAt`, so backup merges (and
 * browser sync, planned) resolve conflicts per section (last writer wins) instead of overwriting
 * everything.
 */
function settingsSchema<I extends InstantKind>(instant: I) {
  return z.object({
    general: z.object({
      /** `auto` follows the browser. Unknown languages fall back to English at runtime. */
      language: z.union([z.literal('auto'), LocaleSchema]),
      theme: z.enum(THEMES),
      updatedAt: instant,
    }),
    workday: z
      .object({
        /** ISO weekdays: 1 = Monday … 7 = Sunday. */
        days: z
          .array(z.int().min(1).max(7))
          .min(1)
          .max(7)
          .refine((days) => new Set(days).size === days.length, { error: 'list.duplicates' }),
        /** Reminders stop then. The day starts when the user says so (D81). */
        end: TimeOfDaySchema,
        lunch: TimeRangeSchema.nullable(),
        updatedAt: instant,
      })
      .refine((workday) => !workday.lunch || workday.lunch.end <= workday.end, {
        error: 'time.lunchAfterEnd',
        path: ['lunch'],
      }),
    reminders: z.object({
      /** No reminder while the computer is idle (D79: the other reminder options are fixed). */
      skipWhenIdle: z.boolean(),
      updatedAt: instant,
    }),
    programs: z.object({
      activeIds: z.array(UuidSchema).min(1).max(10),
      updatedAt: instant,
    }),
    goal: z.object({
      /** Sessions a day: the goal, which also spaces the reminders out (D76). */
      dailyBreaks: z.int().min(1).max(16),
      updatedAt: instant,
    }),
    /** Weekly automatic backups, keeping the last 5 files (D79). */
    backup: z.object({ auto: z.boolean(), updatedAt: instant }),
  });
}

export const SettingsSchema = settingsSchema(InstantSchema);
export const SettingsWire = settingsSchema(InstantCodec);
export type Settings = z.output<typeof SettingsSchema>;
export type SettingsSection = keyof Settings;
export const SETTINGS_SECTIONS = Object.keys(SettingsSchema.shape) as [SettingsSection, ...SettingsSection[]];

/** Default settings. `activeProgramIds` come from the built-in content (core never reads files). */
export function createDefaultSettings(now: Instant, activeProgramIds: readonly string[]): Settings {
  return SettingsSchema.parse({
    general: { language: 'auto', theme: 'system', updatedAt: now },
    workday: {
      days: [1, 2, 3, 4, 5],
      end: '18:00',
      lunch: { start: '12:30', end: '13:30' },
      updatedAt: now,
    },
    reminders: { skipWhenIdle: true, updatedAt: now },
    programs: { activeIds: [...activeProgramIds], updatedAt: now },
    goal: { dailyBreaks: 6, updatedAt: now },
    backup: { auto: true, updatedAt: now },
  });
}
