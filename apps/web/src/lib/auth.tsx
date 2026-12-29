import { UserManager, type User } from 'oidc-client-ts';
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';

export type AppConfig = { auth: 'local' } | { auth: 'cognito'; authority: string; clientId: string; domain: string };

export interface Account {
  email: string;
  name: string;
  isManager: boolean;
}

export interface Auth {
  account: Account | null;
  /** Local development has no password, so the sign-in page offers sample people. */
  isLocal: boolean;
  signIn(returnTo?: string, local?: Account): Promise<void>;
  signOut(): Promise<void>;
  finishSignIn(): Promise<string>;
  headers(): Promise<Record<string, string>>;
}

const LOCAL_KEY = 'mekone.local-user';

function localAuth(set: (a: Account | null) => void): Omit<Auth, 'account'> & { load(): Promise<Account | null> } {
  const read = (): Account | null => {
    const saved = sessionStorage.getItem(LOCAL_KEY);
    return saved ? (JSON.parse(saved) as Account) : null;
  };
  return {
    isLocal: true,
    load: async () => read(),
    signIn: async (_to, local) => {
      if (!local) return;
      sessionStorage.setItem(LOCAL_KEY, JSON.stringify(local));
      set(local);
    },
    signOut: async () => {
      sessionStorage.removeItem(LOCAL_KEY);
      set(null);
    },
    finishSignIn: async () => '/',
    headers: async (): Promise<Record<string, string>> => {
      const user = read();
      return user ? { 'x-dev-user': encodeURIComponent(JSON.stringify(user)) } : {};
    },
  };
}

function accountOf(user: User | null): Account | null {
  if (!user || user.expired) return null;
  const { email, name } = user.profile;
  const groups = user.profile['cognito:groups'];
  return {
    email: String(email).toLowerCase(),
    name: name ?? String(email),
    isManager: Array.isArray(groups) && groups.includes('managers'),
  };
}

function cognitoAuth(
  config: Extract<AppConfig, { auth: 'cognito' }>,
  set: (a: Account | null) => void,
): Omit<Auth, 'account'> & { load(): Promise<Account | null> } {
  const manager = new UserManager({
    authority: config.authority,
    client_id: config.clientId,
    redirect_uri: `${window.location.origin}/signed-in`,
    response_type: 'code',
    scope: 'openid email profile',
    automaticSilentRenew: true,
  });
  manager.events.addUserLoaded((u) => set(accountOf(u)));
  manager.events.addAccessTokenExpired(() => set(null));
  let finishing: Promise<string> | undefined;
  return {
    isLocal: false,
    load: async () => accountOf(await manager.getUser()),
    signIn: (returnTo = '/account') => manager.signinRedirect({ state: returnTo }),
    signOut: async () => {
      await manager.removeUser();
      const query = new URLSearchParams({ client_id: config.clientId, logout_uri: `${window.location.origin}/` });
      window.location.assign(`${config.domain}/logout?${query}`);
    },
    // The code works once, so repeated calls share one exchange.
    finishSignIn: () =>
      (finishing ??= manager.signinRedirectCallback().then((user) => {
        set(accountOf(user));
        const to = typeof user.state === 'string' ? user.state : '/account';
        return /^\/(?![/\\])/.test(to) ? to : '/account';
      })),
    headers: async (): Promise<Record<string, string>> => {
      const user = await manager.getUser();
      return user?.id_token && !user.expired ? { authorization: `Bearer ${user.id_token}` } : {};
    },
  };
}

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ config, children }: { config: AppConfig; children: (auth: Auth) => ReactNode }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [ready, setReady] = useState(false);
  const impl = useMemo(
    () => (config.auth === 'local' ? localAuth(setAccount) : cognitoAuth(config, setAccount)),
    [config],
  );
  useEffect(() => {
    void impl
      .load()
      .then(setAccount)
      .finally(() => setReady(true));
  }, [impl]);
  const auth = useMemo<Auth>(() => ({ ...impl, account }), [impl, account]);
  return ready ? <AuthContext value={auth}>{children(auth)}</AuthContext> : null;
}

export function useAuth(): Auth {
  const auth = use(AuthContext);
  if (!auth) throw new Error('useAuth needs AuthProvider');
  return auth;
}
