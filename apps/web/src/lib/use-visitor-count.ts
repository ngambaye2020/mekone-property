import { useApolloClient } from '@apollo/client/react';
import { useEffect, useState } from 'react';
import { graphql } from '@/gql';

const CountVisit = graphql(`
  mutation CountVisit($visitorId: ID) {
    countVisit(visitorId: $visitorId)
  }
`);

const KEY = 'mekone.visitor-id';

/** A random id for this browser. Returns null when storage is blocked, so a reload isn't counted as a new visitor. */
function visitorId(): string | null {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return saved;
    localStorage.setItem(KEY, crypto.randomUUID());
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Asks once per page load. */
let asked: Promise<number | null> | undefined;

/** The number of unique visitors, or null until it is known. A failure only hides the number. */
export function useVisitorCount(): number | null {
  const client = useApolloClient();
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let current = true;
    asked ??= client.mutate({ mutation: CountVisit, variables: { visitorId: visitorId() } }).then(
      ({ data }) => data?.countVisit ?? null,
      () => null,
    );
    void asked.then((n) => current && setCount(n));
    return () => {
      current = false;
    };
  }, [client]);
  return count;
}
