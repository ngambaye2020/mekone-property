import { assertDomain } from '@mekone/domain';
import { keys, type CounterRec, type VisitorRec } from '../data/records.ts';
import { create, retrying, update } from '../data/store.ts';
import type { Deps } from '../deps.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Counts a browser the first time it is seen and returns the total. The visitor and the total are saved together,
 * so the same browser can't be counted twice. Without an id, it only returns the total.
 */
export async function countVisit(d: Deps, visitorId: string | null | undefined): Promise<number> {
  if (visitorId) assertDomain(UUID.test(visitorId), 'BAD_USER_INPUT', 'The visitor id is not valid.');
  return retrying(async () => {
    const total = await d.store.get<CounterRec>(keys.visitorCount.pk, keys.visitorCount.sk);
    const current = total?.count ?? 0;
    if (!visitorId) return current;
    const visitor = keys.visitor(visitorId);
    if (await d.store.get<VisitorRec>(visitor.pk, visitor.sk)) return current;
    await d.store.write([
      create<VisitorRec>({ ...visitor, firstSeenAt: d.now().toISOString() }),
      total
        ? update<CounterRec>({ ...total, count: current + 1 })
        : create<CounterRec>({ ...keys.visitorCount, count: 1 }),
    ]);
    return current + 1;
  }, 10);
}
