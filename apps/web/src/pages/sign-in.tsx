import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ErrorNote, Field, Loading, Page } from '@/components/common';
import { Button } from '@/components/ui/button';
import { useAuth, type Account } from '@/lib/auth';

const people: Account[] = [
  { name: 'Ana Tenant', email: 'ana@example.com', isManager: false },
  { name: 'Ben Roommate', email: 'ben@example.com', isManager: false },
  { name: 'Morgan Manager', email: 'manager@example.com', isManager: true },
];

/** Local development only. In AWS, people sign in on the Cognito page. */
export function SignInPage() {
  const { isLocal, signIn } = useAuth();
  const navigate = useNavigate();
  const from = useLocation().state as string | null;
  const [email, setEmail] = useState('');
  if (!isLocal) return <Navigate to="/" replace />;
  const enter = (who: Account) =>
    void signIn(undefined, who).then(() => navigate(from ?? '/account', { replace: true }));
  return (
    <Page title="Choose a test person" intro="This page only exists on your computer. There is no password.">
      <div className="flex flex-wrap gap-3">
        {people.map((p) => (
          <Button key={p.email} variant="outline" onClick={() => enter(p)}>
            {p.name}
          </Button>
        ))}
      </div>
      <form
        className="grid max-w-md gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          enter({ email, name: 'Test Applicant', isManager: false });
        }}
      >
        <Field
          label="Or use another email"
          hint="Add +lowcredit, +nocredit, +eviction, +lowincome or +vendorfail before the @ to test manager review."
          type="email"
          required
          placeholder="sam+lowcredit@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Button type="submit" className="justify-self-start">
          Continue
        </Button>
      </form>
    </Page>
  );
}

export function SignedInPage() {
  const { finishSignIn } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    finishSignIn().then(
      (to) => navigate(to, { replace: true }),
      () => setError('Sign-in did not finish. Choose Sign in to try again.'),
    );
  }, [finishSignIn, navigate]);
  return error ? <ErrorNote error={error} /> : <Loading />;
}
