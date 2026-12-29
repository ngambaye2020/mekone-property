import type { Cents } from './money.ts';

export const ACCOUNTS = {
  OPERATING_CASH: 'Operating cash',
  DEPOSIT_CASH: 'Security deposit cash',
  RECEIVABLE: 'Rent receivable',
  DEPOSIT_LIABILITY: 'Security deposit owed to tenant',
  RENT_INCOME: 'Rent income',
  FEE_INCOME: 'Application fee income',
  REPAIR_RECOVERY: 'Repair recovery',
} as const;

export type Account = keyof typeof ACCOUNTS;

export interface LedgerLine {
  account: Account;
  /** Positive is a debit, negative is a credit. */
  amount: Cents;
}

export interface LedgerEntry {
  id: string;
  /** Lease or application that the entry belongs to. */
  ownerId: string;
  date: string;
  memo: string;
  lines: LedgerLine[];
}

/** Every entry must sum to zero. An unbalanced entry is a bug, so this throws a plain Error. */
export function entry(id: string, ownerId: string, date: string, memo: string, lines: LedgerLine[]): LedgerEntry {
  const kept = lines.filter((l) => l.amount !== 0);
  if (kept.some((l) => !Number.isSafeInteger(l.amount))) throw new Error(`Ledger entry ${id} has a non-integer amount`);
  const sum = kept.reduce((total, l) => total + l.amount, 0);
  if (sum !== 0 || kept.length < 2) throw new Error(`Ledger entry ${id} does not balance (off by ${sum})`);
  return { id, ownerId, date, memo, lines: kept };
}

const move = (debit: Account, credit: Account, amount: Cents): LedgerLine[] => [
  { account: debit, amount },
  { account: credit, amount: -amount },
];

export const post = {
  feeReceived: (amount: Cents) => move('OPERATING_CASH', 'FEE_INCOME', amount),
  rentCharged: (amount: Cents) => move('RECEIVABLE', 'RENT_INCOME', amount),
  rentReceived: (amount: Cents) => move('OPERATING_CASH', 'RECEIVABLE', amount),
  depositReceived: (amount: Cents) => move('DEPOSIT_CASH', 'DEPOSIT_LIABILITY', amount),
  depositRefunded: (amount: Cents) => move('DEPOSIT_LIABILITY', 'DEPOSIT_CASH', amount),
  /** Repairs come out of the deposit first. Anything above the deposit becomes money the tenant owes. */
  repairsDeducted: (fromDeposit: Cents, excess: Cents): LedgerLine[] => [
    ...move('DEPOSIT_LIABILITY', 'REPAIR_RECOVERY', fromDeposit),
    ...move('OPERATING_CASH', 'DEPOSIT_CASH', fromDeposit),
    ...move('RECEIVABLE', 'REPAIR_RECOVERY', excess),
  ],
  reversal: (lines: LedgerLine[]): LedgerLine[] => lines.map((l) => ({ ...l, amount: -l.amount })),
};

export function balance(entries: Pick<LedgerEntry, 'lines'>[], account: Account): Cents {
  return entries.flatMap((e) => e.lines).reduce((sum, l) => (l.account === account ? sum + l.amount : sum), 0);
}

export function balances(entries: Pick<LedgerEntry, 'lines'>[]): { account: Account; label: string; amount: Cents }[] {
  return (Object.keys(ACCOUNTS) as Account[]).map((account) => ({
    account,
    label: ACCOUNTS[account],
    amount: balance(entries, account),
  }));
}
