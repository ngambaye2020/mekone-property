import { checklistFor, type InspectionItem } from '@mekone/domain';
import type { PaymentProvider } from '@mekone/integrations';
import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it } from 'vitest';
import { MANAGER_INBOX, type LeaseRec, type NoteRec, type UnitRec } from './data/records.ts';
import type { Actor } from './deps.ts';
import { createServer, handleGraphql } from './graphql/server.ts';
import { localDeps, seed, seedManager as manager, type LocalDeps } from './local/deps.ts';
import * as apps from './services/applications.ts';
import * as jobs from './services/jobs.ts';
import * as leases from './services/leases.ts';
import * as pay from './services/payments.ts';
import { getApplication, getLease, getUnit } from './services/shared.ts';

const person = (email: string, name = 'Ana Tenant'): Actor => ({ email, name, isManager: false });
const ana = person('ana@example.com');
const ben = person('ben@example.com', 'Ben Roommate');
const stranger = person('eve@example.com', 'Eve');

let d: LocalDeps;
let unit: UnitRec;
const at = (date: string) => d.setNow(new Date(`${date}T17:00:00Z`));

beforeEach(async () => {
  d = localDeps();
  at('2027-01-15');
  unit = (await seed(d))[0] as UnitRec;
});

async function apply(actor = ana, extra: Partial<apps.ApplicationInput> = {}) {
  const app = await apps.submitApplication(d, actor, {
    unitId: unit.id,
    fullName: actor.name,
    phone: '614-555-0100',
    employer: 'Example Co',
    statedMonthlyIncomeCents: 500_000,
    desiredMoveIn: '2027-01-15',
    roommates: [],
    consentToScreening: true,
    ...extra,
  });
  await pay.payApplicationFee(d, actor, app.id);
  return getApplication(d, app.id);
}

async function signedLease(tenants: Actor[] = [ana]) {
  const roommates = tenants.slice(1).map((t) => ({ name: t.name, email: t.email }));
  let app = await apply(tenants[0], { roommates });
  if (app.status === 'NEEDS_REVIEW') app = await apps.decideApplication(d, manager, app.id, true, '');
  const lease = await leases.createLease(d, tenants[0] as Actor, app.id, '2027-01-15');
  for (const t of tenants)
    await leases.signLease(
      d,
      t,
      { leaseId: lease.id, typedName: t.name, documentHash: lease.documentHash, agree: true },
      '203.0.113.9',
    );
  return getLease(d, lease.id);
}

const goodItems = (change: Partial<InspectionItem> = {}): InspectionItem[] =>
  checklistFor(unit).flatMap((r) =>
    r.items.map((item) => ({ room: r.room, item, condition: 'GOOD' as const, notes: '', ...change })),
  );

async function addPhotos(actor: Actor, leaseId: string) {
  for (const { room, items } of checklistFor(unit)) {
    const item = items[0] as string;
    const up = await leases.requestPhotoUpload(d, actor, {
      leaseId,
      room,
      item,
      contentType: 'image/jpeg',
      sizeBytes: 3,
    });
    await expect(leases.confirmPhotoUpload(d, actor, leaseId, up.photoId)).rejects.toThrow(/not finished/);
    await d.files.put(up.uploadUrl.replace('/local-files/', ''), new Uint8Array(3), 'image/jpeg');
    await leases.confirmPhotoUpload(d, actor, leaseId, up.photoId);
  }
}

async function activeLease() {
  const lease = await signedLease();
  const payment = await pay.payMoveInCosts(d, ana, lease.id);
  await pay.simulateBank(d, ana, payment.id, 'SETTLED');
  await leases.issueInspectionPin(d, ana, lease.id);
  await addPhotos(ana, lease.id);
  const { pin } = await leases.submitMoveIn(d, ana, lease.id, goodItems());
  expect(pin).toMatch(/^\d{6}$/);
  return getLease(d, lease.id);
}

const balanceOf = async (id: string, account: string) =>
  (await pay.listLedger(d, id)).flatMap((e) => e.lines).reduce((s, l) => (l.account === account ? s + l.amount : s), 0);

