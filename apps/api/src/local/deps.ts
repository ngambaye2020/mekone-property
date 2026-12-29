import { MockIncome, MockLock, MockPayments, MockScreening, type PaymentProvider } from '@mekone/integrations';
import { MemoryStore } from '../data/memory-store.ts';
import type { Deps } from '../deps.ts';
import { MemoryFiles } from '../files.ts';
import { recordDecision, runIncomeCheck, runScreening } from '../services/applications.ts';
import { createProperty, createUnit } from '../services/properties.ts';

export interface LocalDeps extends Deps {
  files: MemoryFiles;
  setNow(date: Date): void;
}

/** In-memory versions of everything. Nothing here can reach AWS, and no Lambda imports it. */
export function localDeps(overrides: { payments?: PaymentProvider; siteUrl?: string } = {}): LocalDeps {
  let offset = 0;
  const deps: LocalDeps = {
    store: new MemoryStore(),
    files: new MemoryFiles(),
    payments: overrides.payments ?? new MockPayments(),
    screening: new MockScreening(),
    income: new MockIncome(),
    locks: new MockLock(),
    siteUrl: overrides.siteUrl ?? 'http://localhost:5173',
    now: () => new Date(Date.now() + offset),
    setNow: (date) => {
      offset = date.getTime() - Date.now();
    },
    async startScreening(id) {
      const [screening, income] = await Promise.all([
        runScreening(deps, id).catch(() => null),
        runIncomeCheck(deps, id).catch(() => null),
      ]);
      await recordDecision(deps, id, { screening, income });
    },
  };
  return deps;
}

export const seedManager = { email: 'manager@example.com', name: 'Morgan Manager', isManager: true };

export async function seed(deps: Deps) {
  const property = await createProperty(deps, seedManager, {
    name: 'Riverbend Lofts',
    address: '100 Example Street, Columbus, OH 43215',
    state: 'OH',
    timeZone: 'America/New_York',
    applicationFeeCents: 4_000,
    minCreditScore: 650,
    minIncomeMultiple: 3,
    // Placeholder. Check the law where each property is before you enter this for real.
    depositReturnDays: 30,
    noticeDays: 30,
  });
  const base = { propertyId: property.id };
  return [
    await createUnit(deps, seedManager, {
      ...base,
      label: 'Unit 101',
      bedrooms: 1,
      bathrooms: 1,
      rentCents: 120_000,
      depositCents: 120_000,
    }),
    await createUnit(deps, seedManager, {
      ...base,
      label: 'Unit 204',
      bedrooms: 2,
      bathrooms: 1.5,
      rentCents: 165_000,
      depositCents: 165_000,
    }),
    await createUnit(deps, seedManager, {
      ...base,
      label: 'Studio 3',
      bedrooms: 0,
      bathrooms: 1,
      rentCents: 95_000,
      depositCents: 95_000,
    }),
  ];
}
