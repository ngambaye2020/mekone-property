import {
  assertDomain,
  balance,
  DomainError,
  entry,
  moveApplication,
  moveLease,
  post,
  todayIn,
  type LedgerLine,
} from '@mekone/domain';
import type { PaymentEvent, PaymentStart } from '@mekone/integrations';
import { inboxOf, keys, MANAGER_INBOX, type LeaseRec, type LedgerRec, type PaymentRec } from '../data/records.ts';
import { create, retrying, update, type Write } from '../data/store.ts';
import type { Actor, Deps } from '../deps.ts';
import { log, metric } from '../log.ts';
import {
  getApplication,
  getLease,
  getProperty,
  isOnLease,
  note,
  noteToAll,
  openApplication,
  openLease,
  primaryTenant,
} from './shared.ts';

export const listLedger = async (d: Deps, ownerId: string) =>
  (await d.store.query<LedgerRec>(`LEDGER#${ownerId}`, 'ENTRY#')).sort((a, b) =>
    `${a.date}${a.id}` < `${b.date}${b.id}` ? -1 : 1,
  );
/** Oldest first. */
export const listPayments = (d: Deps, ownerId: string) => d.store.queryIndex<PaymentRec>(`PAYMENTS#${ownerId}`);

export function ledgerWrite(ownerId: string, id: string, date: string, memo: string, lines: LedgerLine[]): Write {
  return create<LedgerRec>({ ...keys.ledger(ownerId, id), ...entry(id, ownerId, date, memo, lines) });
}

export function newPayment(
  d: Deps,
  p: Pick<PaymentRec, 'id' | 'ownerType' | 'ownerId' | 'purpose' | 'payerEmail' | 'lines'>,
): Omit<PaymentRec, 'v'> {
  const createdAt = d.now().toISOString();
  return {
    ...p,
    ...keys.payment(p.id),
    gsi1pk: `PAYMENTS#${p.ownerId}`,
    gsi1sk: `${createdAt}#${p.id}`,
    total: p.lines.reduce((sum, l) => sum + l.amount, 0),
    status: 'CREATED',
    providerRef: null,
    checkoutUrl: null,
    createdAt,
    note: null,
  };
}

const HOUR = 3_600_000;
const isOpen = (d: Deps, p: PaymentRec) =>
  p.status === 'CREATED' && d.now().getTime() - Date.parse(p.createdAt) < 23 * HOUR;

/**
 * Saves our payment record before calling the provider, and uses its id as the idempotency key. If anything fails
 * in between, the next click picks up the same payment instead of charging twice.
 */
async function begin(d: Deps, payment: PaymentRec, start: () => Promise<PaymentStart>): Promise<PaymentRec> {
  if (payment.providerRef) return payment;
  const started = await start();
  await retrying(async () => {
    const fresh = await getPayment(d, payment.id);
    if (fresh.providerRef) return;
    const checkoutUrl = started.state === 'REDIRECT' ? started.checkoutUrl : null;
    await d.store.write([update({ ...fresh, providerRef: started.providerRef, checkoutUrl })]);
  });
  if (started.state !== 'REDIRECT') await applyPaymentEvent(d, { type: started.state, paymentId: payment.id });
  return getPayment(d, payment.id);
}

export async function getPayment(d: Deps, id: string): Promise<PaymentRec> {
  const rec = await d.store.get<PaymentRec>(keys.payment(id).pk, 'META');
  if (!rec) throw new DomainError('NOT_FOUND', 'This payment does not exist.');
  return rec;
}

