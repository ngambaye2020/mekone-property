import type { APIGatewayProxyHandlerV2 } from 'aws-lambda';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import type { Actor } from '../deps.ts';
import { createServer, handleGraphql } from '../graphql/server.ts';
import { log } from '../log.ts';
import { awsDeps, env } from './aws-deps.ts';

const verifier = CognitoJwtVerifier.create({
  userPoolId: env('USER_POOL_ID'),
  clientId: env('USER_POOL_CLIENT_ID'),
  tokenUse: 'id',
});
const server = createServer({ introspection: false });
const started = server.start();

/** Roommates reach a lease through their email address, so an unverified address must never count as identity. */
async function authenticate(header: string | undefined): Promise<Actor | null | 'invalid'> {
  if (!header) return null;
  try {
    const claims = await verifier.verify(header.replace(/^Bearer /i, ''));
    const { email, name, email_verified } = claims;
    if (typeof email !== 'string' || email_verified !== true) return 'invalid';
    return {
      email: email.toLowerCase(),
      name: typeof name === 'string' ? name : email,
      isManager: claims['cognito:groups']?.includes('managers') ?? false,
    };
  } catch (error) {
    log.warn('Rejected a sign-in token', { reason: error instanceof Error ? error.name : 'unknown' });
    return 'invalid';
  }
}

/** CloudFront adds the visitor's address and API Gateway adds CloudFront's, so the visitor is second from the end. */
function visitorIp(forwarded: string | undefined, sourceIp: string): string {
  const hops = forwarded?.split(',').map((s) => s.trim()) ?? [];
  return hops.at(-2) ?? sourceIp;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  await started;
  const actor = await authenticate(event.headers.authorization);
  if (actor === 'invalid') {
    const errors = [{ message: 'Your session has ended. Sign in again.', extensions: { code: 'UNAUTHENTICATED' } }];
    return { statusCode: 401, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ errors }) };
  }
  const raw = event.body ?? '';
  const out = await handleGraphql(
    server,
    {
      method: event.requestContext.http.method,
      search: event.rawQueryString ? `?${event.rawQueryString}` : '',
      headers: event.headers,
      body: event.isBase64Encoded ? Buffer.from(raw, 'base64').toString('utf8') : raw,
    },
    {
      deps: await awsDeps(),
      actor,
      ip: visitorIp(event.headers['x-forwarded-for'], event.requestContext.http.sourceIp),
    },
  );
  return { statusCode: out.status, headers: out.headers, body: out.body };
};
