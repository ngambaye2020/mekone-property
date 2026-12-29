import { useQuery } from '@apollo/client/react';
import { ErrorNote, Status } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Table, Td, Th } from '@/components/ui/table';
import { graphql } from '@/gql';
import type { BankOutcome, PaymentStatus } from '@/gql/graphql';
import { moment, usd } from '@/lib/format';
import { paymentPurpose, paymentStatus } from '@/lib/labels';
import { useAction } from '@/lib/use-action';

export const ConfigQuery = graphql(`
  query Config {
    config {
      demoPayments
    }
  }
`);

const Simulate = graphql(`
  mutation Simulate($paymentId: ID!, $outcome: BankOutcome!) {
    simulateBank(paymentId: $paymentId, outcome: $outcome) {
      id
      status
    }
  }
`);

interface Payment {
  id: string;
  purpose: string;
  total: number;
  status: PaymentStatus;
  createdAt: string;
  note?: string | null;
}

/** In demo mode, each row also has buttons that play the part of the bank. */
export function PaymentList({ payments }: { payments: Payment[] }) {
  const demo = useQuery(ConfigQuery).data?.config.demoPayments ?? false;
  const { run, busy, error } = useAction(Simulate);
  if (payments.length === 0) return <p className="text-muted-foreground">No payments yet.</p>;
  const button = (paymentId: string, outcome: BankOutcome, label: string) => (
    <Button variant="outline" disabled={busy} onClick={() => run({ paymentId, outcome })}>
      {label}
    </Button>
  );
  return (
    <div className="grid gap-3">
      <Table>
        <thead>
          <tr>
            <Th>Payment</Th>
            <Th>Started</Th>
            <Th>Amount</Th>
            <Th>Status</Th>
            {demo && <Th>Demo bank</Th>}
          </tr>
        </thead>
        <tbody>
          {payments.map((p) => (
            <tr key={p.id}>
              <Td>{paymentPurpose[p.purpose] ?? p.purpose}</Td>
              <Td>{moment(p.createdAt)}</Td>
              <Td className="tabular-nums">{usd(p.total)}</Td>
              <Td>
                <Status of={paymentStatus[p.status]} />
                {p.note && <span className="block text-sm">{p.note}</span>}
              </Td>
              {demo && (
                <Td>
                  <span className="flex flex-wrap gap-2">
                    {p.status === 'PROCESSING' && button(p.id, 'SETTLED', 'Clear payment')}
                    {p.status === 'PROCESSING' && button(p.id, 'FAILED', 'Decline')}
                    {p.status === 'SETTLED' && p.purpose !== 'FEE' && button(p.id, 'RETURNED', 'Return')}
                  </span>
                </Td>
              )}
            </tr>
          ))}
        </tbody>
      </Table>
      <ErrorNote error={error} />
    </div>
  );
}