/** Finds the open payment for this purpose, or creates the next numbered attempt. */
async function openAttempt(
  d: Deps,
  base: Omit<Parameters<typeof newPayment>[1], 'id'>,
  extraWrites: Write[] = [],
): Promise<PaymentRec> {
  return retrying(async () => {
    const earlier = (await listPayments(d, base.ownerId)).filter((p) => p.purpose === base.purpose);
    // The index can lag, so read the newest one again from the table.
    const last = earlier.at(-1);
    const current = last ? await getPayment(d, last.id) : null;
    assertDomain(current?.status !== 'PROCESSING', 'CONFLICT', 'A payment is already being processed by the bank.');
    const total = base.lines.reduce((sum, l) => sum + l.amount, 0);
    if (current && isOpen(d, current) && current.total === total) return current;
    const id = `${base.ownerId}-${base.purpose.toLowerCase().replace('_', '-')}-${earlier.length + 1}`;
    const already = await d.store.get<PaymentRec>(keys.payment(id).pk, 'META');
    if (already) return already;
    const write = create<PaymentRec>(newPayment(d, { ...base, id }));
    await d.store.write([write, ...extraWrites]);
    return write.put as PaymentRec;
  });
}

const checkoutExpiry = (payment: PaymentRec, latest?: string) =>
  new Date(Math.min(Date.parse(payment.createdAt) + 23 * HOUR, latest ? Date.parse(latest) : Infinity)).toISOString();

export async function payApplicationFee(d: Deps, actor: Actor, applicationId: string): Promise<PaymentRec> {
  const app = await openApplication(d, actor, applicationId);
  assertDomain(app.status === 'AWAITING_FEE', 'CONFLICT', 'The application fee is already paid.');
  const { applicationFee } = await getProperty(d, app.propertyId);
  const payment = await openAttempt(d, {
    ownerType: 'APPLICATION',
    ownerId: app.id,
    purpose: 'FEE',
    payerEmail: app.applicant.email,
    lines: [{ kind: 'FEE', label: 'Application fee', amount: applicationFee }],
  });
  return begin(d, payment, () =>
    d.payments.start({
      paymentId: payment.id,
      method: 'CARD',
      customerEmail: payment.payerEmail,
      lines: payment.lines,
      returnUrl: `${d.siteUrl}/applications/${app.id}`,
      expiresAt: checkoutExpiry(payment),
    }),
  );
}

export async function payMoveInCosts(d: Deps, actor: Actor, leaseId: string): Promise<PaymentRec> {
  const lease = await openLease(d, actor, leaseId);
  assertDomain(isOnLease(lease, actor.email), 'FORBIDDEN', 'Only a tenant on the lease can pay.');
  assertDomain(lease.status === 'PENDING_PAYMENT', 'CONFLICT', 'There is no move-in payment due on this lease.');
  const payment = await openAttempt(d, {
    ownerType: 'LEASE',
    ownerId: lease.id,
    purpose: 'MOVE_IN',
    payerEmail: actor.email,
    lines: [
      { kind: 'DEPOSIT', label: 'Security deposit', amount: lease.deposit },
      { kind: 'RENT', label: `Rent from ${lease.startDate} to month end`, amount: lease.firstRent },
    ],
  });
  return begin(d, payment, () =>
    d.payments.start({
      paymentId: payment.id,
      method: 'ACH',
      customerEmail: payment.payerEmail,
      lines: payment.lines,
      returnUrl: `${d.siteUrl}/leases/${lease.id}`,
      saveForLater: true,
      expiresAt: checkoutExpiry(payment, lease.holdExpiresAt),
    }),
  );
}

/** What the tenant owes now, leaving out money that the bank is already moving. */
export async function amountDue(d: Deps, lease: LeaseRec): Promise<{ rent: number; deposit: number }> {
  if (!lease.moveInAt) return { rent: 0, deposit: 0 };
  const [entries, payments] = await Promise.all([listLedger(d, lease.id), listPayments(d, lease.id)]);
  const moving = (kind: string) =>
    payments
      .filter((p) => p.status === 'PROCESSING' || (p.purpose === 'RENT' && p.status === 'CREATED'))
      .flatMap((p) => p.lines)
      .reduce((sum, l) => (l.kind === kind ? sum + l.amount : sum), 0);
  const heldDeposit = -balance(entries, 'DEPOSIT_LIABILITY');
  const depositStillMatters = ['ACTIVE', 'NOTICE_GIVEN'].includes(lease.status);
  return {
    rent: Math.max(0, balance(entries, 'RECEIVABLE') - moving('RENT')),
    deposit: depositStillMatters ? Math.max(0, lease.deposit - heldDeposit - moving('DEPOSIT')) : 0,
  };
}

