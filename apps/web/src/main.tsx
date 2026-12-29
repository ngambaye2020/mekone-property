import '@fontsource/fahkwang/400.css';
import '@fontsource/fahkwang/500.css';
import '@fontsource/fahkwang/600.css';
import '@fontsource/sarabun/400.css';
import '@fontsource/sarabun/600.css';
import '@fontsource/sarabun/700.css';
import './index.css';
import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client';
import { SetContextLink } from '@apollo/client/link/context';
import { ApolloProvider } from '@apollo/client/react';
import { StrictMode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from '@/app';
import { AuthProvider, type AppConfig, type Auth } from '@/lib/auth';

function Data({ auth }: { auth: Auth }) {
  // A new client per person, so nobody sees the last person's cached data on a shared computer.
  const who = auth.account?.email ?? '';
  const { headers } = auth;
  const client = useMemo(() => {
    const withAuth = new SetContextLink(async (previous) => ({
      headers: { ...previous.headers, ...(await headers()) },
    }));
    return new ApolloClient({
      link: withAuth.concat(new HttpLink({ uri: '/graphql' })),
      cache: new InMemoryCache({ typePolicies: { ChecklistRoom: { keyFields: false } } }),
      defaultOptions: { watchQuery: { fetchPolicy: 'cache-and-network' } },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `who` is the reason to start over
  }, [who, headers]);
  return (
    <ApolloProvider client={client}>
      <App />
    </ApolloProvider>
  );
}

const root = createRoot(document.getElementById('root') as HTMLElement);
try {
  const response = await fetch('/config.json', { cache: 'no-store' });
  if (!response.ok) throw new Error(`config.json returned ${response.status}`);
  const config = (await response.json()) as AppConfig;
  root.render(
    <StrictMode>
      <BrowserRouter>
        <AuthProvider config={config}>{(auth) => <Data auth={auth} />}</AuthProvider>
      </BrowserRouter>
    </StrictMode>,
  );
} catch (error) {
  console.error(error);
  root.render(<p style={{ padding: 24 }}>The site could not load its settings. Reload the page to try again.</p>);
}
