import type { Instant } from '../time/instant';
import { TEXT_LIMITS } from './library';
import {
  ContentIdSchema,
  HostnameSchema,
  InstantCodec,
  type InstantKind,
  InstantSchema,
  LocaleSchema,
  TimeOfDaySchema,
  UuidSchema,
} from './primitives';
import { plainText } from './text';
import { SHARE_FORMATS } from './vocabulary';
import { z } from './zod';

export { SHARE_FORMATS };

export const THEMES = ['system', 'light', 'dark'] as const;
export const MOTION_PREFERENCES = ['system', 'reduced', 'full'] as const;
export const PROGRAM_ROTATIONS = ['sequential', 'random', 'balanced'] as const;

const TimeRangeSchema = z
  .object({ start: TimeOfDaySchema, end: TimeOfDaySchema })
  .refine((range) => range.start < range.end, { error: 'time.endBeforeStart', path: ['end'] });

/**
 * Settings are split into sections. Each section has its own `updatedAt`, so browser sync and
 * backup merges resolve conflicts per section (last writer wins) instead of overwriting everything.
 */
function settingsSchema<I extends InstantKind>(instant: I) {
  return z.object({
    general: z.object({
      /** `auto` follows the browser. Unknown languages fall back to English at runtime. */
      language: z.union([z.literal('auto'), LocaleSchema]),
      theme: z.enum(THEMES),
      motion: z.enum(MOTION_PREFERENCES),
      sounds: z.boolean(),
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
        start: TimeOfDaySchema,
        end: TimeOfDaySchema,
        lunch: TimeRangeSchema.nullable(),
        updatedAt: instant,
      })
      .refine((workday) => workday.start < workday.end, { error: 'time.endBeforeStart', path: ['end'] }),
    reminders: z.object({
      intervalMinutes: z.int().min(15).max(240),
      maxPerDay: z.int().min(1).max(24),
      snoozeMinutes: z.int().min(5).max(60),
      skipWhenIdle: z.boolean(),
      idleThresholdMinutes: z.int().min(1).max(60),
      openIn: z.enum(['window', 'tab']),
      requireInteraction: z.boolean(),
      endOfDayRecap: z.boolean(),
      updatedAt: instant,
    }),
    programs: z.object({
      activeIds: z.array(UuidSchema).min(1).max(10),
      rotation: z.enum(PROGRAM_ROTATIONS),
      updatedAt: instant,
    }),
    goal: z.object({
      /** Counted breaks per workday. The effective goal never exceeds `reminders.maxPerDay`. */
      dailyBreaks: z.int().min(1).max(16),
      updatedAt: instant,
    }),
    share: z.object({
      nickname: plainText(TEXT_LIMITS.nickname).optional(),
      showNickname: z.boolean(),
      mastodonInstance: HostnameSchema.optional(),
      defaultFormat: z.enum(SHARE_FORMATS),
      updatedAt: instant,
    }),
    cosmetics: z.object({
      pot: ContentIdSchema,
      accessory: ContentIdSchema.nullable(),
      cardTheme: ContentIdSchema,
      confetti: ContentIdSchema,
      soundSet: ContentIdSchema,
      updatedAt: instant,
    }),
    backup: z.object({
      auto: z.boolean(),
      everyDays: z.int().min(1).max(30),
      keep: z.int().min(1).max(20),
      compress: z.boolean(),
      updatedAt: instant,
    }),
    sync: z.object({ enabled: z.boolean(), updatedAt: instant }),
    retention: z.object({
      /** Months of detailed history kept before daily roll-up. */
      detailMonths: z.union([z.int().min(3).max(120), z.literal('forever')]),
      updatedAt: instant,
    }),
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
    general: { language: 'auto', theme: 'system', motion: 'system', sounds: false, updatedAt: now },
    workday: {
      days: [1, 2, 3, 4, 5],
      start: '09:00',
      end: '18:00',
      lunch: { start: '12:30', end: '13:30' },
      updatedAt: now,
    },
    reminders: {
      intervalMinutes: 45,
      maxPerDay: 10,
      snoozeMinutes: 10,
      skipWhenIdle: true,
      idleThresholdMinutes: 5,
      openIn: 'window',
      requireInteraction: false,
      endOfDayRecap: false,
      updatedAt: now,
    },
    programs: { activeIds: [...activeProgramIds], rotation: 'balanced', updatedAt: now },
    goal: { dailyBreaks: 6, updatedAt: now },
    share: { showNickname: false, defaultFormat: 'square', updatedAt: now },
    cosmetics: {
      pot: 'terracotta',
      accessory: null,
      cardTheme: 'classic',
      confetti: 'classic',
      soundSet: 'chime',
      updatedAt: now,
    },
    backup: { auto: true, everyDays: 7, keep: 5, compress: true, updatedAt: now },
    sync: { enabled: false, updatedAt: now },
    retention: { detailMonths: 12, updatedAt: now },
  });
}
