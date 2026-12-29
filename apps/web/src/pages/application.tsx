import { useQuery } from '@apollo/client/react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ErrorNote, Facts, Field, Loading, Page, Section, Status } from '@/components/common';
import { Doors } from '@/components/doors';
import { PaymentList } from '@/components/payments';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { graphql } from '@/gql';
import { useAuth } from '@/lib/auth';
import { day, today, usd } from '@/lib/format';
import { applicationStatus } from '@/lib/labels';
import { goToCheckout, useAction } from '@/lib/use-action';
import { PayFee } from './apply';

const ApplicationQuery = graphql(`
  query Application($id: ID!) {
    application(id: $id) {
      id
      unitLabel
      status
      phone
      employer
      statedMonthlyIncome
      desiredMoveIn
      notice
      leaseId
      applicant {
        name
        email
      }
      roommates {
        name
        email
      }
      payments {
        id
        purpose
        total
        status
        createdAt
        note
      }
      review {
        creditScore
        evictionsLast7Years
        verifiedMonthlyIncome
        reasons
        decidedBy
      }
    }
  }
`);
const Decide = graphql(`
  mutation Decide($id: ID!, $approve: Boolean!, $reason: String!) {
    decideApplication(id: $id, approve: $approve, reason: $reason) {
      id
      status
    }
  }
`);
const Withdraw = graphql(`
  mutation Withdraw($id: ID!) {
    withdrawApplication(id: $id) {
      id
      status
    }
  }
`);
const CreateLease = graphql(`
  mutation CreateLease($applicationId: ID!, $startDate: String!) {
    createLease(applicationId: $applicationId, startDate: $startDate) {
      id
    }
  }
`);

export function ApplicationPage() {
  const { id = '' } = useParams();
  const { account } = useAuth();
  const navigate = useNavigate();
  const { data, error } = useQuery(ApplicationQuery, { variables: { id }, pollInterval: 5000 });
  const pay = useAction(PayFee);
  const decide = useAction(Decide);
  const withdraw = useAction(Withdraw);
  const reserve = useAction(CreateLease);
  const [reason, setReason] = useState('');
  const [start, setStart] = useState<string | null>(null);
  if (!data) return error ? <ErrorNote error={error.message} /> : <Loading />;
  const app = data.application;
  const isApplicant = app.applicant.email === account?.email;
  const startDate = start ?? (app.desiredMoveIn > today() ? app.desiredMoveIn : today());

  return (
    <Page
      title={app.unitLabel}
      intro={
        <span className="flex flex-wrap items-center gap-3">
          Application from {app.applicant.name} <Status of={applicationStatus[app.status]} />
        </span>
      }
    >
      <Doors current={app.status === 'LEASED' ? 1 : 0} className="max-w-sm" />

      {isApplicant && app.status === 'AWAITING_FEE' && (
        <Section title="Pay the application fee">
          <p>Screening starts as soon as the fee is paid.</p>
          <ErrorNote error={pay.error} />
          <Button
            className="justify-self-start"
            disabled={pay.busy}
            onClick={async () => goToCheckout((await pay.run({ applicationId: id }))?.payApplicationFee)}
          >
            Pay the fee
          </Button>
        </Section>
      )}
      {app.status === 'SCREENING' && <Alert>We're checking your report and income. This page updates by itself.</Alert>}
      {isApplicant && app.status === 'NEEDS_REVIEW' && (
        <Alert>A property manager is reading your application. You'll see the decision here.</Alert>
      )}
      {app.notice && (
        <Section title="Decision notice">
          <div className="grid max-w-[70ch] gap-3">
            {app.notice.split('\n\n').map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        </Section>
      )}
      {app.status === 'APPROVED' && (
        <Section title="Reserve the unit">
          <p>
            This holds the unit for 72 hours and creates the lease. Everyone signs, then the deposit and first rent are
            due.
          </p>
          <div className="max-w-60">
            <Field
              label="Move-in date"
              type="date"
              min={today()}
              value={startDate}
              onChange={(e) => setStart(e.target.value)}
            />
          </div>
          <ErrorNote error={reserve.error} />
          <Button
            className="justify-self-start"
            disabled={reserve.busy}
            onClick={async () => {
              const made = await reserve.run({ applicationId: id, startDate });
              if (made) await navigate(`/leases/${made.createLease.id}`);
            }}
          >
            Reserve and create lease
          </Button>
        </Section>
      )}
      {app.leaseId && (
        <Button asChild className="justify-self-start">
          <Link to={`/leases/${app.leaseId}`}>Open the lease</Link>
        </Button>
      )}

      {app.review && (
        <Section title="Screening">
          <Facts
            rows={[
              ['Credit score', app.review.creditScore ?? 'Not available'],
              ['Evictions in 7 years', app.review.evictionsLast7Years ?? 'Not available'],
              [
                'Verified income',
                app.review.verifiedMonthlyIncome != null ? usd(app.review.verifiedMonthlyIncome) : 'Not available',
              ],
              ['Decided by', app.review.decidedBy ?? 'No decision yet'],
            ]}
          />
          {app.review.reasons.length > 0 && (
            <div>
              <h3>Why it was flagged</h3>
              <ul className="list-disc pl-5">
                {app.review.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}
          {app.status === 'NEEDS_REVIEW' && (
            <div className="grid max-w-xl gap-3">
              <Field label="Reason (sent to the applicant if you decline)">
                {(fieldId) => (
                  <Textarea id={fieldId} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
                )}
              </Field>
              <ErrorNote error={decide.error} />
              <div className="flex gap-3">
                <Button disabled={decide.busy} onClick={() => decide.run({ id, approve: true, reason })}>
                  Approve
                </Button>
                <Button
                  variant="destructive"
                  disabled={decide.busy || reason.trim().length < 10}
                  onClick={() => decide.run({ id, approve: false, reason })}
                >
                  Decline
                </Button>
              </div>
            </div>
          )}
        </Section>
      )}

      <Section title="Details">
        <Facts
          rows={[
            ['Email', app.applicant.email],
            ['Phone', app.phone],
            ['Employer', app.employer],
            ['Stated income', `${usd(app.statedMonthlyIncome)} a month`],
            ['Move-in date', day(app.desiredMoveIn)],
            ['Roommates', app.roommates.map((r) => r.name).join(', ') || 'None'],
          ]}
        />
        <PaymentList payments={app.payments} />
        <ErrorNote error={withdraw.error} />
        {isApplicant && ['AWAITING_FEE', 'SCREENING', 'NEEDS_REVIEW', 'APPROVED'].includes(app.status) && (
          <Button
            variant="outline"
            className="justify-self-start"
            disabled={withdraw.busy}
            onClick={() => withdraw.run({ id })}
          >
            Withdraw application
          </Button>
        )}
      </Section>
    </Page>
  );
}
