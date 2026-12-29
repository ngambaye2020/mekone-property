import {
  addDays,
  assertDomain,
  assertInspectionComplete,
  balance,
  checklistFor,
  depositDeadline,
  firstOfNextMonth,
  isOnChecklist,
  leaseEndDate,
  moveApplication,
  moveLease,
  parseIsoDate,
  post,
  proratedFirstMonth,
  settleDeposit,
  type Deduction,
  type InspectionItem,
} from '@mekone/domain';
import { inboxOf, keys, MANAGER_INBOX, type LeaseRec, type MemberRec, type PhotoRec } from '../data/records.ts';
import { create, retrying, update, WriteConflict, type Write } from '../data/store.ts';
import type { Actor, Deps } from '../deps.ts';
import { metric } from '../log.ts';
import { depositReceiptPdf, leasePdf, sha256, signedLeasePdf } from './documents.ts';
import { ledgerWrite, listLedger, listPayments } from './payments.ts';
import {
  cleanText,
  getApplication,
  getLease,
  getProperty,
  getUnit,
  isOnLease,
  newId,
  note,
  noteToAll,
  openApplication,
  openLease,
  requireManager,
  todayFor,
} from './shared.ts';

const HOLD_HOURS = 72;
export const saveLease = (l: LeaseRec): Write => update({ ...l, gsi1pk: `LEASES#${l.status}` });

/** Locks the unit and generates the lease in one transaction, so two applicants can't both get it. */
export async function createLease(d: Deps, actor: Actor, applicationId: string, startDate: string): Promise<LeaseRec> {
  const app = await openApplication(d, actor, applicationId);
  const nextApp = { ...app, status: moveApplication(app.status, 'LEASED') };
  const [unit, property] = await Promise.all([getUnit(d, app.unitId), getProperty(d, app.propertyId)]);
  assertDomain(unit.status === 'AVAILABLE', 'CONFLICT', 'Someone else has reserved this unit.');
  parseIsoDate(startDate);
  const today = await todayFor(d, property.id);
  assertDomain(
    startDate >= today && startDate <= addDays(today, 90),
    'BAD_USER_INPUT',
    'Choose a move-in date within the next 90 days.',
  );
  const id = newId();
  const tenants = [app.applicant, ...app.roommates];
  const endDate = leaseEndDate(startDate, 12);
  const firstRent = proratedFirstMonth(unit.rent, startDate);
  const pdf = await leasePdf({ property, unit, tenants, startDate, endDate, firstRent });
  const documentKey = `leases/${id}/lease.pdf`;
  await d.files.put(documentKey, pdf, 'application/pdf');
  const createdAt = d.now().toISOString();
  const write = create<LeaseRec>({
    ...keys.lease(id),
    gsi1pk: 'LEASES#PENDING_SIGNATURE',
    gsi1sk: createdAt,
    id,
    applicationId: app.id,
    unitId: unit.id,
    propertyId: property.id,
    unitLabel: app.unitLabel,
    status: 'PENDING_SIGNATURE',
    rent: unit.rent,
    deposit: unit.deposit,
    firstRent,
    startDate,
    endDate,
    createdAt,
    holdExpiresAt: new Date(d.now().getTime() + HOLD_HOURS * 3_600_000).toISOString(),
    signers: tenants.map((t) => ({ ...t, signedAt: null, ip: null })),
    documentKey,
    documentHash: sha256(pdf),
    signedDocumentKey: null,
    savedMethodRef: null,
    nextRentDate: firstOfNextMonth(startDate),
    inspectionCodeId: null,
    residentCodeId: null,
    moveInItems: [],
    moveInAt: null,
    moveOutDate: null,
    moveOutItems: [],
    vacatedOn: null,
    refundDeadline: null,
    deductions: [],
    settlement: null,
    refundRef: null,
    receiptKey: null,
    alert: null,
  });
  const lease = write.put as LeaseRec;
  try {
    await d.store.write([
      write,
      update({ ...unit, status: 'HELD' }),
      update({ ...nextApp, leaseId: id, gsi1pk: 'APPLICATIONS#LEASED' }),
      ...tenants.map((t) => create<MemberRec>({ ...keys.member(t.email, 'LEASE', id), refId: id })),
      ...noteToAll(
        d,
        lease,
        'Your lease is ready to sign',
        `${lease.unitLabel} is held for you for ${HOLD_HOURS} hours.`,
      ),
    ]);
  } catch (error) {
    if (error instanceof WriteConflict) assertDomain(false, 'CONFLICT', 'Someone else has reserved this unit.');
    throw error;
  }
  return lease;
}

