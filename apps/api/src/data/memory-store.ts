import { WriteConflict, type Rec, type Store, type Write } from './store.ts';

export class MemoryStore implements Store {
  private readonly rows = new Map<string, Rec>();
  private readonly key = (pk: string, sk: string) => `${pk}\u0000${sk}`;

  async get<T extends Rec>(pk: string, sk: string): Promise<T | null> {
    const row = this.rows.get(this.key(pk, sk));
    return row ? (structuredClone(row) as T) : null;
  }
  async query<T extends Rec>(pk: string, skPrefix: string): Promise<T[]> {
    return this.sorted((r) => r.pk === pk && r.sk.startsWith(skPrefix), 'sk') as T[];
  }
  async queryIndex<T extends Rec>(gsi1pk: string): Promise<T[]> {
    return this.sorted((r) => r.gsi1pk === gsi1pk, 'gsi1sk') as T[];
  }
  async write(writes: Write[]): Promise<void> {
    for (const { put, expect } of writes) {
      const current = this.rows.get(this.key(put.pk, put.sk));
      if (expect === 'new' ? current : current?.v !== expect) throw new WriteConflict();
    }
    for (const { put } of writes) this.rows.set(this.key(put.pk, put.sk), structuredClone(put));
  }
  private sorted(match: (r: Rec) => boolean, by: 'sk' | 'gsi1sk'): Rec[] {
    return [...this.rows.values()]
      .filter(match)
      .sort((a, b) => ((a[by] ?? '') < (b[by] ?? '') ? -1 : 1))
      .map((r) => structuredClone(r));
  }
}
