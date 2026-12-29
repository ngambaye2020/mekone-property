import { assertDomain } from './errors.ts';

/** Calendar dates are ISO strings (YYYY-MM-DD). They have no time or zone, so rent never shifts by a day. */
export type IsoDate = string;

export function parseIsoDate(value: string): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  assertDomain(match, 'BAD_USER_INPUT', `"${value}" is not a date in YYYY-MM-DD format.`);
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  assertDomain(
    m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m),
    'BAD_USER_INPUT',
    `"${value}" is not a real calendar date.`,
  );
  return { y, m, d };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const { y, m, d } = parseIsoDate(date);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function diffDays(from: IsoDate, to: IsoDate): number {
  const a = parseIsoDate(from);
  const b = parseIsoDate(to);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
}

export function firstOfNextMonth(date: IsoDate): IsoDate {
  const { y, m } = parseIsoDate(date);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
}

/** Last day of a term, e.g. 12 months from 2027-01-15 ends 2028-01-14. */
export function leaseEndDate(start: IsoDate, termMonths: number): IsoDate {
  const { y, m, d } = parseIsoDate(start);
  const target = new Date(Date.UTC(y, m - 1 + termMonths, 1));
  const day = Math.min(d, daysInMonth(target.getUTCFullYear(), target.getUTCMonth() + 1));
  target.setUTCDate(day);
  return addDays(target.toISOString().slice(0, 10), -1);
}

export function todayIn(timeZone: string, now: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
