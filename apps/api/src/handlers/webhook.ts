import type { APIGatewayProxyHandlerV2 } from 'aws-lambda';
import { StripePayments } from '@mekone/integrations';
import { log } from '../log.ts';
import { applyPaymentEvent } from '../services/payments.ts';
import { awsDeps } from './aws-deps.ts';

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const deps = await awsDeps();
  if (!(deps.payments instanceof StripePayments)) return { statusCode: 404 };
  const raw = event.body ?? '';
  const body = event.isBase64Encoded ? Buffer.from(raw, 'base64').toString('utf8') : raw;
  let parsed;
  try {
    parsed = await deps.payments.parseWebhook(body, event.headers['stripe-signature'] ?? '');
  } catch (error) {
    // A bad signature gets a 400. Anything else is our problem, and a 500 makes Stripe send it again.
    const forged = error instanceof Error && error.name.includes('SignatureVerification');
    if (!forged && !(error instanceof Error && 'type' in error && error.type === 'StripeSignatureVerificationError'))
      throw error;
    log.warn('Rejected a webhook with a bad signature');
    return { statusCode: 400 };
  }
  if (parsed) await applyPaymentEvent(deps, parsed);
  return { statusCode: 200, body: 'ok' };
};
