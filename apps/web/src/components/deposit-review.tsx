import { useState } from 'react';
import { ErrorNote, Field, Section } from '@/components/common';
import { PhotoRow, type InspectionPhoto } from '@/components/inspection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { graphql } from '@/gql';
import type { Condition, DeductionInput } from '@/gql/graphql';
import { day, toCents, usd } from '@/lib/format';
import { condition } from '@/lib/labels';
import { useAction } from '@/lib/use-action';

const Finalize = graphql(`
  mutation Finalize($leaseId: ID!, $deductions: [DeductionInput!]!) {
    finalizeDeposit(leaseId: $leaseId, deductions: $deductions) {
      id
      status
    }
  }
`);

interface Props {
  lease: {
    id: string;
    deposit: number;
    refundDeadline?: string | null;
    comparison: {
      room: string;
      item: string;
      before?: Condition | null;
      after?: Condition | null;
      worsened: boolean;
    }[];
    photos: InspectionPhoto[];
  };
}

/** Items that got worse open with their before and after photos. The manager decides what, if anything, to deduct. */
export function DepositReview({ lease }: Props) {
  const { run, busy, error, setError } = useAction(Finalize);
  const [drafts, setDrafts] = useState<Record<string, { amount: string; description: string }>>({});
  const [showAll, setShowAll] = useState(false);
  const rows = lease.comparison.filter((c) => showAll || c.worsened);
  const total = Object.values(drafts).reduce((sum, d) => sum + (toCents(d.amount) ?? 0), 0);

  function finish() {
    const deductions: DeductionInput[] = [];
    for (const { room, item } of lease.comparison) {
      const draft = drafts[`${room}/${item}`];
      if (!draft || (!draft.amount.trim() && !draft.description.trim())) continue;
      const amount = toCents(draft.amount);
      if (!amount) return setError(`Enter an amount for ${room}, ${item}, such as 150.00.`);
      deductions.push({ room, item, amount, description: draft.description });
    }
    void run({ leaseId: lease.id, deductions });
  }

  return (
    <Section title="Compare and settle the deposit">
      <p>
        The itemized statement and refund are due by{' '}
        <strong>{lease.refundDeadline && day(lease.refundDeadline)}</strong>. Don't charge for normal wear.
      </p>
      {rows.length === 0 && <p>Nothing got worse since move-in.</p>}
      <ul className="grid gap-6">
        {rows.map((c) => {
          const k = `${c.room}/${c.item}`;
          const draft = drafts[k] ?? { amount: '', description: '' };
          const photos = lease.photos.filter((p) => p.room === c.room && p.item === c.item);
          return (
            <li key={k} className="grid gap-3 border-t pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <h3>
                  {c.room}, {c.item}
                </h3>
                <span>
                  Before: {c.before ? condition[c.before] : 'none'}. After: {c.after ? condition[c.after] : 'none'}.
                </span>
                {c.worsened && <Badge tone="bad">Worse</Badge>}
              </div>
              {photos.length > 0 && <PhotoRow photos={photos} />}
              <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
                <Field
                  label="Deduct ($)"
                  aria-label={`Deduct for ${c.room}, ${c.item}`}
                  inputMode="decimal"
                  value={draft.amount}
                  onChange={(e) => setDrafts({ ...drafts, [k]: { ...draft, amount: e.target.value } })}
                />
                <Field
                  label="What was damaged"
                  aria-label={`Damage to ${c.room}, ${c.item}`}
                  maxLength={300}
                  value={draft.description}
                  onChange={(e) => setDrafts({ ...drafts, [k]: { ...draft, description: e.target.value } })}
                />
              </div>
            </li>
          );
        })}
      </ul>
      {!showAll && (
        <Button variant="outline" className="justify-self-start" onClick={() => setShowAll(true)}>
          Show every item
        </Button>
      )}
      <p className="text-lg">
        Deductions: <strong>{usd(total)}</strong>
      </p>
      <ErrorNote error={error} />
      <Button className="justify-self-start" disabled={busy} onClick={finish}>
        Post deductions and send refund
      </Button>
    </Section>
  );
}
