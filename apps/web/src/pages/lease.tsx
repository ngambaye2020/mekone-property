import { useQuery } from '@apollo/client/react';
import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { ErrorNote, Facts, Field, Loading, Page, Section, Status } from '@/components/common';
import { DepositReview } from '@/components/deposit-review';
import { Doors } from '@/components/doors';
import { InspectionForm, PhotoRow } from '@/components/inspection';
import { PaymentList } from '@/components/payments';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Table, Td, Th } from '@/components/ui/table';
import { graphql } from '@/gql';
import type { LeaseQuery as LeaseData } from '@/gql/graphql';
import { useAuth } from '@/lib/auth';
import { day, moment, today, usd } from '@/lib/format';
import { leaseStatus, stageOf } from '@/lib/labels';
import { goToCheckout, useAction } from '@/lib/use-action';

const LeaseQuery = graphql(`
  query Lease($id: ID!) {
    lease(id: $id) {
      id
      unitLabel
      status
      rent
      deposit
      firstRent
      startDate
      endDate
      holdExpiresAt
      documentUrl
      documentHash
      signedDocumentUrl
      nextRentDate
      hasInspectionPin
      moveOutDate
      vacatedOn
      refundDeadline
      refundRef
      receiptUrl
      alert
      rentDue
      depositDue
      signers {
        name
        email
        signedAt
      }
      settlement {
        deposit
        totalDeductions
        withheld
        refund
        excess
      }
      deductions {
        room
        item
        description
        amount
      }
      checklist {
        room
        items
      }
      comparison {
        room
        item
        before
        after
        worsened
      }
      photos {
        id
        phase
        room
        item
        url
      }
      payments {
        id
        purpose
        total
        status
        createdAt
        note
      }
      ledger {
        id
        date
        memo
        lines {
          account
          amount
        }
      }
      balances {
        account
        amount
      }
    }
  }
`);
const Sign = graphql(`
  mutation Sign($input: SignInput!) {
    signLease(input: $input) {
      id
      status
    }
  }
`);
const PayMoveIn = graphql(`
  mutation PayMoveIn($leaseId: ID!) {
    payMoveInCosts(leaseId: $leaseId) {
      id
      checkoutUrl
    }
  }
`);
const PayBalance = graphql(`
  mutation PayBalance($leaseId: ID!) {
    payBalance(leaseId: $leaseId) {
      id
      checkoutUrl
    }
  }
`);
const InspectionPin = graphql(`
  mutation InspectionPin($leaseId: ID!) {
    issueInspectionPin(leaseId: $leaseId) {
      pin
      expiresAt
    }
  }
`);
const NewPin = graphql(`
  mutation NewPin($leaseId: ID!) {
    newDoorPin(leaseId: $leaseId) {
      pin
    }
  }
`);
const MoveIn = graphql(`
  mutation MoveIn($leaseId: ID!, $items: [InspectionItemInput!]!) {
    submitMoveInInspection(leaseId: $leaseId, items: $items) {
      pin
      lease {
        id
        status
      }
    }
  }
`);
const Notice = graphql(`
  mutation Notice($leaseId: ID!, $moveOutDate: String!) {
    giveNotice(leaseId: $leaseId, moveOutDate: $moveOutDate) {
      id
      status
    }
  }
`);
const MoveOut = graphql(`
  mutation MoveOut($leaseId: ID!, $vacatedOn: String!, $items: [InspectionItemInput!]!) {
    submitMoveOutInspection(leaseId: $leaseId, vacatedOn: $vacatedOn, items: $items) {
      id
      status
    }
  }
`);

type Lease = LeaseData['lease'];
type ShownPin = { pin: string; note: string };

