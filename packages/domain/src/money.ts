import { daysInMonth, parseIsoDate, type IsoDate } from './dates.ts';
import { assertDomain } from './errors.ts';

/** All money is a whole number of US cents. Floating-point dollars never enter the system. */
export type Cents = number;

export function assertCents(value: number, label: string, { min = 0, max = 100_000_000 } = {}): void {
  assertDomain(
    Number.isSafeInteger(value) && value >= min && value <= max,
    'BAD_USER_INPUT',
    `${label} must be between ${formatUsd(min)} and ${formatUsd(max)}.`,
  );
}

export function formatUsd(cents: Cents): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

/** Rent from the start date to the end of that month, start day included. */
export function proratedFirstMonth(monthlyRent: Cents, start: IsoDate): Cents {
  const { y, m, d } = parseIsoDate(start);
  const days = daysInMonth(y, m);
  return Math.round((monthlyRent * (days - d + 1)) / days);
}

/** Rent from the 1st to the move-out date, move-out day included. */
export function proratedLastMonth(monthlyRent: Cents, moveOut: IsoDate): Cents {
  const { y, m, d } = parseIsoDate(moveOut);
  return Math.round((monthlyRent * d) / daysInMonth(y, m));
}