export interface SignInput {
  leaseId: string;
  typedName: string;
  documentHash: string;
  agree: boolean;
}

export async function signLease(d: Deps, actor: Actor, input: SignInput, ip: string | null): Promise<LeaseRec> {
  assertDomain(input.agree, 'BAD_USER_INPUT', 'Confirm that you agree to sign electronically.');
  return retrying(async () => {
    const lease = await openLease(d, actor, input.leaseId);
    const signer = lease.signers.find((s) => s.email === actor.email);
    assertDomain(signer, 'FORBIDDEN', 'You are not a tenant on this lease.');
    assertDomain(lease.status === 'PENDING_SIGNATURE', 'CONFLICT', 'This lease is not waiting for signatures.');
    assertDomain(lease.holdExpiresAt > d.now().toISOString(), 'CONFLICT', 'The hold on this unit has ended.');
    assertDomain(
      input.documentHash === lease.documentHash,
      'CONFLICT',
      'The lease has changed. Reload and read it again.',
    );
    const same = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
    assertDomain(
      same(input.typedName) === same(signer.name),
      'BAD_USER_INPUT',
      `Type your name exactly as it appears on the lease: ${signer.name}.`,
    );
    if (signer.signedAt) return lease;

    const next: LeaseRec = {
      ...lease,
      signers: lease.signers.map((s) => (s === signer ? { ...s, signedAt: d.now().toISOString(), ip } : s)),
    };
    const writes: Write[] = [];
    if (next.signers.every((s) => s.signedAt)) {
      const key = `leases/${lease.id}/signed-lease.pdf`;
      const signed = await signedLeasePdf(await d.files.read(lease.documentKey), lease.documentHash, next.signers);
      await d.files.put(key, signed, 'application/pdf');
      next.signedDocumentKey = key;
      next.status = moveLease(lease.status, 'PENDING_PAYMENT');
      writes.push(...noteToAll(d, lease, 'Everyone has signed', 'Pay the deposit and first rent to keep the unit.'));
    }
    await d.store.write([saveLease(next), ...writes]);
    return next;
  });
}

