import { deadlineStatus, firstOfNextMonth, proratedLastMonth } from '@mekone/domain';
import { keys, MANAGER_INBOX, type LeaseRec, type PaymentRec } from '../data/records.ts';
import { retrying, WriteConflict } from '../data/store.ts';
import type { Deps } from '../deps.ts';
import { log, metric } from '../log.ts';
import { expireHold, saveLease } from './leases.ts';
import { collectRent, listPayments, rentPaymentId, rentWrites } from './payments.ts';
import { getLease, note, todayFor } from './shared.ts';

const leasesIn = async (d: Deps, statuses: string[]) =>
  (await Promise.all(statuses.map((s) => d.store.queryIndex<LeaseRec>(`LEASES#${s}`)))).flat();

/** Runs every lease even when one fails, then fails the job so the alarm fires and Lambda tries again. */
async function forEachLease(leases: LeaseRec[], job: string, work: (lease: LeaseRec) => Promise<void>) {
  let failed = 0;
  for (const lease of leases) {
    try {
      await work(lease);
    } catch (error) {
      failed++;
      log.error(`${job} failed for a lease`, error, { leaseId: lease.id });
    }
  }
  log.info(`${job} finished`, { leases: leases.length, failed });
  return failed;
}

/** Charges rent for each month that has started. Running it twice, or after missed days, gives the same result. */
export async function chargeRent(d: Deps, found: LeaseRec): Promise<void> {
  const today = await todayFor(d, found.propertyId);
  for (;;) {
    const posted = await retrying(async () => {
      const lease = await getLease(d, found.id);
      const due = lease.nextRentDate;
      if (!['ACTIVE', 'NOTICE_GIVEN'].includes(lease.status) || due > today) return false;
      if (lease.moveOutDate && due > lease.moveOutDate) return false;
      const isLastMonth = lease.moveOutDate?.slice(0, 7) === due.slice(0, 7);
      const amount = isLastMonth ? proratedLastMonth(lease.rent, lease.moveOutDate as string) : lease.rent;
      await d.store.write([
        saveLease({ ...lease, nextRentDate: firstOfNextMonth(due) }),
        ...rentWrites(d, lease, due, amount),
      ]);
      metric('RentCharged');
      return true;
    });
    if (!posted) break;
  }
  // Collect what was just posted, plus anything that an earlier run recorded but couldn't start.
  const months = new Set((await listPayments(d, found.id)).filter((p) => p.purpose === 'RENT').map((p) => p.id));
  months.add(rentPaymentId(found.id, today.slice(0, 7)));
  for (const id of months) {
    const payment = await d.store.get<PaymentRec>(keys.payment(id).pk, 'META');
    if (payment?.status === 'CREATED') await collectRent(d, await getLease(d, found.id), payment);
  }
}

async function remindAboutDeposit(d: Deps, lease: LeaseRec): Promise<void> {
  const today = await todayFor(d, lease.propertyId);
  const deadline = lease.refundDeadline as string;
  const status = deadlineStatus(deadline, today);
  if (status === 'ON_TRACK') return;
  if (status === 'OVERDUE') metric('DepositOverdue');
  const title = status === 'OVERDUE' ? 'Deposit refund is overdue' : 'Deposit refund is due soon';
  const id = `${d.now().toISOString().slice(0, 10)}#deposit-${lease.id}`;
  try {
    await d.store.write([
      note(d, MANAGER_INBOX, title, `${lease.unitLabel}: due ${deadline}`, `/leases/${lease.id}`, id),
    ]);
  } catch (error) {
    if (!(error instanceof WriteConflict)) throw error; // Today's reminder already exists.
  }
}

export async function runHourly(d: Deps): Promise<void> {
  const failed = await forEachLease(
    await leasesIn(d, ['PENDING_SIGNATURE', 'PENDING_PAYMENT']),
    'Hold expiry',
    async (l) => {
      await expireHold(d, l.id);
    },
  );
  if (failed) throw new Error(`${failed} hold(s) could not be checked`);
}

export async function runDaily(d: Deps): Promise<void> {
  const failed =
    (await forEachLease(await leasesIn(d, ['ACTIVE', 'NOTICE_GIVEN']), 'Rent', (l) => chargeRent(d, l))) +
    (await forEachLease(await leasesIn(d, ['DEPOSIT_REVIEW', 'REFUND_PENDING']), 'Deposit reminder', (l) =>
      remindAboutDeposit(d, l),
    ));
  if (failed) throw new Error(`${failed} lease(s) failed in the daily job`);
}
