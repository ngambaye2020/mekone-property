import { ApolloServer, HeaderMap } from '@apollo/server';
import { unwrapResolverError } from '@apollo/server/errors';
import { DomainError } from '@mekone/domain';
import { WriteConflict } from '../data/store.ts';
import { log } from '../log.ts';
import { resolvers, type Context } from './resolvers.ts';
import { typeDefs } from './schema.ts';

export function createServer({ introspection }: { introspection: boolean }) {
  return new ApolloServer<Context>({
    typeDefs,
    resolvers,
    introspection,
    includeStacktraceInErrorResponses: false,
    // Limits the size of one request, including repeated aliases. The schema has no cycles, so depth is bounded too.
    parseOptions: { maxTokens: 1500 },
    formatError: (formatted, raw) => {
      const error = unwrapResolverError(raw);
      if (error instanceof DomainError) return { message: error.message, extensions: { code: error.code } };
      if (error instanceof WriteConflict)
        return { message: 'Someone else just changed this. Reload and try again.', extensions: { code: 'CONFLICT' } };
      if (formatted.extensions?.code !== 'INTERNAL_SERVER_ERROR') return formatted;
      log.error('Unexpected API error', error, { path: formatted.path?.join('.') });
      return { message: 'Something went wrong on our side. Try again.', extensions: { code: 'INTERNAL_SERVER_ERROR' } };
    },
  });
}

export interface PlainRequest {
  method: string;
  search: string;
  headers: Record<string, string | undefined>;
  body: string;
}

export interface PlainResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

/** Shared by Lambda and the local server, so both run the same request path. */
export async function handleGraphql(
  server: ApolloServer<Context>,
  request: PlainRequest,
  context: Context,
): Promise<PlainResponse> {
  const headers = new HeaderMap();
  for (const [name, value] of Object.entries(request.headers))
    if (value !== undefined) headers.set(name.toLowerCase(), value);
  let body: unknown;
  try {
    body = request.body ? JSON.parse(request.body) : undefined;
  } catch {
    return {
      status: 400,
      headers: { 'content-type': 'application/json' },
      body: '{"errors":[{"message":"Invalid JSON"}]}',
    };
  }
  const result = await server.executeHTTPGraphQLRequest({
    httpGraphQLRequest: { method: request.method.toUpperCase(), headers, search: request.search, body },
    context: async () => context,
  });
  if (result.body.kind !== 'complete') throw new Error('Streaming responses are not supported');
  return {
    status: result.status ?? 200,
    headers: { ...Object.fromEntries(result.headers), 'cache-control': 'no-store' },
    body: result.body.string,
  };
}
