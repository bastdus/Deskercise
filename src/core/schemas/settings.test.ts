import { describe, expect, it } from 'vitest';
import { createDefaultSettings, SettingsSchema, SettingsWire } from './settings';
import { z } from './zod';

const NOW = Date.UTC(2026, 11, 15, 9);
const PROGRAMS = ['0199a8e0-0000-7000-8000-100000000001'];

describe('settings', () => {
  it('provides valid defaults', () => {
    const settings = createDefaultSettings(NOW, PROGRAMS);
    expect(settings.goal.dailyBreaks).toBe(6);
    expect(settings.reminders).toMatchObject({ intervalMinutes: 45, maxPerDay: 10 });
    expect(settings.workday).toMatchObject({ start: '09:00', end: '18:00', lunch: { start: '12:30', end: '13:30' } });
    expect(settings.backup).toMatchObject({ auto: true, everyDays: 7 });
    expect(settings.sync.enabled).toBe(false);
    expect(settings.programs.activeIds).toEqual(PROGRAMS);
  });

  it('round-trips through the exchange format', () => {
    const settings = createDefaultSettings(NOW, PROGRAMS);
    const encoded = z.encode(SettingsWire, settings);
    expect(encoded.general.updatedAt).toBe('2026-12-15T09:00:00.000Z');
    expect(SettingsWire.parse(encoded)).toEqual(settings);
  });

  it('rejects inconsistent sections', () => {
    const settings = createDefaultSettings(NOW, PROGRAMS);
    const withWorkday = (workday: object) =>
      SettingsSchema.safeParse({ ...settings, workday: { ...settings.workday, ...workday } });
    expect(withWorkday({ start: '18:00', end: '09:00' }).success).toBe(false);
    expect(withWorkday({ lunch: { start: '13:30', end: '12:30' } }).success).toBe(false);
    expect(withWorkday({ days: [1, 1] }).success).toBe(false);
    expect(withWorkday({ lunch: null }).success).toBe(true);
    expect(SettingsSchema.safeParse({ ...settings, programs: { ...settings.programs, activeIds: [] } }).success).toBe(
      false,
    );
  });

  it('keeps unknown languages so newer backups still import', () => {
    const settings = createDefaultSettings(NOW, PROGRAMS);
    expect(SettingsSchema.safeParse({ ...settings, general: { ...settings.general, language: 'nl' } }).success).toBe(
      true,
    );
  });
});
