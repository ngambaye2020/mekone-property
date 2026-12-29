import type { Cents, IncomeResult, ScreeningResult } from '@mekone/domain';

/** Swap a vendor by writing a class for one of these interfaces and returning it from providers.ts in the API. */

export interface ApplicantIdentity {
  applicationId: string;
  fullName: string;
  email: string;
  statedMonthlyIncome: Cents;
}

export interface ScreeningProvider {
  run(applicant: ApplicantIdentity): Promise<ScreeningResult>;
}

export interface IncomeProvider {
  verify(applicant: ApplicantIdentity): Promise<IncomeResult>;
}

export interface LockProvider {
  /** Returns the new PIN. Callers show it once and must not store or log it. */
  createPin(input: { unitId: string; kind: 'INSPECTION' | 'RESIDENT'; expiresAt?: string }): Promise<{
    codeId: string;
    pin: string;
  }>;
  revoke(input: { unitId: string; codeId: string }): Promise<void>;
}

export interface PaymentRequest {
  /** Our payment id. Also the idempotency key, so a retry never charges twice. */
  paymentId: string;
  method: 'CARD' | 'ACH';
  customerEmail: string;
  lines: { label: string; amount: Cents }[];
  returnUrl: string;
  /** Keep the bank account for monthly rent. */
  saveForLater?: boolean;
  /** When the checkout page stops accepting payment. */
  expiresAt: string;
}

export type PaymentStart =
  | { state: 'REDIRECT'; checkoutUrl: string; providerRef: string }
  | { state: 'PROCESSING' | 'SETTLED'; providerRef: string };

export interface PaymentProvider {
  readonly name: 'mock' | 'stripe';
  start(request: PaymentRequest): Promise<PaymentStart>;
  /** Pulls recurring rent from the bank account saved at move-in. */
  chargeSaved(
    request: Pick<PaymentRequest, 'paymentId' | 'customerEmail' | 'lines'> & { savedMethodRef: string },
  ): Promise<PaymentStart>;
  /** Sends money to the tenant. MANUAL means that the provider can't do it and a manager must. */
  payOut(input: { payoutId: string; email: string; amount: Cents }): Promise<{ state: 'SENT' | 'MANUAL'; ref: string }>;
}

export type PaymentEvent =
  | { type: 'PROCESSING'; paymentId: string; savedMethodRef?: string }
  | { type: 'SETTLED'; paymentId: string; savedMethodRef?: string }
  | { type: 'FAILED'; paymentId: string; reason: string }
  /** The bank took back money that had already settled. */
  | { type: 'RETURNED'; paymentId: string; reason: string };
