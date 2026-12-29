import { useQuery } from '@apollo/client/react';
import { useState, type FormEvent } from 'react';
import { ErrorNote, Field, Loading, Page, Section } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Table, Td, Th } from '@/components/ui/table';
import { graphql } from '@/gql';
import type { UnitStatus } from '@/gql/graphql';
import { day, toCents, usd } from '@/lib/format';
import { applicationStatus, leaseStatus, type Tone } from '@/lib/labels';
import { useAction } from '@/lib/use-action';
import { Row } from './account';

const Manage = graphql(`
  query Manage {
    applications(status: NEEDS_REVIEW) {
      id
      unitLabel
      status
      applicant {
        name
      }
    }
    deposits: leases(statuses: [DEPOSIT_REVIEW, REFUND_PENDING]) {
      id
      unitLabel
      status
      refundDeadline
    }
    current: leases(
      statuses: [PENDING_SIGNATURE, PENDING_PAYMENT, PAYMENT_PROCESSING, READY_FOR_MOVE_IN, ACTIVE, NOTICE_GIVEN]
    ) {
      id
      unitLabel
      status
      alert
      signers {
        name
      }
    }
    units {
      id
      label
      propertyName
      rent
      deposit
      status
    }
    properties {
      id
      name
      state
      depositReturnDays
    }
  }
`);
const AddProperty = graphql(`
  mutation AddProperty($input: PropertyInput!) {
    createProperty(input: $input) {
      id
    }
  }
`);
const AddUnit = graphql(`
  mutation AddUnit($input: UnitInput!) {
    createUnit(input: $input) {
      id
    }
  }
`);
const ListAgain = graphql(`
  mutation ListAgain($unitId: ID!) {
    listUnitAgain(unitId: $unitId) {
      id
      status
    }
  }
`);

const unitStatus: Record<UnitStatus, [string, Tone]> = {
  AVAILABLE: ['Available', 'good'],
  HELD: ['Held', 'active'],
  OCCUPIED: ['Occupied', 'neutral'],
  TURNOVER: ['Being turned over', 'active'],
};

