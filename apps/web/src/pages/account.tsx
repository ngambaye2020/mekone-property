import { useQuery } from '@apollo/client/react';
import { Link } from 'react-router';
import { ErrorNote, Loading, Page, Section, Status } from '@/components/common';
import { graphql } from '@/gql';
import { moment } from '@/lib/format';
import { applicationStatus, leaseStatus } from '@/lib/labels';

const Account = graphql(`
  query Account {
    myApplications {
      id
      unitLabel
      status
    }
    myLeases {
      id
      unitLabel
      status
    }
    notifications {
      id
      title
      body
      link
      createdAt
    }
  }
`);

export function AccountPage() {
  const { data, error } = useQuery(Account, { pollInterval: 20_000 });
  if (!data) return error ? <ErrorNote error={error.message} /> : <Loading />;
  const { myApplications, myLeases, notifications } = data;
  return (
    <Page title="My rentals">
      {myLeases.length > 0 && (
        <Section title="Leases">
          <ul>
            {myLeases.map((l) => (
              <Row key={l.id} to={`/leases/${l.id}`} name={l.unitLabel} status={leaseStatus[l.status]} />
            ))}
          </ul>
        </Section>
      )}
      <Section title="Applications">
        {myApplications.length === 0 && (
          <p>
            You haven't applied yet.{' '}
            <Link className="underline" to="/">
              See available rentals
            </Link>
          </p>
        )}
        <ul>
          {myApplications.map((a) => (
            <Row key={a.id} to={`/applications/${a.id}`} name={a.unitLabel} status={applicationStatus[a.status]} />
          ))}
        </ul>
      </Section>
      <Section title="Messages">
        {notifications.length === 0 && <p>No messages yet.</p>}
        <ul className="grid gap-4">
          {notifications.map((n) => (
            <li key={n.id}>
              <Link className="font-semibold underline" to={n.link}>
                {n.title}
              </Link>
              <p>{n.body}</p>
              <p className="text-sm text-muted-foreground">{moment(n.createdAt)}</p>
            </li>
          ))}
        </ul>
      </Section>
    </Page>
  );
}

export function Row({
  to,
  name,
  status,
  extra,
}: {
  to: string;
  name: string;
  status: Parameters<typeof Status>[0]['of'];
  extra?: string;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b py-3">
      <Link className="font-semibold underline" to={to}>
        {name}
      </Link>
      <Status of={status} />
      {extra && <span className="text-muted-foreground">{extra}</span>}
    </li>
  );
}
