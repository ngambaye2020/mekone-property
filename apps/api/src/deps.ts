import type { IncomeProvider, LockProvider, PaymentProvider, ScreeningProvider } from '@mekone/integrations';
import type { Store } from './data/store.ts';
import type { FileStore } from './files.ts';

export interface Actor {
  email: string;
  name: string;
  isManager: boolean;
}

/** Everything the services need from outside. Tests and the local server pass their own versions. */
export interface Deps {
  store: Store;
  files: FileStore;
  payments: PaymentProvider;
  screening: ScreeningProvider;
  income: IncomeProvider;
  locks: LockProvider;
  /** Starts screening in the background. Starting the same application twice must be harmless. */
  startScreening(applicationId: string): Promise<void>;
  now(): Date;
  siteUrl: string;
}
