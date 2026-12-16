import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Settings } from '@/core/schemas/settings';
import { readSettings } from '@/db/read/settings';
import { Checkbox, Field, Input, Select } from '@/ui/components/ui/field';
import { useCommand } from '@/ui/hooks/use-command';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { type WorkdayDraft, weekdayNames, withCurrent, workdayProblem } from './workday';

const TABLES = ['settings'] as const;
const INTERVALS = [20, 30, 45, 60, 90, 120];
const SNOOZES = [5, 10, 15, 30];
const DEFAULT_LUNCH = { start: '12:30', end: '13:30' };

type ReminderChoices = Pick<
  Settings['reminders'],
  'intervalMinutes' | 'snoozeMinutes' | 'skipWhenIdle' | 'openIn' | 'requireInteraction' | 'maxPerDay'
>;

/** Work hours and reminders. Every valid change is saved at once, like the appearance choices. */
export function ScheduleForm({ compact = false }: { compact?: boolean }) {
  const settings = useDbQuery(TABLES, readSettings, []);
  if (!settings) {
    return null;
  }
  return <ScheduleFields settings={settings} compact={compact} />;
}

function ScheduleFields({ settings, compact }: { settings: Settings; compact: boolean }) {
  const { t, i18n } = useTranslation();
  const { run, error } = useCommand();
  const id = useId();
  const [workday, setWorkday] = useState<WorkdayDraft>(settings.workday);
  const [lastLunch, setLastLunch] = useState(settings.workday.lunch ?? DEFAULT_LUNCH);
  const [reminders, setReminders] = useState<ReminderChoices>(settings.reminders);
  const [goal, setGoal] = useState(settings.goal.dailyBreaks);
  const days = weekdayNames(i18n.language);
  const longDays = weekdayNames(i18n.language, 'long');

  // Another page (or the onboarding) changed the settings: show them.
  useEffect(() => {
    setWorkday(settings.workday);
    setReminders(settings.reminders);
    setGoal(settings.goal.dailyBreaks);
  }, [settings]);

  const problem = workdayProblem(workday);
  const changeWorkday = (next: WorkdayDraft) => {
    setWorkday(next);
    if (next.lunch) {
      setLastLunch(next.lunch);
    }
    if (!workdayProblem(next)) {
      void run('settings.update', { workday: { ...next, days: [...next.days].sort() } });
    }
  };
  const changeReminders = (patch: Partial<ReminderChoices>) => {
    setReminders({ ...reminders, ...patch });
    void run('settings.update', { reminders: patch });
  };
  const changeGoal = (dailyBreaks: number) => {
    setGoal(dailyBreaks);
    void run('settings.update', { goal: { dailyBreaks } });
  };

  const toggleDay = (day: number, on: boolean) =>
    changeWorkday({ ...workday, days: on ? [...workday.days, day] : workday.days.filter((value) => value !== day) });

  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 font-medium text-sm">{t('schedule.days')}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {days.map((name, index) => {
            const day = index + 1;
            return (
              <Checkbox
                key={day}
                label={
                  <abbr title={longDays[index]} className="no-underline">
                    {name}
                  </abbr>
                }
                aria-label={longDays[index]}
                checked={workday.days.includes(day)}
                onChange={(event) => toggleDay(day, event.target.checked)}
              />
            );
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-4">
        <Field id={`${id}-start`} label={t('schedule.start')}>
          <Input
            id={`${id}-start`}
            type="time"
            required
            value={workday.start}
            aria-invalid={problem === 'schedule.errors.endBeforeStart' || undefined}
            onChange={(event) => event.target.value && changeWorkday({ ...workday, start: event.target.value })}
          />
        </Field>
        <Field id={`${id}-end`} label={t('schedule.end')}>
          <Input
            id={`${id}-end`}
            type="time"
            required
            value={workday.end}
            aria-invalid={problem === 'schedule.errors.endBeforeStart' || undefined}
            onChange={(event) => event.target.value && changeWorkday({ ...workday, end: event.target.value })}
          />
        </Field>
      </div>

      <div className="flex flex-col gap-3">
        <Checkbox
          label={t('schedule.lunch')}
          checked={workday.lunch !== null}
          onChange={(event) => changeWorkday({ ...workday, lunch: event.target.checked ? lastLunch : null })}
        />
        {workday.lunch && (
          <div className="grid grid-cols-2 gap-4">
            <Field id={`${id}-lunch-start`} label={t('schedule.lunchStart')}>
              <Input
                id={`${id}-lunch-start`}
                type="time"
                required
                value={workday.lunch.start}
                onChange={(event) =>
                  event.target.value &&
                  workday.lunch &&
                  changeWorkday({ ...workday, lunch: { ...workday.lunch, start: event.target.value } })
                }
              />
            </Field>
            <Field id={`${id}-lunch-end`} label={t('schedule.lunchEnd')}>
              <Input
                id={`${id}-lunch-end`}
                type="time"
                required
                value={workday.lunch.end}
                onChange={(event) =>
                  event.target.value &&
                  workday.lunch &&
                  changeWorkday({ ...workday, lunch: { ...workday.lunch, end: event.target.value } })
                }
              />
            </Field>
          </div>
        )}
      </div>

      {problem && (
        <p role="alert" className="text-destructive text-sm">
          {t(problem as 'schedule.errors.noDays')}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-interval`} label={t('schedule.interval')}>
          <Select
            id={`${id}-interval`}
            value={reminders.intervalMinutes}
            onChange={(event) => changeReminders({ intervalMinutes: Number(event.target.value) })}
          >
            {withCurrent(INTERVALS, reminders.intervalMinutes).map((minutes) => (
              <option key={minutes} value={minutes}>
                {t('schedule.everyMinutes', { count: minutes })}
              </option>
            ))}
          </Select>
        </Field>
        {/* The daily goal is chosen in the welcome only (D71). */}
        {compact && (
          <Field id={`${id}-goal`} label={t('schedule.goal')}>
            <Select id={`${id}-goal`} value={goal} onChange={(event) => changeGoal(Number(event.target.value))}>
              {Array.from({ length: Math.min(16, reminders.maxPerDay) }, (_, index) => index + 1).map((count) => (
                <option key={count} value={count}>
                  {t('schedule.breaksPerDay', { count })}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {!compact && (
          <>
            <Field id={`${id}-snooze`} label={t('schedule.snooze')}>
              <Select
                id={`${id}-snooze`}
                value={reminders.snoozeMinutes}
                onChange={(event) => changeReminders({ snoozeMinutes: Number(event.target.value) })}
              >
                {withCurrent(SNOOZES, reminders.snoozeMinutes).map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {t('library.units.minutes', { count: minutes })}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id={`${id}-open`} label={t('schedule.openIn')}>
              <Select
                id={`${id}-open`}
                value={reminders.openIn}
                onChange={(event) => changeReminders({ openIn: event.target.value === 'tab' ? 'tab' : 'window' })}
              >
                <option value="window">{t('schedule.openInWindow')}</option>
                <option value="tab">{t('schedule.openInTab')}</option>
              </Select>
            </Field>
          </>
        )}
      </div>

      {!compact && (
        <div className="flex flex-col gap-2">
          <Checkbox
            label={t('schedule.skipWhenIdle')}
            checked={reminders.skipWhenIdle}
            onChange={(event) => changeReminders({ skipWhenIdle: event.target.checked })}
          />
          {!import.meta.env.FIREFOX && (
            <Checkbox
              label={t('schedule.requireInteraction')}
              checked={reminders.requireInteraction}
              onChange={(event) => changeReminders({ requireInteraction: event.target.checked })}
            />
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
