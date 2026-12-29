/**
 * One small storage contract with two implementations: DynamoDB for AWS, memory for local work and unit tests.
 * Every record has a version. A write names the version it expects, so two people can't overwrite each other
 * and a repeated webhook or job can't post money twice.
 */
export interface Rec {
  pk: string;
  sk: string;
  gsi1pk?: string;
  gsi1sk?: string;
  v: number;
}

export type Write = { put: Rec; expect: 'new' | number };

export interface Store {
  get<T extends Rec>(pk: string, sk: string): Promise<T | null>;
  query<T extends Rec>(pk: string, skPrefix: string): Promise<T[]>;
  queryIndex<T extends Rec>(gsi1pk: string): Promise<T[]>;
  /** All writes succeed, or none do and WriteConflict is thrown. */
  write(writes: Write[]): Promise<void>;
}

export class WriteConflict extends Error {
  constructor() {
    super('A record changed while it was being saved');
    this.name = 'WriteConflict';
  }
}

export const create = <T extends Rec>(rec: Omit<T, 'v'>): Write => ({ put: { ...rec, v: 1 } as T, expect: 'new' });
export const update = <T extends Rec>(rec: T): Write => ({ put: { ...rec, v: rec.v + 1 }, expect: rec.v });

/** Runs a read-then-write again when someone else got there first. */
export async function retrying<T>(work: () => Promise<T>, attempts = 5): Promise<T> {
  for (let n = 1; ; n++) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof WriteConflict) || n >= attempts) throw error;
      await new Promise((r) => setTimeout(r, n * 25 + Math.random() * 25));
    }
  }
}
