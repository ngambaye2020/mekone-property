import { describe, expect, it } from 'vitest';
import {
  addDays,
  assertInspectionComplete,
  balance,
  checklistFor,
  compareInspections,
  deadlineStatus,
  decide,
  depositDeadline,
  entry,
  firstOfNextMonth,
  leaseEndDate,
  moveApplication,
  moveLease,
  parseIsoDate,
  post,
  proratedFirstMonth,
  proratedLastMonth,
  settleDeposit,
  todayIn,
} from './index.ts';

describe('dates', () => {
  it('rejects dates that do not exist', () => {
    expect(() => parseIsoDate('2027-02-29')).toThrow(/real calendar date/);
    expect(() => parseIsoDate('1/2/2027')).toThrow(/YYYY-MM-DD/);
    expect(parseIsoDate('2028-02-29')).toEqual({ y: 2028, m: 2, d: 29 });
  });
  it('crosses month, year and leap boundaries', () => {
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
    expect(firstOfNextMonth('2027-12-15')).toBe('2028-01-01');
    expect(leaseEndDate('2027-01-15', 12)).toBe('2028-01-14');
    expect(leaseEndDate('2027-02-01', 12)).toBe('2028-01-31');
  });
  it('uses the property time zone for today', () => {
    expect(todayIn('America/New_York', new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-31');
  });
});

describe('proration', () => {
  it('charges a full month from the 1st and one day on the last day', () => {
    expect(proratedFirstMonth(150_000, '2027-04-01')).toBe(150_000);
    expect(proratedFirstMonth(150_000, '2027-04-30')).toBe(5_000);
  });
  it('rounds to a whole cent', () => {
    expect(proratedFirstMonth(100_000, '2027-01-15')).toBe(54_839);
    expect(proratedLastMonth(100_000, '2027-01-14')).toBe(45_161);
  });
});

describe('decision rules', () => {
  const base = {
    screening: { creditScore: 720, evictionsLast7Years: 0, reportId: 's' },
    income: { verifiedMonthlyIncome: 450_000, reportId: 'i' },
    monthlyRent: 150_000,
    roommateCount: 0,
    criteria: { minCreditScore: 650, minIncomeMultiple: 3 },
  };
  it('approves when every criterion is met, including the exact boundary', () => {
    expect(decide(base)).toEqual({ outcome: 'APPROVE', reasons: [] });
  });
  it.each([
    ['low score', { screening: { creditScore: 649, evictionsLast7Years: 0, reportId: 's' } }],
    ['no score', { screening: { creditScore: null, evictionsLast7Years: 0, reportId: 's' } }],
    ['eviction', { screening: { creditScore: 720, evictionsLast7Years: 1, reportId: 's' } }],
    ['low income', { income: { verifiedMonthlyIncome: 449_999, reportId: 'i' } }],
    ['failed screening', { screening: null }],
    ['failed income check', { income: null }],
    ['unscreened roommate', { roommateCount: 1 }],
  ])('sends %s to a person, with a reason', (_name, change) => {
    const result = decide({ ...base, ...change });
    expect(result.outcome).toBe('REVIEW');
    expect(result.reasons).toHaveLength(1);
  });
});

describe('ledger', () => {
  it('rejects an entry that does not balance', () => {
    expect(() => entry('x', 'l', '2027-01-01', 'bad', [{ account: 'RENT_INCOME', amount: 5 }])).toThrow(/balance/);
  });
  it('keeps deposit money apart from operating money', () => {
    const entries = [
      entry('1', 'l', '2027-01-01', 'deposit', post.depositReceived(150_000)),
      entry('2', 'l', '2027-01-01', 'charge', post.rentCharged(80_000)),
      entry('3', 'l', '2027-01-01', 'rent', post.rentReceived(80_000)),
    ];
    expect(balance(entries, 'DEPOSIT_CASH')).toBe(150_000);
    expect(balance(entries, 'OPERATING_CASH')).toBe(80_000);
    expect(balance(entries, 'RECEIVABLE')).toBe(0);
    expect(balance(entries, 'DEPOSIT_LIABILITY')).toBe(-150_000);
  });
  it('clears the deposit after deductions and refund', () => {
    const s = settleDeposit(150_000, [{ room: 'Kitchen', item: 'Floor', description: 'Burn mark', amount: 40_000 }]);
    const entries = [
      entry('1', 'l', '2027-01-01', 'in', post.depositReceived(150_000)),
      entry('2', 'l', '2027-01-01', 'repairs', post.repairsDeducted(s.withheld, s.excess)),
      entry('3', 'l', '2027-01-01', 'refund', post.depositRefunded(s.refund)),
    ];
    expect(s.refund).toBe(110_000);
    expect(balance(entries, 'DEPOSIT_CASH')).toBe(0);
    expect(balance(entries, 'DEPOSIT_LIABILITY')).toBe(0);
    expect(balance(entries, 'OPERATING_CASH')).toBe(40_000);
  });
  it('turns repairs above the deposit into money owed', () => {
    const s = settleDeposit(100, [{ room: 'Kitchen', item: 'Floor', description: 'Burn mark', amount: 250 }]);
    expect(s).toMatchObject({ withheld: 100, refund: 0, excess: 150 });
    expect(balance([{ lines: post.repairsDeducted(s.withheld, s.excess) }], 'RECEIVABLE')).toBe(150);
  });
});

describe('deposit deadline', () => {
  it('counts from the day the unit was vacated', () => {
    expect(depositDeadline('2027-01-31', 30)).toBe('2027-03-02');
    expect(() => depositDeadline('2027-01-31', 0)).toThrow();
  });
  it('is on time on the deadline itself', () => {
    expect(deadlineStatus('2027-03-02', '2027-03-02')).toBe('DUE_SOON');
    expect(deadlineStatus('2027-03-02', '2027-03-03')).toBe('OVERDUE');
    expect(deadlineStatus('2027-03-02', '2027-02-01')).toBe('ON_TRACK');
  });
});

describe('inspection', () => {
  const list = checklistFor({ bedrooms: 2, bathrooms: 1.5 });
  const items = list.flatMap((r) =>
    r.items.map((item) => ({ room: r.room, item, condition: 'GOOD' as const, notes: '' })),
  );
  const photos = list.map((r) => ({ room: r.room, item: r.items[0] as string }));
  it('accepts a complete inspection and names what is missing', () => {
    expect(() => assertInspectionComplete(list, items, photos)).not.toThrow();
    expect(() => assertInspectionComplete(list, items.slice(1), photos)).toThrow(/Living room, Walls/);
    expect(() => assertInspectionComplete(list, items, photos.slice(1))).toThrow(/living room/);
  });
  it('flags only items that got worse', () => {
    const after = items.map((i, n) => (n === 1 ? { ...i, condition: 'DAMAGED' as const } : i));
    expect(compareInspections(list, items, after).filter((c) => c.worsened)).toHaveLength(1);
    expect(compareInspections(list, after, items).filter((c) => c.worsened)).toHaveLength(0);
  });
});

describe('lifecycle', () => {
  it('has no path from screening straight to a denial', () => {
    expect(() => moveApplication('SCREENING', 'DENIED')).toThrow(/cannot move/);
    expect(moveApplication('NEEDS_REVIEW', 'DENIED')).toBe('DENIED');
  });
  it('does not let a tenant move in before payment', () => {
    expect(() => moveLease('PENDING_PAYMENT', 'ACTIVE')).toThrow();
    expect(() => moveLease('PAYMENT_PROCESSING', 'EXPIRED')).toThrow();
  });
});