export function LeasePage() {
  const { id = '' } = useParams();
  const { account } = useAuth();
  const { data, error } = useQuery(LeaseQuery, { variables: { id }, pollInterval: 15_000 });
  const [pin, setPin] = useState<ShownPin | null>(null);
  if (!data) return error ? <ErrorNote error={error.message} /> : <Loading />;
  const { lease } = data;
  const isTenant = lease.signers.some((s) => s.email === account?.email);
  const isManager = account?.isManager ?? false;
  // The inspection and deposit forms already show the photos next to each item.
  const photosShownAbove =
    (lease.status === 'READY_FOR_MOVE_IN' && isTenant) ||
    (isManager && ['NOTICE_GIVEN', 'DEPOSIT_REVIEW'].includes(lease.status));

  return (
    <Page title={lease.unitLabel} intro={<Status of={leaseStatus[lease.status]} />}>
      <Doors current={stageOf(lease.status)} className="max-w-md" />
      {lease.alert && <Alert tone="bad">{lease.alert}</Alert>}

      <NextStep lease={lease} isTenant={isTenant} isManager={isManager} email={account?.email ?? ''} showPin={setPin} />

      {isManager && lease.status === 'DEPOSIT_REVIEW' && <DepositReview lease={lease} />}
      {lease.settlement && <DepositResult lease={lease} isManager={isManager} />}

      <Section title="Lease">
        <Facts
          rows={[
            ['Rent', `${usd(lease.rent)} a month`],
            ['Security deposit', usd(lease.deposit)],
            ['Term', `${day(lease.startDate)} to ${day(lease.endDate)}`],
            ...lease.signers.map((s): [string, ReactNode] => [
              s.name,
              s.signedAt ? `Signed ${moment(s.signedAt)}` : 'Not signed yet',
            ]),
          ]}
        />
        <a
          className="justify-self-start underline"
          href={lease.signedDocumentUrl ?? lease.documentUrl}
          target="_blank"
          rel="noreferrer"
        >
          {lease.signedDocumentUrl ? 'Open the signed lease (PDF)' : 'Open the lease (PDF)'}
        </a>
      </Section>

      <Section title="Payments">
        <PaymentList payments={lease.payments} />
      </Section>

      {lease.ledger.length > 0 && <Ledger lease={lease} />}

      {lease.photos.length > 0 && !photosShownAbove && (
        <Section title="Inspection photos">
          <PhotoRow photos={lease.photos} />
        </Section>
      )}

      <Dialog open={pin !== null} onOpenChange={(open) => !open && setPin(null)}>
        <DialogContent>
          <DialogTitle>Your door PIN</DialogTitle>
          <p className="font-display text-5xl font-semibold tracking-widest" data-testid="pin">
            {pin?.pin}
          </p>
          <DialogDescription>
            {pin?.note} Write it down now, because it isn't stored and can't be shown again.
          </DialogDescription>
          <DialogClose asChild>
            <Button>I saved my PIN</Button>
          </DialogClose>
        </DialogContent>
      </Dialog>
    </Page>
  );
}

interface StepProps {
  lease: Lease;
  isTenant: boolean;
  isManager: boolean;
  email: string;
  showPin(pin: ShownPin): void;
}

/** The one thing to do now, for this person at this stage. */
function NextStep(props: StepProps) {
  const { lease, isTenant, isManager, email } = props;
  switch (lease.status) {
    case 'PENDING_SIGNATURE': {
      const me = lease.signers.find((s) => s.email === email);
      if (me && !me.signedAt) return <SignForm lease={lease} name={me.name} />;
      return (
        <Alert>
          Waiting for:{' '}
          {lease.signers
            .filter((s) => !s.signedAt)
            .map((s) => s.name)
            .join(', ')}
          .
        </Alert>
      );
    }
    case 'PENDING_PAYMENT':
      return isTenant ? (
        <PayMoveInStep lease={lease} />
      ) : (
        <Alert>Waiting for the tenant to pay the deposit and first rent.</Alert>
      );
    case 'PAYMENT_PROCESSING':
      return (
        <Alert>The bank is moving the money. This usually takes a few business days, and the unit stays held.</Alert>
      );
    case 'READY_FOR_MOVE_IN':
      return isTenant ? (
        <MoveInStep {...props} />
      ) : (
        <Alert>Paid. The tenant can do the move-in inspection from {day(lease.startDate)}.</Alert>
      );
    case 'ACTIVE':
      return <ActiveStep {...props} />;
    case 'NOTICE_GIVEN':
      return (
        <>
          <Alert>Move-out date: {lease.moveOutDate && day(lease.moveOutDate)}.</Alert>
          {isTenant && <BalanceDue lease={lease} />}
          {isManager && <MoveOutStep lease={lease} />}
        </>
      );
    case 'DEPOSIT_REVIEW':
      return isManager ? null : (
        <Alert>
          The final inspection is done. Your itemized deposit statement is due by{' '}
          {lease.refundDeadline && day(lease.refundDeadline)}.
        </Alert>
      );
    case 'EXPIRED':
      return (
        <Alert tone="bad">
          The hold ended before the lease was signed and paid. You can reserve again from your application.
        </Alert>
      );
    default:
      return null;
  }
}