export async function payBalance(d: Deps, actor: Actor, leaseId: string): Promise<PaymentRec> {
  const lease = await openLease(d, actor, leaseId);
  assertDomain(isOnLease(lease, actor.email), 'FORBIDDEN', 'Only a tenant on the lease can pay.');
  const due = await amountDue(d, lease);
  const lines: PaymentRec['lines'] = [];
  if (due.rent > 0) lines.push({ kind: 'RENT', label: 'Balance due', amount: due.rent });
  if (due.deposit > 0) lines.push({ kind: 'DEPOSIT', label: 'Security deposit', amount: due.deposit });
  assertDomain(lines.length > 0, 'CONFLICT', 'Nothing is due on this lease.');
  const payment = await openAttempt(d, {
    ownerType: 'LEASE',
    ownerId: lease.id,
    purpose: 'BALANCE',
    payerEmail: actor.email,
    lines,
  });
  return begin(d, payment, () =>
    d.payments.start({
      paymentId: payment.id,
      method: 'ACH',
      customerEmail: payment.payerEmail,
      lines: payment.lines,
      returnUrl: `${d.siteUrl}/leases/${lease.id}`,
      expiresAt: checkoutExpiry(payment),
    }),
  );
}

/** Starts a rent payment that the daily job recorded. Safe to call again after a crash. */
export async function collectRent(d: Deps, lease: LeaseRec, payment: PaymentRec): Promise<void> {
  const savedMethodRef = lease.savedMethodRef;
  if (!savedMethodRef) {
    await applyPaymentEvent(d, { type: 'FAILED', paymentId: payment.id, reason: 'No bank account is saved.' });
    return;
  }
  try {
    await begin(d, payment, () =>
      d.payments.chargeSaved({
        paymentId: payment.id,
        customerEmail: payment.payerEmail,
        lines: payment.lines,
        savedMethodRef,
      }),
    );
  } catch (error) {
    // Leave it as CREATED. Tomorrow's run tries again with the same idempotency key.
    log.error('Could not start the rent payment', error, { paymentId: payment.id });
    metric('RentCollectionFailed');
    throw error;
  }
}

/** The only place where money changes state. Webhooks can repeat or arrive late, so every branch is idempotent. */
export async function applyPaymentEvent(d: Deps, event: PaymentEvent): Promise<void> {
  const startScreening = await retrying(async () => {
    const payment = await getPayment(d, event.paymentId);
    return payment.ownerType === 'APPLICATION' ? applyToFee(d, payment, event) : applyToLease(d, payment, event);
  });
  if (startScreening) await d.startScreening(startScreening);
  log.info('Payment event applied', { paymentId: event.paymentId, type: event.type });
}

const allowed: Record<PaymentEvent['type'], PaymentRec['status'][]> = {
  PROCESSING: ['CREATED'],
  SETTLED: ['CREATED', 'PROCESSING', 'FAILED'],
  FAILED: ['CREATED', 'PROCESSING'],
  RETURNED: ['SETTLED'],
};

