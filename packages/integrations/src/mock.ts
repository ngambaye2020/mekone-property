import { randomInt, randomUUID } from 'node:crypto';
import type { IncomeResult, ScreeningResult } from '@mekone/domain';
import type { ApplicantIdentity, IncomeProvider, LockProvider, PaymentProvider, ScreeningProvider } from './types.ts';

/**
 * Mock vendors. The part of the email after "+" picks the outcome, so every path can be demonstrated:
 *   ana+lowcredit@example.com, ana+eviction@…, ana+nocredit@…, ana+lowincome@…, ana+vendorfail@…
 */
const tag = (email: string) => /\+([^@]+)@/.exec(email)?.[1]?.toLowerCase() ?? '';

export class MockScreening implements ScreeningProvider {
  async run(a: ApplicantIdentity): Promise<ScreeningResult> {
    const t = tag(a.email);
    if (t === 'vendorfail') throw new Error('Mock screening vendor is unavailable');
    return {
      creditScore: t === 'nocredit' ? null : t === 'lowcredit' ? 560 : 735,
      evictionsLast7Years: t === 'eviction' ? 1 : 0,
      reportId: `mock-screening-${a.applicationId}`,
    };
  }
}

export class MockIncome implements IncomeProvider {
  async verify(a: ApplicantIdentity): Promise<IncomeResult> {
    const factor = tag(a.email) === 'lowincome' ? 0.4 : 1;
    return {
      verifiedMonthlyIncome: Math.round(a.statedMonthlyIncome * factor),
      reportId: `mock-income-${a.applicationId}`,
    };
  }
}

export class MockLock implements LockProvider {
  async createPin() {
    return { codeId: `mock-code-${randomUUID()}`, pin: String(randomInt(0, 1_000_000)).padStart(6, '0') };
  }
  async revoke() {
    // Nothing to revoke on a mock lock.
  }
}

/** Cards settle at once. ACH stays in PROCESSING until someone settles or fails it in the app, like the real delay. */
export class MockPayments implements PaymentProvider {
  readonly name = 'mock';
  async start(r: { paymentId: string; method: 'CARD' | 'ACH' }) {
    return {
      state: r.method === 'CARD' ? ('SETTLED' as const) : ('PROCESSING' as const),
      providerRef: `mock-${r.paymentId}`,
    };
  }
  async chargeSaved(r: { paymentId: string }) {
    return { state: 'PROCESSING' as const, providerRef: `mock-${r.paymentId}` };
  }
  async payOut(i: { payoutId: string }) {
    return { state: 'SENT' as const, ref: `mock-${i.payoutId}` };
  }
}