function SignForm({ lease, name }: { lease: Lease; name: string }) {
  const { run, busy, error } = useAction(Sign);
  const [typed, setTyped] = useState('');
  const [agree, setAgree] = useState(false);
  return (
    <Section title="Read and sign the lease">
      <p>The unit is held for you until {moment(lease.holdExpiresAt)}.</p>
      <Button asChild variant="outline" className="justify-self-start">
        <a href={lease.documentUrl} target="_blank" rel="noreferrer">
          Read the lease (PDF)
        </a>
      </Button>
      <form
        className="grid max-w-xl gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run({ input: { leaseId: lease.id, typedName: typed, documentHash: lease.documentHash, agree } });
        }}
      >
        <Field
          label={`Type your full name: ${name}`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          required
        />
        <label className="flex gap-3">
          <input
            type="checkbox"
            required
            className="mt-1 size-5 shrink-0 accent-primary"
            checked={agree}
            onChange={(e) => setAgree(e.target.checked)}
          />
          <span>I have read the lease. I agree to its terms and to signing electronically.</span>
        </label>
        <ErrorNote error={error} />
        <Button type="submit" className="justify-self-start" disabled={busy}>
          Sign the lease
        </Button>
      </form>
    </Section>
  );
}

function PayMoveInStep({ lease }: { lease: Lease }) {
  const { run, busy, error } = useAction(PayMoveIn);
  return (
    <Section title="Pay to keep the unit">
      <Facts
        rows={[
          ['Security deposit', usd(lease.deposit)],
          [`Rent from ${day(lease.startDate)} to month end`, usd(lease.firstRent)],
          ['Total', usd(lease.deposit + lease.firstRent)],
        ]}
      />
      <p>
        Pay from your bank account by {moment(lease.holdExpiresAt)}. The same account pays the rent on the 1st of each
        month.
      </p>
      <ErrorNote error={error} />
      <Button
        className="justify-self-start"
        disabled={busy}
        onClick={async () => goToCheckout((await run({ leaseId: lease.id }))?.payMoveInCosts)}
      >
        Pay {usd(lease.deposit + lease.firstRent)} from my bank
      </Button>
    </Section>
  );
}

function MoveInStep({ lease, showPin }: StepProps) {
  const pin = useAction(InspectionPin);
  const submit = useAction(MoveIn);
  const getPin = async () => {
    const got = (await pin.run({ leaseId: lease.id }))?.issueInspectionPin;
    if (got) showPin({ pin: got.pin, note: `It works until ${got.expiresAt ? moment(got.expiresAt) : 'tomorrow'}.` });
  };
  return (
    <Section title="Move-in inspection">
      <p className="max-w-[65ch]">
        Get a temporary PIN, go inside, and record the condition of each item with photos. These photos are what the
        unit is compared with when you move out. When you finish, you get your permanent PIN.
      </p>
      <ErrorNote error={pin.error} />
      <Button
        variant={lease.hasInspectionPin ? 'outline' : 'default'}
        className="justify-self-start"
        disabled={pin.busy}
        onClick={getPin}
      >
        {lease.hasInspectionPin ? 'Replace my temporary PIN' : 'Get my temporary PIN'}
      </Button>
      {lease.hasInspectionPin && (
        <>
          <InspectionForm
            leaseId={lease.id}
            phase="MOVE_IN"
            checklist={lease.checklist}
            photos={lease.photos}
            busy={submit.busy}
            submitLabel="Finish and get my PIN"
            onSubmit={async (items) => {
              const done = await submit.run({ leaseId: lease.id, items });
              if (done) showPin({ pin: done.submitMoveInInspection.pin, note: 'This is your permanent PIN.' });
            }}
          />
          <ErrorNote error={submit.error} />
        </>
      )}
    </Section>
  );
}

function BalanceDue({ lease }: { lease: Lease }) {
  const pay = useAction(PayBalance);
  const due = lease.rentDue + lease.depositDue;
  if (due === 0) return null;
  return (
    <Section title={`${usd(due)} is due`}>
      <ErrorNote error={pay.error} />
      <Button
        className="justify-self-start"
        disabled={pay.busy}
        onClick={async () => goToCheckout((await pay.run({ leaseId: lease.id }))?.payBalance)}
      >
        Pay {usd(due)} from my bank
      </Button>
    </Section>
  );
}