async function applyToFee(d: Deps, payment: PaymentRec, event: PaymentEvent): Promise<string | null> {
  const app = await getApplication(d, payment.ownerId);
  if (!allowed[event.type].includes(payment.status)) {
    // A repeated webhook also restarts screening, in case the first try died before starting it.
    return event.type === 'SETTLED' && app.status === 'SCREENING' ? app.id : null;
  }
  const { timeZone } = await getProperty(d, app.propertyId);
  const today = todayIn(timeZone, d.now());
  const writes: Write[] = [
    update({ ...payment, status: event.type, note: 'reason' in event ? event.reason : payment.note }),
  ];
  let start: string | null = null;
  if (event.type === 'SETTLED') {
    const lines = post.feeReceived(payment.total);
    writes.push(ledgerWrite(app.id, `${payment.id}-receipt`, today, 'Application fee received', lines));
    if (app.status === 'AWAITING_FEE') {
      writes.push(update({ ...app, status: moveApplication(app.status, 'SCREENING') }));
      start = app.id;
    }
  } else if (event.type === 'RETURNED') {
    const lines = post.reversal(post.feeReceived(payment.total));
    writes.push(ledgerWrite(app.id, `${payment.id}-return`, today, 'Application fee returned by the bank', lines));
    writes.push(
      note(
        d,
        MANAGER_INBOX,
        'Application fee returned',
        `${app.applicant.name}: ${event.reason}`,
        `/applications/${app.id}`,
      ),
    );
  }
  await d.store.write(writes);
  return start;
}

const sumOf = (p: PaymentRec, kind: string) => p.lines.reduce((sum, l) => (l.kind === kind ? sum + l.amount : sum), 0);

async function applyToLease(d: Deps, payment: PaymentRec, event: PaymentEvent): Promise<null> {
  if (!allowed[event.type].includes(payment.status)) return null;
  const before = await getLease(d, payment.ownerId);
  const lease: LeaseRec = { ...before };
  const { timeZone } = await getProperty(d, lease.propertyId);
  const today = todayIn(timeZone, d.now());
  const isMoveIn = payment.purpose === 'MOVE_IN';
  const rent = sumOf(payment, 'RENT');
  const deposit = sumOf(payment, 'DEPOSIT');
  const writes: Write[] = [
    update({ ...payment, status: event.type, note: 'reason' in event ? event.reason : payment.note }),
  ];
  const ledger = (suffix: string, memo: string, lines: LedgerLine[]) => {
    if (lines.some((l) => l.amount !== 0))
      writes.push(ledgerWrite(lease.id, `${payment.id}-${suffix}`, today, memo, lines));
  };
  const tellManagers = (title: string, body: string) =>
    writes.push(note(d, MANAGER_INBOX, title, `${lease.unitLabel}: ${body}`, `/leases/${lease.id}`));

  if ('savedMethodRef' in event && event.savedMethodRef) lease.savedMethodRef = event.savedMethodRef;
  if (isMoveIn && event.type === 'SETTLED' && d.payments.name === 'mock') lease.savedMethodRef = 'mock';

  switch (event.type) {
    case 'PROCESSING':
      if (isMoveIn && lease.status === 'PENDING_PAYMENT') lease.status = moveLease(lease.status, 'PAYMENT_PROCESSING');
      break;

    case 'SETTLED':
      if (isMoveIn) ledger('charge', 'First month rent', post.rentCharged(rent));
      ledger('rent', isMoveIn ? 'First month rent received' : 'Rent received', post.rentReceived(rent));
      ledger('deposit', 'Security deposit received', post.depositReceived(deposit));
      if (isMoveIn && ['PENDING_PAYMENT', 'PAYMENT_PROCESSING'].includes(lease.status)) {
        lease.status = moveLease(lease.status, 'READY_FOR_MOVE_IN');
        const body = `Your payment cleared. From ${lease.startDate} you can get a temporary PIN for the move-in inspection.`;
        writes.push(...noteToAll(d, lease, 'You can move in', body));
      } else if (isMoveIn) {
        lease.alert = 'A move-in payment cleared after the hold ended. Refund it or make a new lease.';
        tellManagers('Late move-in payment', lease.alert);
      } else if (lease.alert && lease.moveInAt) lease.alert = null;
      break;

    case 'FAILED':
      if (isMoveIn && lease.status === 'PAYMENT_PROCESSING') lease.status = moveLease(lease.status, 'PENDING_PAYMENT');
      if (isMoveIn && lease.status === 'PENDING_PAYMENT') {
        // The bank's delay shouldn't cost the tenant the unit, so they get two more days to try again.
        const twoDays = new Date(d.now().getTime() + 48 * HOUR).toISOString();
        if (twoDays > lease.holdExpiresAt) lease.holdExpiresAt = twoDays;
      }
      if (!isMoveIn) lease.alert = `Payment failed: ${event.reason}`;
      if (!isMoveIn) tellManagers('Rent payment failed', event.reason);
      writes.push(note(d, inboxOf(payment.payerEmail), 'Your payment failed', event.reason, `/leases/${lease.id}`));
      break;

    case 'RETURNED': {
      ledger('rent-return', 'Rent returned by the bank', post.reversal(post.rentReceived(rent)));
      ledger('deposit-return', 'Security deposit returned by the bank', post.reversal(post.depositReceived(deposit)));
      lease.alert = `Payment returned: ${event.reason}`;
      if (isMoveIn && lease.status === 'READY_FOR_MOVE_IN') {
        // Not moved in yet, so undo the rent charge too and ask for the whole payment again.
        ledger('charge-return', 'First month rent charge undone', post.reversal(post.rentCharged(rent)));
        lease.status = moveLease(lease.status, 'PENDING_PAYMENT');
        lease.holdExpiresAt = new Date(d.now().getTime() + 48 * HOUR).toISOString();
        if (lease.inspectionCodeId) await d.locks.revoke({ unitId: lease.unitId, codeId: lease.inspectionCodeId });
        lease.inspectionCodeId = null;
      }
      tellManagers('Payment returned by the bank', event.reason);
      writes.push(
        note(d, inboxOf(payment.payerEmail), 'Your payment was returned', event.reason, `/leases/${lease.id}`),
      );
      metric('PaymentReturned');
      break;
    }
  }
  writes.push(update({ ...lease, gsi1pk: `LEASES#${lease.status}` }));
  await d.store.write(writes);
  return null;
}

