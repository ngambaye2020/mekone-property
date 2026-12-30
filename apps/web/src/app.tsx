import { useQuery } from '@apollo/client/react';
import { useEffect, type ReactNode } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { Loading, Page } from '@/components/common';
import { ConfigQuery } from '@/components/payments';
import { BottomNav, TopNav } from '@/components/site-nav';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { useVisitorCount } from '@/lib/use-visitor-count';
import { cn } from '@/lib/utils';
import { AccountPage } from '@/pages/account';
import { ApplicationPage } from '@/pages/application';
import { ApplyPage } from '@/pages/apply';
import { HomePage } from '@/pages/home';
import { LeasePage } from '@/pages/lease';
import { ManagePage } from '@/pages/manage';
import { SignInPage, SignedInPage } from '@/pages/sign-in';

function Menu() {
  const { account, signIn, signOut, isLocal } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const link = ({ isActive }: { isActive: boolean }) =>
    cn('inline-flex min-h-11 items-center border-b-3 border-transparent font-semibold', isActive && 'border-primary');
  return (
    <div className="border-b">
      <nav aria-label="Main" className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 px-4">
        <NavLink to="/" end className={link}>
          Rentals
        </NavLink>
        {account && (
          <NavLink to="/account" className={link}>
            My rentals
          </NavLink>
        )}
        {account?.isManager && (
          <NavLink to="/manage" className={link}>
            Manage
          </NavLink>
        )}
        <span className="ml-auto flex min-h-11 items-center gap-4">
          {account ? (
            <>
              <span className="hidden text-muted-foreground sm:inline">{account.name}</span>
              <Button variant="link" onClick={() => void signOut().then(() => isLocal && navigate('/'))}>
                Sign out
              </Button>
            </>
          ) : (
            <Button
              variant="link"
              onClick={() => (isLocal ? navigate('/sign-in', { state: pathname }) : void signIn(pathname))}
            >
              Sign in
            </Button>
          )}
        </span>
      </nav>
    </div>
  );
}

function DemoBanner() {
  const { data } = useQuery(ConfigQuery);
  if (!data?.config.demoPayments) return null;
  return (
    <p className="bg-lamp px-4 py-1.5 text-center text-sm font-semibold">
      Demo mode: no real money, screening reports or door locks.
    </p>
  );
}

function Private({ children, manager = false }: { children: ReactNode; manager?: boolean }) {
  const { account, isLocal, signIn } = useAuth();
  const { pathname } = useLocation();
  const redirect = !account && !isLocal;
  useEffect(() => {
    if (redirect) void signIn(pathname);
  }, [redirect, signIn, pathname]);
  if (redirect) return <Loading />;
  if (!account) return <Navigate to="/sign-in" state={pathname} replace />;
  if (manager && !account.isManager)
    return (
      <Page title="Managers only">
        <p>Your account isn't in the managers group. Ask an administrator to add you, then sign in again.</p>
      </Page>
    );
  return children;
}

export function App() {
  const visitors = useVisitorCount();
  return (
    <div className="flex min-h-dvh flex-col">
      <TopNav />
      <DemoBanner />
      <Menu />
      <main className="mx-auto w-full max-w-6xl px-4 py-10">
        <Routes>
          <Route index element={<HomePage />} />
          <Route path="sign-in" element={<SignInPage />} />
          <Route path="signed-in" element={<SignedInPage />} />
          <Route path="apply/:unitId" element={<Private children={<ApplyPage />} />} />
          <Route path="applications/:id" element={<Private children={<ApplicationPage />} />} />
          <Route path="leases/:id" element={<Private children={<LeasePage />} />} />
          <Route path="account" element={<Private children={<AccountPage />} />} />
          <Route path="manage" element={<Private manager children={<ManagePage />} />} />
          <Route
            path="*"
            element={
              <Page title="Page not found">
                <p>
                  Go back to the{' '}
                  <a className="underline" href="/">
                    list of rentals
                  </a>
                  .
                </p>
              </Page>
            }
          />
        </Routes>
      </main>
      <BottomNav visitors={visitors} />
    </div>
  );
}
