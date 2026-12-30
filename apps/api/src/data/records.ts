import type {
  ApplicationStatus,
  Cents,
  Deduction,
  DepositSettlement,
  IncomeResult,
  InspectionItem,
  IsoDate,
  LeaseStatus,
  LedgerEntry,
  ScreeningResult,
} from '@mekone/domain';
import type { Rec } from './store.ts';

export interface PropertyRec extends Rec {
  id: string;
  name: string;
  address: string;
  state: string;
  timeZone: string;
  applicationFee: Cents;
  minCreditScore: number;
  minIncomeMultiple: number;
  depositReturnDays: number;
  noticeDays: number;
}

export interface UnitRec extends Rec {
  id: string;
  propertyId: string;
  propertyName: string;
  address: string;
  label: string;
  bedrooms: number;
  bathrooms: number;
  rent: Cents;
  deposit: Cents;
  status: 'AVAILABLE' | 'HELD' | 'OCCUPIED' | 'TURNOVER';
}

export interface Person {
  name: string;
  email: string;
}

export interface ApplicationRec extends Rec {
  id: string;
  unitId: string;
  propertyId: string;
  unitLabel: string;
  applicant: Person;
  phone: string;
  employer: string;
  statedMonthlyIncome: Cents;
  desiredMoveIn: IsoDate;
  roommates: Person[];
  consentAt: string;
  createdAt: string;
  status: ApplicationStatus;
  screening: ScreeningResult | null;
  income: IncomeResult | null;
  reviewReasons: string[];
  decidedBy: string | null;
  decidedAt: string | null;
  notice: string | null;
  leaseId: string | null;
}

export interface Signer extends Person {
  signedAt: string | null;
  ip: string | null;
}

export interface LeaseRec extends Rec {
  id: string;
  applicationId: string;
  unitId: string;
  propertyId: string;
  unitLabel: string;
  status: LeaseStatus;
  rent: Cents;
  deposit: Cents;
  firstRent: Cents;
  startDate: IsoDate;
  endDate: IsoDate;
  createdAt: string;
  holdExpiresAt: string;
  signers: Signer[];
  documentKey: string;
  documentHash: string;
  signedDocumentKey: string | null;
  savedMethodRef: string | null;
  nextRentDate: IsoDate;
  inspectionCodeId: string | null;
  residentCodeId: string | null;
  moveInItems: InspectionItem[];
  moveInAt: string | null;
  moveOutDate: IsoDate | null;
  moveOutItems: InspectionItem[];
  vacatedOn: IsoDate | null;
  refundDeadline: IsoDate | null;
  deductions: Deduction[];
  settlement: DepositSettlement | null;
  refundRef: string | null;
  receiptKey: string | null;
  alert: string | null;
}

export type PaymentLineKind = 'FEE' | 'DEPOSIT' | 'RENT';

export interface PaymentRec extends Rec {
  id: string;
  ownerType: 'APPLICATION' | 'LEASE';
  ownerId: string;
  purpose: 'FEE' | 'MOVE_IN' | 'RENT' | 'BALANCE';
  payerEmail: string;
  lines: { kind: PaymentLineKind; label: string; amount: Cents }[];
  total: Cents;
  status: 'CREATED' | 'PROCESSING' | 'SETTLED' | 'FAILED' | 'RETURNED';
  providerRef: string | null;
  checkoutUrl: string | null;
  createdAt: string;
  note: string | null;
}

export interface LedgerRec extends Rec, LedgerEntry {}

export interface PhotoRec extends Rec {
  id: string;
  leaseId: string;
  phase: 'MOVE_IN' | 'MOVE_OUT';
  room: string;
  item: string;
  key: string;
  uploaded: boolean;
  createdAt: string;
  by: string;
}

export interface NoteRec extends Rec {
  id: string;
  title: string;
  body: string;
  link: string;
  createdAt: string;
}

/** Links a person to the applications and leases that they can open. */
export interface MemberRec extends Rec {
  refId: string;
}

/** One per browser. It holds a random id and nothing about the person. */
export interface VisitorRec extends Rec {
  firstSeenAt: string;
}

export interface CounterRec extends Rec {
  count: number;
}

export const keys = {
  visitor: (id: string) => ({ pk: `VISITOR#${id}`, sk: 'META' }),
  visitorCount: { pk: 'COUNTER#VISITORS', sk: 'META' },
  property: (id: string) => ({ pk: `PROPERTY#${id}`, sk: 'META' }),
  unit: (id: string) => ({ pk: `UNIT#${id}`, sk: 'META' }),
  application: (id: string) => ({ pk: `APPLICATION#${id}`, sk: 'META' }),
  lease: (id: string) => ({ pk: `LEASE#${id}`, sk: 'META' }),
  photo: (leaseId: string, phase: string, id: string) => ({ pk: `LEASE#${leaseId}`, sk: `PHOTO#${phase}#${id}` }),
  payment: (id: string) => ({ pk: `PAYMENT#${id}`, sk: 'META' }),
  ledger: (ownerId: string, id: string) => ({ pk: `LEDGER#${ownerId}`, sk: `ENTRY#${id}` }),
  member: (email: string, kind: 'APPLICATION' | 'LEASE', id: string) => ({ pk: `USER#${email}`, sk: `${kind}#${id}` }),
  note: (inbox: string, id: string) => ({ pk: inbox, sk: `NOTE#${id}` }),
};

export const inboxOf = (email: string) => `USER#${email}`;
export const MANAGER_INBOX = 'ROLE#MANAGER';
