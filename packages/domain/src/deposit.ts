import { addDays, diffDays, type IsoDate } from './dates.ts';
import { assertDomain } from './errors.ts';
import { assertCents, type Cents } from './money.ts';

export interface Deduction {
  room: string;
  item: string;
  description: string;
  amount: Cents;
}

export interface DepositSettlement {
  deposit: Cents;
  totalDeductions: Cents;
  /** Part of the deductions covered by the deposit. */
  withheld: Cents;
  refund: Cents;
  /** Deductions above the deposit, which the tenant owes. */
  excess: Cents;
}

export function settleDeposit(deposit: Cents, deductions: Deduction[]): DepositSettlement {
  for (const d of deductions) {
    assertCents(d.amount, `The amount for "${d.item}"`, { min: 1 });
    assertDomain(d.description.trim().length >= 5, 'BAD_USER_INPUT', `Describe the damage for "${d.item}".`);
  }
  const totalDeductions = deductions.reduce((sum, d) => sum + d.amount, 0);
  const withheld = Math.min(deposit, totalDeductions);
  return { deposit, totalDeductions, withheld, refund: deposit - withheld, excess: totalDeductions - withheld };
}

/** The number of days is set per property, because it differs by state (and sometimes by city). */
export function depositDeadline(vacatedOn: IsoDate, returnDays: number): IsoDate {
  assertDomain(
    Number.isInteger(returnDays) && returnDays >= 1 && returnDays <= 90,
    'BAD_USER_INPUT',
    'The deposit return period must be between 1 and 90 days.',
  );
  return addDays(vacatedOn, returnDays);
}

export function deadlineStatus(deadline: IsoDate, today: IsoDate): 'ON_TRACK' | 'DUE_SOON' | 'OVERDUE' {
  const left = diffDays(today, deadline);
  if (left < 0) return 'OVERDUE';
  return left <= 7 ? 'DUE_SOON' : 'ON_TRACK';
}
