import {
  ACCOUNTS,
  assertDomain,
  balances,
  checklistFor,
  compareInspections,
  type Account,
  type Deduction,
  type InspectionItem,
} from '@mekone/domain';
import type { ApplicationRec, LeaseRec, PhotoRec, UnitRec } from '../data/records.ts';
import type { Actor, Deps } from '../deps.ts';
import * as apps from '../services/applications.ts';
import * as leases from '../services/leases.ts';
import * as payments from '../services/payments.ts';
import * as props from '../services/properties.ts';
import { countVisit } from '../services/visitors.ts';
import { getProperty, getUnit, openApplication, openLease, requireManager } from '../services/shared.ts';

export interface Context {
  deps: Deps;
  actor: Actor | null;
  ip: string | null;
}

/** Wraps a resolver that needs a signed-in person. */
const signedIn =
  <A, R>(run: (d: Deps, actor: Actor, args: A, ctx: Context) => R) =>
  (_parent: unknown, args: A, ctx: Context): R => {
    assertDomain(ctx.actor, 'UNAUTHENTICATED', 'Sign in to continue.');
    return run(ctx.deps, ctx.actor, args, ctx);
  };

interface Id {
  id: string;
}
interface LeaseId {
  leaseId: string;
}

export const resolvers = {
  Query: {
    config: (_: unknown, __: unknown, { deps }: Context) => ({ demoPayments: deps.payments.name === 'mock' }),
    me: (_: unknown, __: unknown, { actor }: Context) => actor,
    availableUnits: async (_: unknown, __: unknown, { deps }: Context) =>
      (await props.listUnits(deps)).filter((u) => u.status === 'AVAILABLE'),
    unit: (_: unknown, { id }: Id, { deps }: Context) => getUnit(deps, id),
    properties: signedIn((d, a) => (requireManager(a), props.listProperties(d))),
    units: signedIn((d, a) => (requireManager(a), props.listUnits(d))),
    myApplications: signedIn((d, a) => apps.listMyApplications(d, a)),
    application: signedIn((d, a, { id }: Id) => openApplication(d, a, id)),
    applications: signedIn((d, a, { status }: { status: string }) => apps.listApplications(d, a, status)),
    myLeases: signedIn((d, a) => leases.listMyLeases(d, a)),
    lease: signedIn((d, a, { id }: Id) => openLease(d, a, id)),
    leases: signedIn(async (d, a, { statuses }: { statuses: string[] }) =>
      (await Promise.all([...new Set(statuses)].map((s) => leases.listLeases(d, a, s)))).flat(),
    ),
    notifications: signedIn((d, a) => apps.listNotes(d, a)),
  },

  Mutation: {
    createProperty: signedIn((d, a, { input }: { input: props.PropertyInput }) => props.createProperty(d, a, input)),
    createUnit: signedIn((d, a, { input }: { input: props.UnitInput }) => props.createUnit(d, a, input)),
    listUnitAgain: signedIn((d, a, { unitId }: { unitId: string }) => props.listUnitAgain(d, a, unitId)),

    submitApplication: signedIn((d, a, { input }: { input: apps.ApplicationInput }) =>
      apps.submitApplication(d, a, input),
    ),
    payApplicationFee: signedIn((d, a, { applicationId }: { applicationId: string }) =>
      payments.payApplicationFee(d, a, applicationId),
    ),
    decideApplication: signedIn((d, a, x: { id: string; approve: boolean; reason: string }) =>
      apps.decideApplication(d, a, x.id, x.approve, x.reason),
    ),
    withdrawApplication: signedIn((d, a, { id }: Id) => apps.withdrawApplication(d, a, id)),

    createLease: signedIn((d, a, x: { applicationId: string; startDate: string }) =>
      leases.createLease(d, a, x.applicationId, x.startDate),
    ),
    signLease: signedIn((d, a, { input }: { input: leases.SignInput }, ctx) => leases.signLease(d, a, input, ctx.ip)),
    payMoveInCosts: signedIn((d, a, { leaseId }: LeaseId) => payments.payMoveInCosts(d, a, leaseId)),
    payBalance: signedIn((d, a, { leaseId }: LeaseId) => payments.payBalance(d, a, leaseId)),

    issueInspectionPin: signedIn((d, a, { leaseId }: LeaseId) => leases.issueInspectionPin(d, a, leaseId)),
    newDoorPin: signedIn((d, a, { leaseId }: LeaseId) => leases.newDoorPin(d, a, leaseId)),
    requestPhotoUpload: signedIn((d, a, { input }: { input: leases.PhotoInput }) =>
      leases.requestPhotoUpload(d, a, input),
    ),
    confirmPhotoUpload: signedIn((d, a, x: { leaseId: string; photoId: string }) =>
      leases.confirmPhotoUpload(d, a, x.leaseId, x.photoId),
    ),
    submitMoveInInspection: signedIn((d, a, x: { leaseId: string; items: InspectionItem[] }) =>
      leases.submitMoveIn(d, a, x.leaseId, x.items),
    ),

    giveNotice: signedIn((d, a, x: { leaseId: string; moveOutDate: string }) =>
      leases.giveNotice(d, a, x.leaseId, x.moveOutDate),
    ),
    submitMoveOutInspection: signedIn((d, a, x: { leaseId: string; vacatedOn: string; items: InspectionItem[] }) =>
      leases.submitMoveOut(d, a, x.leaseId, x.vacatedOn, x.items),
    ),
    finalizeDeposit: signedIn((d, a, x: { leaseId: string; deductions: Deduction[] }) =>
      leases.finalizeDeposit(d, a, x.leaseId, x.deductions),
    ),
    recordRefund: signedIn((d, a, x: { leaseId: string; reference: string }) =>
      leases.recordRefund(d, a, x.leaseId, x.reference),
    ),
    simulateBank: signedIn((d, a, x: { paymentId: string; outcome: 'SETTLED' | 'FAILED' | 'RETURNED' }) =>
      payments.simulateBank(d, a, x.paymentId, x.outcome),
    ),
    countVisit: (_: unknown, { visitorId }: { visitorId?: string | null }, { deps }: Context) =>
      countVisit(deps, visitorId),
  },

  Unit: { property: (u: UnitRec, _: unknown, { deps }: Context) => getProperty(deps, u.propertyId) },

  Application: {
    payments: (a: ApplicationRec, _: unknown, { deps }: Context) => payments.listPayments(deps, a.id),
    review: (a: ApplicationRec, _: unknown, { actor }: Context) =>
      actor?.isManager
        ? {
            creditScore: a.screening?.creditScore ?? null,
            evictionsLast7Years: a.screening?.evictionsLast7Years ?? null,
            verifiedMonthlyIncome: a.income?.verifiedMonthlyIncome ?? null,
            reasons: a.reviewReasons,
            decidedBy: a.decidedBy,
          }
        : null,
  },

  Lease: {
    documentUrl: (l: LeaseRec, _: unknown, { deps }: Context) => deps.files.downloadUrl(l.documentKey),
    signedDocumentUrl: (l: LeaseRec, _: unknown, { deps }: Context) =>
      l.signedDocumentKey ? deps.files.downloadUrl(l.signedDocumentKey) : null,
    receiptUrl: (l: LeaseRec, _: unknown, { deps }: Context) =>
      l.receiptKey ? deps.files.downloadUrl(l.receiptKey) : null,
    hasInspectionPin: (l: LeaseRec) => l.inspectionCodeId !== null,
    alert: (l: LeaseRec, _: unknown, { actor }: Context) => (actor?.isManager ? l.alert : null),
    rentDue: async (l: LeaseRec, _: unknown, { deps }: Context) => (await payments.amountDue(deps, l)).rent,
    depositDue: async (l: LeaseRec, _: unknown, { deps }: Context) => (await payments.amountDue(deps, l)).deposit,
    checklist: async (l: LeaseRec, _: unknown, { deps }: Context) => checklistFor(await getUnit(deps, l.unitId)),
    comparison: async (l: LeaseRec, _: unknown, { deps }: Context) =>
      compareInspections(checklistFor(await getUnit(deps, l.unitId)), l.moveInItems, l.moveOutItems),
    photos: (l: LeaseRec, _: unknown, { deps }: Context) => leases.listPhotos(deps, l.id),
    payments: (l: LeaseRec, _: unknown, { deps }: Context) => payments.listPayments(deps, l.id),
    ledger: (l: LeaseRec, _: unknown, { deps }: Context) => payments.listLedger(deps, l.id),
    balances: async (l: LeaseRec, _: unknown, { deps }: Context) =>
      balances(await payments.listLedger(deps, l.id)).map((b) => ({ account: b.label, amount: b.amount })),
  },

  LedgerLine: { account: (l: { account: Account }) => ACCOUNTS[l.account] },
  Photo: { url: (p: PhotoRec, _: unknown, { deps }: Context) => deps.files.downloadUrl(p.key) },
};