export async function listMyLeases(d: Deps, actor: Actor): Promise<LeaseRec[]> {
  const refs = await d.store.query<MemberRec>(inboxOf(actor.email), 'LEASE#');
  const leases = await Promise.all(refs.map((r) => getLease(d, r.refId)));
  return leases.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export async function listLeases(d: Deps, actor: Actor, status: string): Promise<LeaseRec[]> {
  requireManager(actor);
  return d.store.queryIndex<LeaseRec>(`LEASES#${status}`);
}

/** A one-day PIN, so the tenant can get in to photograph the unit before the permanent PIN exists. */
export async function issueInspectionPin(d: Deps, actor: Actor, leaseId: string) {
  const lease = await openLease(d, actor, leaseId);
  assertDomain(isOnLease(lease, actor.email), 'FORBIDDEN', 'Only a tenant on the lease can get a PIN.');
  assertDomain(lease.status === 'READY_FOR_MOVE_IN', 'CONFLICT', 'A PIN is available once your payment has cleared.');
  assertDomain(
    (await todayFor(d, lease.propertyId)) >= lease.startDate,
    'CONFLICT',
    `Your lease starts on ${lease.startDate}. Come back then for your PIN.`,
  );
  const expiresAt = new Date(d.now().getTime() + 24 * 3_600_000).toISOString();
  return replacePin(d, lease, 'inspectionCodeId', 'INSPECTION', expiresAt);
}

export async function newDoorPin(d: Deps, actor: Actor, leaseId: string) {
  const lease = await openLease(d, actor, leaseId);
  assertDomain(isOnLease(lease, actor.email), 'FORBIDDEN', 'Only a tenant on the lease can get a PIN.');
  assertDomain(['ACTIVE', 'NOTICE_GIVEN'].includes(lease.status), 'CONFLICT', 'This lease has no active door PIN.');
  return replacePin(d, lease, 'residentCodeId', 'RESIDENT');
}

async function replacePin(
  d: Deps,
  lease: LeaseRec,
  field: 'inspectionCodeId' | 'residentCodeId',
  kind: 'INSPECTION' | 'RESIDENT',
  expiresAt?: string,
) {
  const { codeId, pin } = await d.locks.createPin({ unitId: lease.unitId, kind, ...(expiresAt ? { expiresAt } : {}) });
  try {
    await d.store.write([saveLease({ ...lease, [field]: codeId })]);
  } catch (error) {
    await d.locks.revoke({ unitId: lease.unitId, codeId });
    throw error;
  }
  const old = lease[field];
  if (old) await d.locks.revoke({ unitId: lease.unitId, codeId: old });
  return { pin, expiresAt: expiresAt ?? null };
}

const PHOTO_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const MAX_PHOTOS = 100;

export interface PhotoInput {
  leaseId: string;
  room: string;
  item: string;
  contentType: string;
  sizeBytes: number;
}

/** Tenants add move-in photos and managers add move-out photos. */
export async function requestPhotoUpload(d: Deps, actor: Actor, input: PhotoInput) {
  const lease = await openLease(d, actor, input.leaseId);
  const phase = lease.status === 'READY_FOR_MOVE_IN' ? 'MOVE_IN' : lease.status === 'NOTICE_GIVEN' ? 'MOVE_OUT' : null;
  assertDomain(phase, 'CONFLICT', 'There is no open inspection on this lease.');
  if (phase === 'MOVE_IN') {
    assertDomain(isOnLease(lease, actor.email), 'FORBIDDEN', 'Only a tenant can add move-in photos.');
    assertDomain(lease.inspectionCodeId, 'CONFLICT', 'Get your temporary PIN first.');
  } else requireManager(actor);
  const extension = PHOTO_TYPES[input.contentType];
  assertDomain(extension, 'BAD_USER_INPUT', 'Use a JPEG, PNG or WebP photo.');
  assertDomain(
    input.sizeBytes > 0 && input.sizeBytes <= MAX_PHOTO_BYTES,
    'BAD_USER_INPUT',
    'Each photo can be up to 10 MB.',
  );
  const checklist = checklistFor(await getUnit(d, lease.unitId));
  assertDomain(
    isOnChecklist(checklist, input.room, input.item),
    'BAD_USER_INPUT',
    'That item is not on the checklist.',
  );
  const existing = await d.store.query<PhotoRec>(`LEASE#${lease.id}`, `PHOTO#${phase}#`);
  assertDomain(existing.length < MAX_PHOTOS, 'CONFLICT', `An inspection can have up to ${MAX_PHOTOS} photos.`);
  const id = newId();
  const key = `inspections/${lease.id}/${phase}/${id}.${extension}`;
  await d.store.write([
    create<PhotoRec>({
      ...keys.photo(lease.id, phase, id),
      id,
      leaseId: lease.id,
      phase,
      room: input.room,
      item: input.item,
      key,
      uploaded: false,
      createdAt: d.now().toISOString(),
      by: actor.email,
    }),
  ]);
  return { photoId: id, uploadUrl: await d.files.uploadUrl(key, input.contentType, input.sizeBytes) };
}

export async function confirmPhotoUpload(d: Deps, actor: Actor, leaseId: string, photoId: string): Promise<PhotoRec> {
  const lease = await openLease(d, actor, leaseId);
  const photo = (await d.store.query<PhotoRec>(`LEASE#${lease.id}`, 'PHOTO#')).find((p) => p.id === photoId);
  assertDomain(photo && photo.by === actor.email, 'NOT_FOUND', 'This photo does not exist.');
  assertDomain(await d.files.exists(photo.key), 'CONFLICT', 'The photo has not finished uploading.');
  const next = { ...photo, uploaded: true };
  await d.store.write([update(next)]);
  return next;
}

export const listPhotos = async (d: Deps, leaseId: string, phase?: 'MOVE_IN' | 'MOVE_OUT') =>
  (await d.store.query<PhotoRec>(`LEASE#${leaseId}`, phase ? `PHOTO#${phase}#` : 'PHOTO#')).filter((p) => p.uploaded);

const cleanItems = (items: InspectionItem[]) =>
  items.map((i) => ({ ...i, notes: i.notes.trim() ? cleanText(i.notes, 'A note', { max: 500 }) : '' }));

/** Finishing the inspection gives the tenant the permanent PIN and starts monthly rent. */
export async function submitMoveIn(d: Deps, actor: Actor, leaseId: string, items: InspectionItem[]) {
  const lease = await openLease(d, actor, leaseId);
  assertDomain(isOnLease(lease, actor.email), 'FORBIDDEN', 'Only a tenant can submit the move-in inspection.');
  const status = moveLease(lease.status, 'ACTIVE');
  const unit = await getUnit(d, lease.unitId);
  assertInspectionComplete(checklistFor(unit), items, await listPhotos(d, leaseId, 'MOVE_IN'));
  const { codeId, pin } = await d.locks.createPin({ unitId: unit.id, kind: 'RESIDENT' });
  const next: LeaseRec = {
    ...lease,
    status,
    moveInItems: cleanItems(items),
    moveInAt: d.now().toISOString(),
    residentCodeId: codeId,
    inspectionCodeId: null,
  };
  try {
    await d.store.write([saveLease(next), update({ ...unit, status: 'OCCUPIED' })]);
  } catch (error) {
    await d.locks.revoke({ unitId: unit.id, codeId });
    throw error;
  }
  if (lease.inspectionCodeId) await d.locks.revoke({ unitId: unit.id, codeId: lease.inspectionCodeId });
  return { lease: next, pin };
}

export async function giveNotice(d: Deps, actor: Actor, leaseId: string, moveOutDate: string): Promise<LeaseRec> {
  const lease = await openLease(d, actor, leaseId);
  const status = moveLease(lease.status, 'NOTICE_GIVEN');
  const property = await getProperty(d, lease.propertyId);
  parseIsoDate(moveOutDate);
  // A manager can agree to a shorter notice.
  const earliest = addDays(await todayFor(d, property.id), actor.isManager ? 0 : property.noticeDays);
  assertDomain(moveOutDate >= earliest, 'BAD_USER_INPUT', `The earliest move-out date is ${earliest}.`);
  const next: LeaseRec = { ...lease, status, moveOutDate };
  await d.store.write([
    saveLease(next),
    note(
      d,
      MANAGER_INBOX,
      'Notice to move out',
      `${lease.unitLabel}: moving out ${moveOutDate}`,
      `/leases/${lease.id}`,
    ),
    ...noteToAll(d, lease, 'Move-out date recorded', `Your move-out date is ${moveOutDate}.`),
  ]);
  return next;
}

export async function submitMoveOut(
  d: Deps,
  actor: Actor,
  leaseId: string,
  vacatedOn: string,
  items: InspectionItem[],
): Promise<LeaseRec> {
  requireManager(actor);
  const lease = await getLease(d, leaseId);
  const status = moveLease(lease.status, 'DEPOSIT_REVIEW');
  const [unit, property] = await Promise.all([getUnit(d, lease.unitId), getProperty(d, lease.propertyId)]);
  parseIsoDate(vacatedOn);
  assertDomain(
    vacatedOn >= lease.startDate && vacatedOn <= (await todayFor(d, property.id)),
    'BAD_USER_INPUT',
    'The vacated date must be between the lease start and today.',
  );
  assertInspectionComplete(checklistFor(unit), items, await listPhotos(d, leaseId, 'MOVE_OUT'));
  const refundDeadline = depositDeadline(vacatedOn, property.depositReturnDays);
  const next: LeaseRec = {
    ...lease,
    status,
    vacatedOn,
    refundDeadline,
    moveOutItems: cleanItems(items),
    residentCodeId: null,
  };
  await d.store.write([
    saveLease(next),
    update({ ...unit, status: 'TURNOVER' }),
    ...noteToAll(d, lease, 'Final inspection done', `Your deposit statement is due by ${refundDeadline}.`),
  ]);
  if (lease.residentCodeId) await d.locks.revoke({ unitId: unit.id, codeId: lease.residentCodeId });
  return next;
}

/** Posts the deductions, writes the itemized statement, then sends the refund. */
export async function finalizeDeposit(
  d: Deps,
  actor: Actor,
  leaseId: string,
  deductions: Deduction[],
): Promise<LeaseRec> {
  requireManager(actor);
  const lease = await getLease(d, leaseId);
  const [unit, entries, payments] = await Promise.all([
    getUnit(d, lease.unitId),
    listLedger(d, leaseId),
    listPayments(d, leaseId),
  ]);
  assertDomain(
    !payments.some((p) => p.status === 'PROCESSING' && p.lines.some((l) => l.kind === 'DEPOSIT')),
    'CONFLICT',
    'A deposit payment is still being processed by the bank.',
  );
  const checklist = checklistFor(unit);
  for (const x of deductions)
    assertDomain(
      isOnChecklist(checklist, x.room, x.item),
      'BAD_USER_INPUT',
      `${x.room}, ${x.item} is not on the checklist.`,
    );
  // Settle what is really held, which can be less than the lease says if the bank returned a payment.
  const settlement = settleDeposit(Math.max(0, -balance(entries, 'DEPOSIT_LIABILITY')), deductions);
  const status = moveLease(lease.status, settlement.refund > 0 ? 'REFUND_PENDING' : 'CLOSED');
  const today = await todayFor(d, lease.propertyId);
  const receiptKey = `leases/${lease.id}/deposit-statement.pdf`;
  const pdf = await depositReceiptPdf({
    unitLabel: lease.unitLabel,
    tenants: lease.signers.map((s) => s.name),
    vacatedOn: lease.vacatedOn as string,
    deadline: lease.refundDeadline as string,
    deductions,
    settlement,
    issuedOn: today,
  });
  await d.files.put(receiptKey, pdf, 'application/pdf');
  const next: LeaseRec = { ...lease, status, deductions, settlement, receiptKey };
  const writes = [
    saveLease(next),
    ...noteToAll(d, lease, 'Your deposit statement is ready', 'Open your lease to see it.'),
  ];
  if (settlement.totalDeductions > 0)
    writes.push(
      ledgerWrite(
        lease.id,
        'deductions',
        today,
        'Repair deductions',
        post.repairsDeducted(settlement.withheld, settlement.excess),
      ),
    );
  await d.store.write(writes);
  if (settlement.refund === 0) return next;
  const payout = await d.payments.payOut({
    payoutId: `${lease.id}-refund`,
    email: (lease.signers[0] as { email: string }).email,
    amount: settlement.refund,
  });
  return payout.state === 'SENT' ? closeWithRefund(d, leaseId, payout.ref) : getLease(d, leaseId);
}

/** For payment providers that can't send money: the manager pays by bank transfer and records it here. */
export async function recordRefund(d: Deps, actor: Actor, leaseId: string, reference: string): Promise<LeaseRec> {
  requireManager(actor);
  return closeWithRefund(d, leaseId, cleanText(reference, 'The payment reference', { min: 3, max: 100 }));
}

async function closeWithRefund(d: Deps, leaseId: string, reference: string): Promise<LeaseRec> {
  const lease = await getLease(d, leaseId);
  const next: LeaseRec = { ...lease, status: moveLease(lease.status, 'CLOSED'), refundRef: reference };
  const refund = lease.settlement?.refund ?? 0;
  const today = await todayFor(d, lease.propertyId);
  await d.store.write([
    saveLease(next),
    ledgerWrite(lease.id, 'refund', today, `Deposit refund (${reference})`, post.depositRefunded(refund)),
    ...noteToAll(d, lease, 'Deposit refund sent', 'Allow a few business days for your bank to show it.'),
  ]);
  metric('DepositRefunded');
  return next;
}

/** Ends a hold that ran out and puts the unit back on the market. */
export async function expireHold(d: Deps, leaseId: string): Promise<boolean> {
  return retrying(async () => {
    const lease = await getLease(d, leaseId);
    if (!['PENDING_SIGNATURE', 'PENDING_PAYMENT'].includes(lease.status)) return false;
    if (lease.holdExpiresAt > d.now().toISOString()) return false;
    const [unit, app] = await Promise.all([getUnit(d, lease.unitId), getApplication(d, lease.applicationId)]);
    await d.store.write([
      saveLease({ ...lease, status: moveLease(lease.status, 'EXPIRED') }),
      update({ ...unit, status: 'AVAILABLE' }),
      update({
        ...app,
        status: moveApplication(app.status, 'APPROVED'),
        leaseId: null,
        gsi1pk: 'APPLICATIONS#APPROVED',
      }),
      ...noteToAll(d, lease, 'Your hold has ended', `${lease.unitLabel} is available to others again.`),
    ]);
    return true;
  });
}