/** Stands in for the bank while payments are mocked. */
export async function simulateBank(
  d: Deps,
  actor: Actor,
  paymentId: string,
  outcome: 'SETTLED' | 'FAILED' | 'RETURNED',
) {
  assertDomain(d.payments.name === 'mock', 'FORBIDDEN', 'Only demo payments can be simulated.');
  const payment = await getPayment(d, paymentId);
  if (payment.ownerType === 'LEASE') await openLease(d, actor, payment.ownerId);
  else await openApplication(d, actor, payment.ownerId);
  assertDomain(
    allowed[outcome].includes(payment.status),
    'CONFLICT',
    `This payment is ${payment.status.toLowerCase()}, so it cannot become ${outcome.toLowerCase()}.`,
  );
  await applyPaymentEvent(
    d,
    outcome === 'SETTLED'
      ? { type: outcome, paymentId }
      : {
          type: outcome,
          paymentId,
          reason: outcome === 'FAILED' ? 'Insufficient funds.' : 'Returned by the bank (R01).',
        },
  );
  return getPayment(d, paymentId);
}

export const rentPaymentId = (leaseId: string, month: string) => `${leaseId}-rent-${month}`;

export const rentWrites = (d: Deps, lease: LeaseRec, dueDate: string, amount: number): Write[] => {
  const month = dueDate.slice(0, 7);
  const id = rentPaymentId(lease.id, month);
  return [
    ledgerWrite(lease.id, `${id}-charge`, dueDate, `Rent for ${month}`, post.rentCharged(amount)),
    create<PaymentRec>(
      newPayment(d, {
        id,
        ownerType: 'LEASE',
        ownerId: lease.id,
        purpose: 'RENT',
        payerEmail: primaryTenant(lease).email,
        lines: [{ kind: 'RENT', label: `Rent for ${month}`, amount }],
      }),
    ),
  ];
};
