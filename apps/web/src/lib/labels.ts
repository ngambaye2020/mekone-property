import type { ApplicationStatus, Condition, LeaseStatus, PaymentStatus } from '@/gql/graphql';

export type Tone = 'neutral' | 'active' | 'good' | 'bad';

export const applicationStatus: Record<ApplicationStatus, [string, Tone]> = {
  AWAITING_FEE: ['Fee due', 'active'],
  SCREENING: ['Screening', 'active'],
  NEEDS_REVIEW: ['With the manager', 'active'],
  APPROVED: ['Approved', 'good'],
  DENIED: ['Not approved', 'bad'],
  WITHDRAWN: ['Withdrawn', 'neutral'],
  LEASED: ['Lease created', 'good'],
};

export const leaseStatus: Record<LeaseStatus, [string, Tone]> = {
  PENDING_SIGNATURE: ['Waiting for signatures', 'active'],
  PENDING_PAYMENT: ['Payment due', 'active'],
  PAYMENT_PROCESSING: ['Payment processing', 'active'],
  READY_FOR_MOVE_IN: ['Ready for move-in', 'active'],
  ACTIVE: ['Active', 'good'],
  NOTICE_GIVEN: ['Moving out', 'active'],
  DEPOSIT_REVIEW: ['Deposit in review', 'active'],
  REFUND_PENDING: ['Refund to send', 'active'],
  CLOSED: ['Closed', 'neutral'],
  EXPIRED: ['Hold ended', 'neutral'],
};

export const paymentStatus: Record<PaymentStatus, [string, Tone]> = {
  CREATED: ['Not finished', 'neutral'],
  PROCESSING: ['Processing', 'active'],
  SETTLED: ['Paid', 'good'],
  FAILED: ['Failed', 'bad'],
  RETURNED: ['Returned', 'bad'],
};

export const paymentPurpose: Record<string, string> = {
  FEE: 'Application fee',
  MOVE_IN: 'Move-in payment',
  RENT: 'Monthly rent',
  BALANCE: 'Balance payment',
};

export const condition: Record<Condition, string> = {
  GOOD: 'Good',
  WORN: 'Worn',
  DAMAGED: 'Damaged',
  MISSING: 'Missing',
};

export const STAGES = ['Apply', 'Sign and pay', 'Move in', 'Move out'] as const;

/** Which of the four doors is open. 4 means that everything is done. */
export function stageOf(status: LeaseStatus): number {
  if (['PENDING_SIGNATURE', 'PENDING_PAYMENT', 'PAYMENT_PROCESSING', 'EXPIRED'].includes(status)) return 1;
  if (status === 'READY_FOR_MOVE_IN' || status === 'ACTIVE') return 2;
  return status === 'CLOSED' ? 4 : 3;
}
