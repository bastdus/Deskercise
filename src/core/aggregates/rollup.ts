import type { LocalDate } from '../time/local-date';

/**
 * Sessions read per rollup chunk (docs/STORAGE.md §6: at most 500). Deleting rows and their
 * index entries dominates a chunk; 250 keeps it near 60 ms on a laptop, well under 200 ms.
 */
export const ROLLUP_CHUNK_SESSIONS = 250;

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/**
 * The first date whose detail is kept: `detailMonths` calendar months before today (the day of
 * month is clamped, so 31 March − 1 month is 28 or 29 February). Earlier dates are rolled up.
 * Undefined when detail is kept forever.
 */
export function rollupCutoff(today: LocalDate, detailMonths: number | 'forever'): LocalDate | undefined {
  if (detailMonths === 'forever') {
    return undefined;
  }
  const [year = 1970, month = 1, day = 1] = today.split('-').map(Number);
  const total = year * 12 + (month - 1) - detailMonths;
  const targetYear = Math.floor(total / 12);
  const targetMonth = (total % 12) + 1;
  const lastDay = daysInMonth(targetYear, targetMonth);
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return `${pad(targetYear, 4)}-${pad(targetMonth)}-${pad(Math.min(day, lastDay))}`;
}

/**
 * The dates a chunk may roll up, from sessions read in ascending date order with a limit. When
 * the limit was reached, the last date may be cut short, so it waits for the next chunk; a date
 * alone in a full batch is taken whole all the same, or the rollup would never move.
 */
export function datesToRollUp(batch: readonly { localDate: LocalDate }[], limit: number): LocalDate[] {
  const dates = [...new Set(batch.map((row) => row.localDate))];
  if (batch.length >= limit && dates.length > 1) {
    dates.pop();
  }
  return dates;
}
