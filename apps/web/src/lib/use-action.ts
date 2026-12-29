import type { TypedDocumentNode } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import type { OperationVariables } from '@apollo/client';
import { useState } from 'react';

/** Runs a mutation, reloads what is on screen, and keeps the error message next to the button that caused it. */
export function useAction<Data, Vars extends OperationVariables>(document: TypedDocumentNode<Data, Vars>) {
  const client = useApolloClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(variables: Vars): Promise<Data | null> {
    setBusy(true);
    setError(null);
    try {
      const { data } = await client.mutate<Data, Vars>({ mutation: document, variables } as Parameters<
        typeof client.mutate<Data, Vars>
      >[0]);
      await client.refetchQueries({ include: 'active' });
      return data ?? null;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { run, busy, error, setError };
}

/** Stripe opens its own checkout page. Demo payments stay here. */
export function goToCheckout(payment: { checkoutUrl?: string | null } | null | undefined) {
  if (payment?.checkoutUrl) window.location.assign(payment.checkoutUrl);
}