export function ManagePage() {
  const { data, error } = useQuery(Manage, { pollInterval: 20_000 });
  const again = useAction(ListAgain);
  if (!data) return error ? <ErrorNote error={error.message} /> : <Loading />;
  const deposits = [...data.deposits].sort((a, b) => ((a.refundDeadline ?? '') < (b.refundDeadline ?? '') ? -1 : 1));
  return (
    <Page title="Manage">
      <Section title="Applications to review">
        {data.applications.length === 0 && <p>Nothing to review.</p>}
        <ul>
          {data.applications.map((a) => (
            <Row
              key={a.id}
              to={`/applications/${a.id}`}
              name={a.applicant.name}
              status={applicationStatus[a.status]}
              extra={a.unitLabel}
            />
          ))}
        </ul>
      </Section>
      <Section title="Deposits to return">
        {deposits.length === 0 && <p>No deposits are waiting.</p>}
        <ul>
          {deposits.map((l) => (
            <Row
              key={l.id}
              to={`/leases/${l.id}`}
              name={l.unitLabel}
              status={leaseStatus[l.status]}
              extra={l.refundDeadline ? `Due ${day(l.refundDeadline)}` : undefined}
            />
          ))}
        </ul>
      </Section>
      <Section title="Leases">
        {data.current.length === 0 && <p>No open leases.</p>}
        <ul>
          {data.current.map((l) => (
            <Row
              key={l.id}
              to={`/leases/${l.id}`}
              name={l.unitLabel}
              status={leaseStatus[l.status]}
              extra={l.alert ?? l.signers.map((s) => s.name).join(', ')}
            />
          ))}
        </ul>
      </Section>
      <Section title="Units">
        {data.units.length > 0 && (
          <Table>
            <thead>
              <tr>
                <Th>Unit</Th>
                <Th>Rent</Th>
                <Th>Deposit</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {data.units.map((u) => (
                <tr key={u.id}>
                  <Td>
                    {u.propertyName}, {u.label}
                  </Td>
                  <Td className="tabular-nums">{usd(u.rent)}</Td>
                  <Td className="tabular-nums">{usd(u.deposit)}</Td>
                  <Td>
                    <span className="flex flex-wrap items-center gap-3">
                      <Badge tone={unitStatus[u.status][1]}>{unitStatus[u.status][0]}</Badge>
                      {u.status === 'TURNOVER' && (
                        <Button variant="link" disabled={again.busy} onClick={() => again.run({ unitId: u.id })}>
                          List it again
                        </Button>
                      )}
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <ErrorNote error={again.error} />
        {data.properties.length > 0 ? (
          <UnitForm properties={data.properties} />
        ) : (
          <p>Add a property first, then its units.</p>
        )}
      </Section>
      <Section title="Add a property">
        <PropertyForm />
      </Section>
    </Page>
  );
}

const read = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const form = new FormData(e.currentTarget);
  return (name: string) => String(form.get(name) ?? '').trim();
};

function UnitForm({ properties }: { properties: { id: string; name: string }[] }) {
  const { run, busy, error, setError } = useAction(AddUnit);
  const [formKey, setFormKey] = useState(0);
  return (
    <form
      key={formKey}
      className="grid gap-4 bg-secondary p-5 sm:grid-cols-3"
      onSubmit={async (e) => {
        const get = read(e);
        const rentCents = toCents(get('rent'));
        const depositCents = toCents(get('deposit'));
        if (!rentCents || !depositCents) return setError('Enter rent and deposit as amounts, such as 1,250.');
        const input = {
          propertyId: get('property'),
          label: get('label'),
          bedrooms: Number(get('bedrooms')),
          bathrooms: Number(get('bathrooms')),
          rentCents,
          depositCents,
        };
        if (await run({ input })) setFormKey(formKey + 1);
      }}
    >
      <h3 className="sm:col-span-3">Add a unit</h3>
      <Field label="Property">
        {(id) => (
          <Select id={id} name="property" required>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Unit label" name="label" required maxLength={40} />
      <Field
        label="Bedrooms (0 for a studio)"
        name="bedrooms"
        type="number"
        min={0}
        max={10}
        defaultValue={1}
        required
      />
      <Field label="Bathrooms" name="bathrooms" type="number" min={1} max={10} step={0.5} defaultValue={1} required />
      <Field label="Rent per month ($)" name="rent" inputMode="decimal" required />
      <Field label="Deposit ($)" name="deposit" inputMode="decimal" required />
      <div className="grid justify-items-start gap-3 sm:col-span-3">
        <ErrorNote error={error} />
        <Button type="submit" disabled={busy}>
          Add unit
        </Button>
      </div>
    </form>
  );
}

function PropertyForm() {
  const { run, busy, error, setError } = useAction(AddProperty);
  const [formKey, setFormKey] = useState(0);
  return (
    <form
      key={formKey}
      className="grid gap-4 sm:grid-cols-3"
      onSubmit={async (e) => {
        const get = read(e);
        const fee = toCents(get('fee'));
        if (fee === null) return setError('Enter the application fee as an amount, such as 40.');
        const input = {
          name: get('name'),
          address: get('address'),
          state: get('state').toUpperCase(),
          timeZone: get('timeZone'),
          applicationFeeCents: fee,
          minCreditScore: Number(get('score')),
          minIncomeMultiple: Number(get('multiple')),
          depositReturnDays: Number(get('depositDays')),
          noticeDays: Number(get('noticeDays')),
        };
        if (await run({ input })) setFormKey(formKey + 1);
      }}
    >
      <Field label="Name" name="name" required maxLength={80} />
      <div className="sm:col-span-2">
        <Field label="Address" name="address" required />
      </div>
      <Field label="State" name="state" required pattern="[A-Za-z]{2}" maxLength={2} placeholder="OH" />
      <Field label="Time zone" name="timeZone" required defaultValue="America/New_York" />
      <Field label="Application fee ($)" name="fee" inputMode="decimal" required />
      <Field label="Minimum credit score" name="score" type="number" min={300} max={850} defaultValue={650} required />
      <Field
        label="Income, times the rent"
        name="multiple"
        type="number"
        min={1}
        max={5}
        step={0.1}
        defaultValue={3}
        required
      />
      <Field
        label="Notice period (days)"
        name="noticeDays"
        type="number"
        min={0}
        max={120}
        defaultValue={30}
        required
      />
      <Field
        label="Return deposit within (days)"
        name="depositDays"
        type="number"
        min={1}
        max={90}
        required
        hint="Set by state law, and sometimes by the city. Check it before you save."
      />
      <div className="grid justify-items-start gap-3 sm:col-span-3">
        <ErrorNote error={error} />
        <Button type="submit" disabled={busy}>
          Add property
        </Button>
      </div>
    </form>
  );
}
