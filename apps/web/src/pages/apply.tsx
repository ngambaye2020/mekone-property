import { useQuery } from '@apollo/client/react';
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ErrorNote, Field, Loading, Page } from '@/components/common';
import { Doors } from '@/components/doors';
import { goToCheckout, useAction } from '@/lib/use-action';
import { Button } from '@/components/ui/button';
import { graphql } from '@/gql';
import { useAuth } from '@/lib/auth';
import { toCents, today, usd } from '@/lib/format';

const UnitToApply = graphql(`
  query UnitToApply($id: ID!) {
    unit(id: $id) {
      id
      label
      propertyName
      rent
      status
      property {
        id
        applicationFee
        minCreditScore
        minIncomeMultiple
      }
    }
  }
`);

const Submit = graphql(`
  mutation SubmitApplication($input: ApplicationInput!) {
    submitApplication(input: $input) {
      id
      status
    }
  }
`);

export const PayFee = graphql(`
  mutation PayFee($applicationId: ID!) {
    payApplicationFee(applicationId: $applicationId) {
      id
      status
      checkoutUrl
    }
  }
`);

export function ApplyPage() {
  const { unitId = '' } = useParams();
  const { account } = useAuth();
  const navigate = useNavigate();
  const { data, error } = useQuery(UnitToApply, { variables: { id: unitId } });
  const submit = useAction(Submit);
  const pay = useAction(PayFee);
  const [roommates, setRoommates] = useState<{ id: number; name: string; email: string }[]>([]);
  const [nextId, setNextId] = useState(1);
  if (error) return <ErrorNote error={error.message} />;
  if (!data) return <Loading />;
  const { unit } = data;
  const { property } = unit;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '');
    const income = toCents(text('income'));
    if (income === null) return submit.setError('Enter your monthly income as an amount, such as 4,500.');
    const sent = await submit.run({
      input: {
        unitId,
        fullName: text('fullName'),
        phone: text('phone'),
        employer: text('employer'),
        statedMonthlyIncomeCents: income,
        desiredMoveIn: text('moveIn'),
        roommates: roommates.map(({ name, email }) => ({ name, email })),
        consentToScreening: form.get('consent') === 'on',
      },
    });
    const app = sent?.submitApplication;
    if (!app) return;
    if (app.status === 'AWAITING_FEE') {
      const paid = await pay.run({ applicationId: app.id });
      if (paid?.payApplicationFee.checkoutUrl) return goToCheckout(paid.payApplicationFee);
    }
    await navigate(`/applications/${app.id}`);
  }

  const change = (id: number, patch: { name?: string; email?: string }) =>
    setRoommates(roommates.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <Page title={`Apply for ${unit.label}`} intro={`${unit.propertyName}, ${usd(unit.rent)} a month`}>
      <Doors current={0} className="max-w-sm" />
      <div className="grid gap-10 md:grid-cols-[1.6fr_1fr]">
        <form className="grid gap-5" onSubmit={onSubmit}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Full legal name" name="fullName" autoComplete="name" defaultValue={account?.name} required />
            <Field label="Phone" name="phone" type="tel" autoComplete="tel" required minLength={7} />
            <Field label="Employer" name="employer" autoComplete="organization" required />
            <Field label="Monthly income before tax ($)" name="income" inputMode="decimal" required />
            <Field label="Move-in date" name="moveIn" type="date" min={today()} defaultValue={today()} required />
          </div>
          <fieldset className="grid gap-4">
            <legend className="font-display mb-1 text-lg font-semibold">Roommates</legend>
            <p className="text-muted-foreground">
              Each adult roommate signs the lease. They need to sign in with the email that you enter here.
            </p>
            {roommates.map((r, i) => (
              <div key={r.id} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <Field
                  label={`Roommate ${i + 1} name`}
                  value={r.name}
                  onChange={(e) => change(r.id, { name: e.target.value })}
                  required
                />
                <Field
                  label={`Roommate ${i + 1} email`}
                  type="email"
                  value={r.email}
                  onChange={(e) => change(r.id, { email: e.target.value })}
                  required
                />
                <Button variant="outline" onClick={() => setRoommates(roommates.filter((x) => x.id !== r.id))}>
                  Remove
                </Button>
              </div>
            ))}
            {roommates.length < 5 && (
              <Button
                variant="outline"
                className="justify-self-start"
                onClick={() => {
                  setRoommates([...roommates, { id: nextId, name: '', email: '' }]);
                  setNextId(nextId + 1);
                }}
              >
                Add a roommate
              </Button>
            )}
          </fieldset>
          <label className="flex gap-3">
            <input type="checkbox" name="consent" required className="mt-1 size-5 shrink-0 accent-primary" />
            <span>
              I authorize MEKONE to get a consumer report about me and to verify my income with my bank, to decide on
              this application.
            </span>
          </label>
          <ErrorNote error={submit.error ?? pay.error} />
          <Button type="submit" className="justify-self-start" disabled={submit.busy || pay.busy}>
            {property.applicationFee > 0 ? `Apply and pay ${usd(property.applicationFee)}` : 'Apply'}
          </Button>
        </form>
        <aside className="grid content-start gap-3 bg-secondary p-6">
          <h2>How we decide</h2>
          <p>You're approved right away when all of these are true:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Your credit score is {property.minCreditScore} or higher.</li>
            <li>Your verified income is at least {property.minIncomeMultiple} times the rent.</li>
            <li>You have no evictions in the last 7 years.</li>
            <li>You're applying without roommates.</li>
          </ul>
          <p>Otherwise a property manager reviews your application. A computer never turns you down.</p>
        </aside>
      </div>
    </Page>
  );
}