function ActiveStep({ lease, isTenant, showPin }: StepProps) {
  const pin = useAction(NewPin);
  const notice = useAction(Notice);
  const [date, setDate] = useState('');
  return (
    <>
      {isTenant && <BalanceDue lease={lease} />}
      <Section title="Living here">
        <p>
          Next rent: {usd(lease.rent)} on {day(lease.nextRentDate)}.
        </p>
        {isTenant && (
          <>
            <Button
              variant="outline"
              className="justify-self-start"
              disabled={pin.busy}
              onClick={async () => {
                const got = (await pin.run({ leaseId: lease.id }))?.newDoorPin;
                if (got) showPin({ pin: got.pin, note: 'Your old PIN no longer works.' });
              }}
            >
              Get a new door PIN
            </Button>
            <ErrorNote error={pin.error} />
          </>
        )}
      </Section>
      <Section title="Moving out?">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void notice.run({ leaseId: lease.id, moveOutDate: date });
          }}
        >
          <Field
            label="Move-out date"
            type="date"
            min={today()}
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <Button type="submit" variant="outline" disabled={notice.busy}>
            Give notice
          </Button>
        </form>
        <ErrorNote error={notice.error} />
      </Section>
    </>
  );
}

function MoveOutStep({ lease }: { lease: Lease }) {
  const submit = useAction(MoveOut);
  const [vacatedOn, setVacatedOn] = useState(today());
  return (
    <Section title="Final inspection">
      <p>
        Do this once the tenant has left. The deposit deadline counts from the date below, and the tenant's PIN stops
        working.
      </p>
      <div className="max-w-60">
        <Field
          label="Vacated on"
          type="date"
          max={today()}
          required
          value={vacatedOn}
          onChange={(e) => setVacatedOn(e.target.value)}
        />
      </div>
      <InspectionForm
        leaseId={lease.id}
        phase="MOVE_OUT"
        checklist={lease.checklist}
        photos={lease.photos}
        busy={submit.busy}
        submitLabel="Finish final inspection"
        onSubmit={(items) => void submit.run({ leaseId: lease.id, vacatedOn, items })}
      />
      <ErrorNote error={submit.error} />
    </Section>
  );
}

const RecordRefund = graphql(`
  mutation RecordRefund($leaseId: ID!, $reference: String!) {
    recordRefund(leaseId: $leaseId, reference: $reference) {
      id
      status
    }
  }
`);

function DepositResult({ lease, isManager }: { lease: Lease; isManager: boolean }) {
  const record = useAction(RecordRefund);
  const [reference, setReference] = useState('');
  const s = lease.settlement;
  if (!s) return null;
  return (
    <Section title="Deposit statement">
      <Facts
        rows={[
          ['Deposit held', usd(s.deposit)],
          ...lease.deductions.map((x): [string, ReactNode] => [
            `${x.room}, ${x.item}: ${x.description}`,
            `-${usd(x.amount)}`,
          ]),
          ['Refund', usd(s.refund)],
          ...(s.excess > 0 ? [['Owed above the deposit', usd(s.excess)] as [string, ReactNode]] : []),
          ...(lease.refundRef ? [['Refund reference', lease.refundRef] as [string, ReactNode]] : []),
        ]}
      />
      {lease.receiptUrl && (
        <a className="justify-self-start underline" href={lease.receiptUrl} target="_blank" rel="noreferrer">
          Open the itemized statement (PDF)
        </a>
      )}
      {isManager && lease.status === 'REFUND_PENDING' && (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void record.run({ leaseId: lease.id, reference });
          }}
        >
          <Field
            label="Bank transfer reference"
            required
            minLength={3}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
          <Button type="submit" disabled={record.busy}>
            Record {usd(s.refund)} refund as sent
          </Button>
          <ErrorNote error={record.error} />
        </form>
      )}
    </Section>
  );
}

function Ledger({ lease }: { lease: Lease }) {
  return (
    <Section title="Ledger">
      <Table>
        <thead>
          <tr>
            <Th>Date</Th>
            <Th>Entry</Th>
            <Th>Account</Th>
            <Th className="text-right">Debit</Th>
            <Th className="text-right">Credit</Th>
          </tr>
        </thead>
        <tbody>
          {lease.ledger.flatMap((e) =>
            e.lines.map((l, i) => (
              <tr key={`${e.id}-${i}`}>
                <Td className="whitespace-nowrap">{i === 0 && day(e.date)}</Td>
                <Td>{i === 0 && e.memo}</Td>
                <Td>{l.account}</Td>
                <Td className="text-right tabular-nums">{l.amount > 0 && usd(l.amount)}</Td>
                <Td className="text-right tabular-nums">{l.amount < 0 && usd(-l.amount)}</Td>
              </tr>
            )),
          )}
        </tbody>
      </Table>
      <Facts
        rows={lease.balances
          .filter((b) => ['Security deposit cash', 'Operating cash', 'Rent receivable'].includes(b.account))
          .map((b): [string, ReactNode] => [b.account, usd(b.amount)])}
      />
    </Section>
  );
}
