import type { Cents } from './money.ts';

export interface ScreeningResult {
  creditScore: number | null;
  evictionsLast7Years: number;
  reportId: string;
}

export interface IncomeResult {
  verifiedMonthlyIncome: Cents;
  reportId: string;
}

export interface ScreeningCriteria {
  minCreditScore: number;
  /** Income must be at least this many times the rent. */
  minIncomeMultiple: number;
}

export interface Decision {
  outcome: 'APPROVE' | 'REVIEW';
  reasons: string[];
}

/**
 * Approves when every published criterion is met, otherwise asks for a human.
 *
 * It has no "deny" outcome on purpose: a person makes every denial, and that denial sends an
 * adverse-action notice. Criminal history is deliberately not an input, because blanket use of it
 * creates fair-housing risk.
 */
export function decide(input: {
  screening: ScreeningResult | null;
  income: IncomeResult | null;
  monthlyRent: Cents;
  roommateCount: number;
  criteria: ScreeningCriteria;
}): Decision {
  const { screening, income, monthlyRent, roommateCount, criteria } = input;
  const reasons: string[] = [];

  if (!screening) reasons.push('The screening report could not be retrieved.');
  else {
    if (screening.creditScore === null) reasons.push('No credit score is on file.');
    else if (screening.creditScore < criteria.minCreditScore)
      reasons.push(`Credit score ${screening.creditScore} is below the minimum of ${criteria.minCreditScore}.`);
    if (screening.evictionsLast7Years > 0)
      reasons.push(`${screening.evictionsLast7Years} eviction record(s) in the last 7 years.`);
  }

  if (!income) reasons.push('Bank income could not be verified.');
  else if (income.verifiedMonthlyIncome < monthlyRent * criteria.minIncomeMultiple)
    reasons.push(`Verified income is below ${criteria.minIncomeMultiple} times the monthly rent.`);

  if (roommateCount > 0)
    reasons.push(`${roommateCount} roommate(s) have not been screened. Only the applicant gave consent.`);

  return { outcome: reasons.length === 0 ? 'APPROVE' : 'REVIEW', reasons };
}

export function adverseActionNotice(input: { applicantName: string; unitLabel: string; reason: string }): string {
  return [
    `${input.applicantName}, your application for ${input.unitLabel} was not approved.`,
    `Reason: ${input.reason}`,
    'This decision was based in whole or in part on information in a consumer report. The reporting agency did not make the decision and cannot explain it.',
    'You have the right to a free copy of your report from the agency if you ask within 60 days, and the right to dispute anything in it that is inaccurate or incomplete.',
    'Agency: [set your screening agency name, address and toll-free number before production use].',
  ].join('\n\n');
}