describe('apply and screen', () => {
  it('approves automatically when every rule passes', async () => {
    const app = await apply();
    expect(app).toMatchObject({ status: 'APPROVED', decidedBy: 'Automatic rules' });
    expect(await balanceOf(app.id, 'FEE_INCOME')).toBe(-4_000);
  });
  it.each(['lowcredit', 'eviction', 'nocredit', 'lowincome', 'vendorfail'])('sends %s to a manager', async (tag) => {
    const app = await apply(person(`x+${tag}@example.com`));
    expect(app.status).toBe('NEEDS_REVIEW');
    expect(app.reviewReasons).toHaveLength(1);
  });
  it('needs a reason for a denial and gives the applicant the notice', async () => {
    const app = await apply(person('x+lowcredit@example.com'));
    await expect(apps.decideApplication(d, manager, app.id, false, 'no')).rejects.toThrow(/reason/);
    const denied = await apps.decideApplication(d, manager, app.id, false, 'Credit score below the minimum.');
    expect(denied.notice).toMatch(/free copy of your report/);
    await expect(apps.decideApplication(d, ana, app.id, true, '')).rejects.toThrow(/manager/);
  });
  it('requires consent and blocks a second open application', async () => {
    await expect(apply(ana, { consentToScreening: false })).rejects.toThrow(/consent/);
    await apply();
    await expect(apply()).rejects.toThrow(/already have/);
  });
});

