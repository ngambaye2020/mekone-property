import { DomainError } from './errors.ts';

export const APPLICATION_STATUSES = [
  'AWAITING_FEE',
  'SCREENING',
  'NEEDS_REVIEW',
  'APPROVED',
  'DENIED',
  'WITHDRAWN',
  'LEASED',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const LEASE_STATUSES = [
  'PENDING_SIGNATURE',
  'PENDING_PAYMENT',
  'PAYMENT_PROCESSING',
  'READY_FOR_MOVE_IN',
  'ACTIVE',
  'NOTICE_GIVEN',
  'DEPOSIT_REVIEW',
  'REFUND_PENDING',
  'CLOSED',
  'EXPIRED',
] as const;
export type LeaseStatus = (typeof LEASE_STATUSES)[number];

const APPLICATION_MOVES: Record<ApplicationStatus, ApplicationStatus[]> = {
  AWAITING_FEE: ['SCREENING', 'WITHDRAWN'],
  SCREENING: ['APPROVED', 'NEEDS_REVIEW', 'WITHDRAWN'],
  NEEDS_REVIEW: ['APPROVED', 'DENIED', 'WITHDRAWN'],
  APPROVED: ['LEASED', 'WITHDRAWN'],
  LEASED: ['APPROVED'],
  DENIED: [],
  WITHDRAWN: [],
};

const LEASE_MOVES: Record<LeaseStatus, LeaseStatus[]> = {
  PENDING_SIGNATURE: ['PENDING_PAYMENT', 'EXPIRED'],
  PENDING_PAYMENT: ['PAYMENT_PROCESSING', 'READY_FOR_MOVE_IN', 'EXPIRED'],
  PAYMENT_PROCESSING: ['READY_FOR_MOVE_IN', 'PENDING_PAYMENT'],
  READY_FOR_MOVE_IN: ['ACTIVE', 'PENDING_PAYMENT'],
  ACTIVE: ['NOTICE_GIVEN'],
  NOTICE_GIVEN: ['DEPOSIT_REVIEW'],
  DEPOSIT_REVIEW: ['REFUND_PENDING', 'CLOSED'],
  REFUND_PENDING: ['CLOSED'],
  CLOSED: [],
  EXPIRED: [],
};

function guard<S extends string>(moves: Record<S, S[]>, what: string, from: S, to: S): S {
  if (!moves[from].includes(to)) {
    const words = (s: string) => s.toLowerCase().replaceAll('_', ' ');
    throw new DomainError('CONFLICT', `This ${what} is "${words(from)}", so it cannot move to "${words(to)}".`);
  }
  return to;
}

export const moveApplication = (from: ApplicationStatus, to: ApplicationStatus) =>
  guard(APPLICATION_MOVES, 'application', from, to);
export const moveLease = (from: LeaseStatus, to: LeaseStatus) => guard(LEASE_MOVES, 'lease', from, to);
