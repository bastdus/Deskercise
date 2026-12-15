import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TimeOff } from '@/core/schemas/library';
import { TIME_OFF_KINDS, type TimeOffKind } from '@/core/schemas/vocabulary';
import { localDateOf } from '@/core/time/local-date';
import { Button } from '@/ui/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/components/ui/card';
import { Field, Input, Select } from '@/ui/components/ui/field';
import { useCommand } from '@/ui/hooks/use-command';
import { useDbQuery } from '@/ui/hooks/use-db-query';
import { formatDateRange } from './workday';

const TABLES = ['timeOff'] as const;

const today = () => localDateOf(Date.now(), Intl.DateTimeFormat().resolvedOptions().timeZone);

/** Holidays and days off: no reminders, and streaks are kept. Past ones are not listed. */
export function TimeOffCard() {
  const { t, i18n } = useTranslation();
  const id = useId();
  const { run, pending, error } = useCommand();
  const ranges = useDbQuery(
    TABLES,
    async (store) => {
      const now = today();
      const rows = await store.getAll<TimeOff>('timeOff');
      return rows
        .filter((range) => range.deletedAt === undefined && range.to >= now)
        .sort((a, b) => a.from.localeCompare(b.from));
    },
    [],
  );
  const [kind, setKind] = useState<TimeOffKind>('vacation');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const invalid = to < from;

  const add = async () => {
    if (!invalid && (await run('timeOff.add', { from, to, kind }))) {
      const next = today();
      setFrom(next);
      setTo(next);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('timeOff.title')}</CardTitle>
        <CardDescription>{t('timeOff.description')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {ranges && ranges.length > 0 ? (
          <ul className="flex flex-col divide-y rounded-md border">
            {ranges.map((range) => {
              const dates = formatDateRange(i18n.language, range.from, range.to);
              const label = t(`timeOff.kinds.${range.kind}`);
              return (
                <li key={range.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0 truncate text-sm">
                    <span className="font-medium">{label}</span>
                    <span className="text-muted-foreground"> · {dates}</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="shrink-0"
                    aria-label={t('timeOff.removeLabel', { kind: label, dates })}
                    disabled={pending}
                    onClick={() => void run('timeOff.remove', { id: range.id })}
                  >
                    {t('timeOff.remove')}
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">{t('timeOff.empty')}</p>
        )}

        <form
          className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_1fr_auto]"
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <Field id={`${id}-kind`} label={t('timeOff.kind')}>
            <Select id={`${id}-kind`} value={kind} onChange={(event) => setKind(event.target.value as TimeOffKind)}>
              {TIME_OFF_KINDS.map((value) => (
                <option key={value} value={value}>
                  {t(`timeOff.kinds.${value}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field id={`${id}-from`} label={t('timeOff.from')}>
            <Input
              id={`${id}-from`}
              type="date"
              required
              value={from}
              onChange={(event) => {
                const value = event.target.value;
                if (value) {
                  setFrom(value);
                  if (to < value) {
                    setTo(value);
                  }
                }
              }}
            />
          </Field>
          <Field id={`${id}-to`} label={t('timeOff.to')}>
            <Input
              id={`${id}-to`}
              type="date"
              required
              min={from}
              value={to}
              aria-invalid={invalid || undefined}
              onChange={(event) => event.target.value && setTo(event.target.value)}
            />
          </Field>
          <Button type="submit" disabled={pending || invalid}>
            {t('timeOff.add')}
          </Button>
        </form>
        {(invalid || error) && (
          <p role="alert" className="text-destructive text-sm">
            {invalid ? t('timeOff.endBeforeStart') : error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