describe('sign and pay', () => {
  it('lets only one of two approved applicants reserve the unit', async () => {
    const [a, b] = [await apply(ana), await apply(ben)];
    const results = await Promise.allSettled([
      leases.createLease(d, ana, a.id, '2027-01-15'),
      leases.createLease(d, ben, b.id, '2027-01-15'),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((await getUnit(d, unit.id)).status).toBe('HELD');
  });
  it('waits for every roommate and records the signatures', async () => {
    const lease = await signedLease([ana, ben]);
    expect(lease.status).toBe('PENDING_PAYMENT');
    expect(lease.signers.every((s) => s.signedAt && s.ip === '203.0.113.9')).toBe(true);
    const pdf = await PDFDocument.load(await d.files.read(lease.signedDocumentKey as string));
    expect(pdf.getPageCount()).toBe(2);
  });
  it('rejects a wrong name, a changed document and an outsider', async () => {
    const app = await apply();
    const l = await leases.createLease(d, ana, app.id, '2027-01-15');
    const input = { leaseId: l.id, typedName: ana.name, documentHash: l.documentHash, agree: true };
    await expect(leases.signLease(d, ana, { ...input, typedName: 'Someone' }, null)).rejects.toThrow(/exactly/);
    await expect(leases.signLease(d, ana, { ...input, documentHash: 'x' }, null)).rejects.toThrow(/changed/);
    await expect(leases.signLease(d, stranger, input, null)).rejects.toThrow(/does not exist/);
  });
  it('waits for ACH to settle, then keeps deposit and rent apart', async () => {
    const lease = await signedLease();
    const payment = await pay.payMoveInCosts(d, ana, lease.id);
    expect((await getLease(d, lease.id)).status).toBe('PAYMENT_PROCESSING');
    expect(await pay.listLedger(d, lease.id)).toHaveLength(0);
    await expect(leases.issueInspectionPin(d, ana, lease.id)).rejects.toThrow(/cleared/);
    const settled = { type: 'SETTLED' as const, paymentId: payment.id };
    await Promise.all([pay.applyPaymentEvent(d, settled), pay.applyPaymentEvent(d, settled)]);
    expect(await balanceOf(lease.id, 'DEPOSIT_CASH')).toBe(120_000);
    expect(await balanceOf(lease.id, 'OPERATING_CASH')).toBe(lease.firstRent);
    expect(lease.firstRent).toBe(Math.round((120_000 * 17) / 31));
  });
  it('lets the tenant pay again after the bank declines', async () => {
    const lease = await signedLease();
    const first = await pay.payMoveInCosts(d, ana, lease.id);
    await pay.simulateBank(d, ana, first.id, 'FAILED');
    const second = await pay.payMoveInCosts(d, ana, lease.id);
    expect(second.id).not.toBe(first.id);
    await pay.simulateBank(d, ana, second.id, 'SETTLED');
    expect((await getLease(d, lease.id)).status).toBe('READY_FOR_MOVE_IN');
  });
  it('takes back access when a payment is returned before move-in', async () => {
    const lease = await signedLease();
    const payment = await pay.payMoveInCosts(d, ana, lease.id);
    await pay.simulateBank(d, ana, payment.id, 'SETTLED');
    await leases.issueInspectionPin(d, ana, lease.id);
    await pay.simulateBank(d, ana, payment.id, 'RETURNED');
    expect(await getLease(d, lease.id)).toMatchObject({ status: 'PENDING_PAYMENT', inspectionCodeId: null });
    for (const account of ['DEPOSIT_CASH', 'OPERATING_CASH', 'RECEIVABLE', 'RENT_INCOME'])
      expect(await balanceOf(lease.id, account)).toBe(0);
  });
  it('ends an unpaid hold and lists the unit again', async () => {
    const lease = await signedLease();
    at('2027-01-17');
    await jobs.runHourly(d);
    expect((await getLease(d, lease.id)).status).toBe('PENDING_PAYMENT');
    at('2027-01-19');
    await jobs.runHourly(d);
    expect((await getLease(d, lease.id)).status).toBe('EXPIRED');
    expect((await getUnit(d, unit.id)).status).toBe('AVAILABLE');
    const again = await leases.createLease(d, ana, lease.applicationId, '2027-01-20');
    expect(again.status).toBe('PENDING_SIGNATURE');
  });
  it('reuses an unfinished checkout and never expires a payment in flight', async () => {
    let calls = 0;
    const stub: PaymentProvider = {
      name: 'stripe',
      start: async (r) => ({
        state: 'REDIRECT',
        checkoutUrl: `https://pay.example/${++calls}`,
        providerRef: r.paymentId,
      }),
      chargeSaved: async (r) => ({ state: 'PROCESSING', providerRef: r.paymentId }),
      payOut: async (i) => ({ state: 'MANUAL', ref: i.payoutId }),
    };
    const lease = await signedLease();
    d.payments = stub;
    const one = await pay.payMoveInCosts(d, ana, lease.id);
    const two = await pay.payMoveInCosts(d, ana, lease.id);
    expect([two.id, two.checkoutUrl, calls]).toEqual([one.id, one.checkoutUrl, 1]);
    await pay.applyPaymentEvent(d, { type: 'PROCESSING', paymentId: one.id, savedMethodRef: 'cus|pm' });
    at('2027-02-10');
    await jobs.runHourly(d);
    expect((await getLease(d, lease.id)).status).toBe('PAYMENT_PROCESSING');
    await expect(pay.simulateBank(d, ana, one.id, 'SETTLED')).rejects.toThrow(/demo/);
  });
});

describe('move in and rent', () => {
  it('needs a condition for each item and a photo of each room', async () => {
    const lease = await signedLease();
    const payment = await pay.payMoveInCosts(d, ana, lease.id);
    await pay.simulateBank(d, ana, payment.id, 'SETTLED');
    await expect(leases.submitMoveIn(d, ana, lease.id, goodItems())).rejects.toThrow(/photo of the living room/);
  });
  it('charges rent once a month, even when the job repeats or misses days', async () => {
    const lease = await activeLease();
    expect((await getUnit(d, unit.id)).status).toBe('OCCUPIED');
    at('2027-03-02');
    await jobs.runDaily(d);
    await jobs.runDaily(d);
    const rent = (await pay.listPayments(d, lease.id)).filter((p) => p.purpose === 'RENT');
    expect(rent.map((p) => [p.id.slice(-7), p.status])).toEqual([
      ['2027-02', 'PROCESSING'],
      ['2027-03', 'PROCESSING'],
    ]);
    expect(await balanceOf(lease.id, 'RECEIVABLE')).toBe(240_000);
    expect(await pay.amountDue(d, await getLease(d, lease.id))).toEqual({ rent: 0, deposit: 0 });
  });
  it('lets the tenant pay after a failed rent payment', async () => {
    const lease = await activeLease();
    at('2027-02-01');
    await jobs.runDaily(d);
    const rent = (await pay.listPayments(d, lease.id)).at(-1);
    await pay.simulateBank(d, ana, rent?.id as string, 'FAILED');
    expect((await getLease(d, lease.id)).alert).toMatch(/failed/);
    const retry = await pay.payBalance(d, ana, lease.id);
    expect(retry.total).toBe(120_000);
    await pay.simulateBank(d, ana, retry.id, 'SETTLED');
    expect((await getLease(d, lease.id)).alert).toBeNull();
    await expect(pay.payBalance(d, ana, lease.id)).rejects.toThrow(/Nothing is due/);
  });
  it('tries the bank again the next day when the provider was down', async () => {
    const lease = await activeLease();
    const working = d.payments;
    d.payments = {
      ...working,
      name: 'mock',
      chargeSaved: async () => Promise.reject(new Error('down')),
    } as PaymentProvider;
    at('2027-02-01');
    await expect(jobs.runDaily(d)).rejects.toThrow(/1 lease/);
    d.payments = working;
    at('2027-02-02');
    await jobs.runDaily(d);
    const rent = (await pay.listPayments(d, lease.id)).filter((p) => p.purpose === 'RENT');
    expect(rent.map((p) => p.status)).toEqual(['PROCESSING']);
  });
});

describe('move out', () => {
  async function vacated(): Promise<LeaseRec> {
    const lease = await activeLease();
    await expect(leases.giveNotice(d, ana, lease.id, '2027-01-20')).rejects.toThrow(/earliest/);
    await leases.giveNotice(d, ana, lease.id, '2027-02-14');
    at('2027-02-14');
    await jobs.runDaily(d);
    const rent = (await pay.listPayments(d, lease.id)).at(-1);
    expect(rent?.total).toBe(60_000); // 14 of 28 days
    await pay.simulateBank(d, ana, rent?.id as string, 'SETTLED');
    await expect(
      leases.requestPhotoUpload(d, ana, {
        leaseId: lease.id,
        room: 'Kitchen',
        item: 'Appliances',
        contentType: 'image/png',
        sizeBytes: 1,
      }),
    ).rejects.toThrow(/manager/);
    await addPhotos(manager, lease.id);
    const items = goodItems();
    items[0] = { ...(items[0] as InspectionItem), condition: 'DAMAGED' };
    return leases.submitMoveOut(d, manager, lease.id, '2027-02-14', items);
  }
  const damage = { room: 'Living room', item: 'Walls and ceiling', description: 'Hole in the wall', amount: 25_000 };

  it('deducts repairs, refunds the rest and clears the deposit account', async () => {
    const lease = await vacated();
    expect(lease).toMatchObject({ status: 'DEPOSIT_REVIEW', refundDeadline: '2027-03-16', residentCodeId: null });
    await expect(leases.finalizeDeposit(d, ana, lease.id, [])).rejects.toThrow(/manager/);
    const closed = await leases.finalizeDeposit(d, manager, lease.id, [damage]);
    expect(closed).toMatchObject({ status: 'CLOSED', settlement: { refund: 95_000, withheld: 25_000 } });
    expect(await d.files.exists(closed.receiptKey as string)).toBe(true);
    expect(await balanceOf(lease.id, 'DEPOSIT_CASH')).toBe(0);
    expect(await balanceOf(lease.id, 'DEPOSIT_LIABILITY')).toBe(0);
    expect(await balanceOf(lease.id, 'RECEIVABLE')).toBe(0);
    expect((await getUnit(d, unit.id)).status).toBe('TURNOVER');
  });
  it('waits for the manager when the provider cannot send money', async () => {
    const lease = await vacated();
    d.payments = { name: 'stripe', payOut: async () => ({ state: 'MANUAL', ref: 'x' }) } as unknown as PaymentProvider;
    expect((await leases.finalizeDeposit(d, manager, lease.id, [])).status).toBe('REFUND_PENDING');
    expect((await leases.recordRefund(d, manager, lease.id, 'WIRE-1')).refundRef).toBe('WIRE-1');
    await expect(leases.recordRefund(d, manager, lease.id, 'WIRE-2')).rejects.toThrow(/cannot move/);
  });
  it('reminds managers once a day near the deadline', async () => {
    await vacated();
    at('2027-03-01');
    await jobs.runDaily(d);
    const reminders = async () =>
      (await d.store.query<NoteRec>(MANAGER_INBOX, 'NOTE#')).filter((n) => /refund/.test(n.title)).map((n) => n.title);
    expect(await reminders()).toEqual([]);
    at('2027-03-10');
    await jobs.runDaily(d);
    await jobs.runDaily(d);
    at('2027-03-17');
    await jobs.runDaily(d);
    expect(await reminders()).toEqual(['Deposit refund is due soon', 'Deposit refund is overdue']);
  });
});

describe('graphql', () => {
  const server = createServer({ introspection: false });
  const ready = server.start();
  const call = async (query: string, actor: Actor | null, variables = {}) => {
    await ready;
    const out = await handleGraphql(
      server,
      {
        method: 'POST',
        search: '',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query, variables }),
      },
      { deps: d, actor, ip: null },
    );
    return JSON.parse(out.body);
  };
  const code = (r: { errors?: { extensions: { code: string } }[] }) => r.errors?.[0]?.extensions.code;

  it('lists available units to anyone and nothing private', async () => {
    expect((await call('{ availableUnits { label rent property { name } } }', null)).data.availableUnits).toHaveLength(
      3,
    );
    expect(code(await call('{ myLeases { id } }', null))).toBe('UNAUTHENTICATED');
    expect(code(await call('{ units { id } }', ana))).toBe('FORBIDDEN');
  });
  it('counts each browser once, even when visits arrive together', async () => {
    const visit = (visitorId: string | null) =>
      call('mutation($visitorId: ID) { countVisit(visitorId: $visitorId) }', null, { visitorId });
    const [a, b, c] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    await Promise.all([a, a, b, c].map(visit));
    expect((await visit(a)).data.countVisit).toBe(3);
    expect((await visit(null)).data.countVisit).toBe(3);
    expect(code(await visit('not-an-id'))).toBe('BAD_USER_INPUT');
  });
  it("hides other people's records and hides screening results from applicants", async () => {
    const app = await apply(person('x+lowcredit@example.com'));
    const q = 'query($id: ID!) { application(id: $id) { status review { creditScore reasons } } }';
    expect(code(await call(q, stranger, { id: app.id }))).toBe('NOT_FOUND');
    expect((await call(q, app.applicant as Actor, { id: app.id })).data.application.review).toBeNull();
    expect((await call(q, manager, { id: app.id })).data.application.review.creditScore).toBe(560);
  });
  it('blocks introspection and oversized queries', async () => {
    expect((await call('{ __schema { types { name } } }', null)).errors).toBeDefined();
    const many = Array.from({ length: 600 }, (_, i) => `a${i}: me { email }`).join(' ');
    expect((await call(`{ ${many} }`, null)).errors).toBeDefined();
  });
  it('does not leak internal errors', async () => {
    d.store.queryIndex = async () => Promise.reject(new Error('secret table name'));
    expect(JSON.stringify(await call('{ availableUnits { id } }', null))).not.toContain('secret');
  });
  it('resolves every lease field', async () => {
    const lease = await activeLease();
    const q = `query($id: ID!) { lease(id: $id) { status hasInspectionPin documentUrl signedDocumentUrl rentDue depositDue
      checklist { room items } comparison { room before after worsened } photos { url phase } payments { id status lines { label amount } }
      ledger { memo lines { account amount } } balances { account amount } alert } }`;
    const r = await call(q, ana, { id: lease.id });
    expect(r.errors).toBeUndefined();
    expect(r.data.lease.photos).toHaveLength(4);
  });
});
