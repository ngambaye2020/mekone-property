import Stripe from 'stripe';
import type { PaymentEvent, PaymentProvider, PaymentRequest, PaymentStart } from './types.ts';

/** Stripe adapter. It refuses live keys, because this project ships for test mode only. */
export class StripePayments implements PaymentProvider {
  readonly name = 'stripe';
  private readonly stripe: Stripe;
  private readonly webhookSecret: string;

  constructor(secretKey: string, webhookSecret: string) {
    if (!/^(sk|rk)_test_/.test(secretKey)) throw new Error('Only Stripe test-mode keys are accepted.');
    this.stripe = new Stripe(secretKey, { maxNetworkRetries: 2, timeout: 10_000 });
    this.webhookSecret = webhookSecret;
  }

  async start(r: PaymentRequest): Promise<PaymentStart> {
    const metadata = { paymentId: r.paymentId };
    const back = new URL(r.returnUrl);
    // Stripe needs at least 30 minutes. The caller keeps this under 24 hours and stable across retries.
    const expires_at = Math.max(Math.floor(Date.now() / 1000) + 31 * 60, Math.floor(Date.parse(r.expiresAt) / 1000));
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: 'payment',
        allowed_payment_method_types: [r.method === 'ACH' ? 'us_bank_account' : 'card'],
        customer_email: r.customerEmail,
        customer_creation: r.saveForLater ? 'always' : 'if_required',
        client_reference_id: r.paymentId,
        metadata,
        payment_intent_data: { metadata, ...(r.saveForLater ? { setup_future_usage: 'off_session' as const } : {}) },
        line_items: r.lines.map((l) => ({
          quantity: 1,
          price_data: { currency: 'usd', unit_amount: l.amount, product_data: { name: l.label } },
        })),
        success_url: back.toString(),
        cancel_url: back.toString(),
        expires_at,
      },
      { idempotencyKey: r.paymentId },
    );
    if (!session.url) throw new Error('Stripe returned no checkout URL');
    return { state: 'REDIRECT', checkoutUrl: session.url, providerRef: session.id };
  }

  async chargeSaved(r: Parameters<PaymentProvider['chargeSaved']>[0]): Promise<PaymentStart> {
    const [customer, payment_method] = r.savedMethodRef.split('|');
    if (!customer || !payment_method) throw new Error('The saved bank account reference is malformed');
    const intent = await this.stripe.paymentIntents.create(
      {
        amount: r.lines.reduce((sum, l) => sum + l.amount, 0),
        currency: 'usd',
        customer,
        payment_method,
        allowed_payment_method_types: ['us_bank_account'],
        off_session: true,
        confirm: true,
        description: r.lines.map((l) => l.label).join(', '),
        metadata: { paymentId: r.paymentId },
      },
      { idempotencyKey: r.paymentId },
    );
    return { state: 'PROCESSING', providerRef: intent.id };
  }

  /**
   * Stripe can only refund an ACH debit for a limited time after the charge, and most leases outlast it.
   * Sending the deposit back needs a payout product that isn't part of this build, so a manager records it by hand.
   */
  async payOut(i: { payoutId: string }) {
    return { state: 'MANUAL' as const, ref: i.payoutId };
  }

  /** Verifies the signature and turns a Stripe event into ours. Returns null for events we don't use. */
  async parseWebhook(rawBody: string, signature: string): Promise<PaymentEvent | null> {
    const event = this.stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret);
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const s = event.data.object;
        const paymentId = s.metadata?.paymentId;
        if (!paymentId) return null;
        const savedMethodRef = await this.savedMethod(s);
        return {
          type: s.payment_status === 'paid' ? 'SETTLED' : 'PROCESSING',
          paymentId,
          ...(savedMethodRef ? { savedMethodRef } : {}),
        };
      }
      case 'checkout.session.expired':
      case 'checkout.session.async_payment_failed': {
        const paymentId = event.data.object.metadata?.paymentId;
        const reason = event.type.endsWith('expired')
          ? 'Checkout was not completed.'
          : 'The bank declined the payment.';
        return paymentId ? { type: 'FAILED', paymentId, reason } : null;
      }
      case 'payment_intent.succeeded':
      case 'payment_intent.payment_failed': {
        const intent = event.data.object;
        const paymentId = intent.metadata.paymentId;
        if (!paymentId) return null;
        if (event.type === 'payment_intent.succeeded') return { type: 'SETTLED', paymentId };
        // During Checkout the customer can still try again, so only a failed bank debit is final.
        const isBankDebit = intent.last_payment_error?.payment_method?.type === 'us_bank_account';
        return isBankDebit
          ? {
              type: 'FAILED',
              paymentId,
              reason: intent.last_payment_error?.message ?? 'The bank declined the payment.',
            }
          : null;
      }
      case 'charge.dispute.created': {
        // Stripe reports a returned ACH debit as a dispute.
        const ref = event.data.object.payment_intent;
        if (!ref) return null;
        const intent = typeof ref === 'string' ? await this.stripe.paymentIntents.retrieve(ref) : ref;
        const paymentId = intent.metadata.paymentId;
        return paymentId ? { type: 'RETURNED', paymentId, reason: 'The bank returned the payment.' } : null;
      }
      default:
        return null;
    }
  }

  private async savedMethod(s: Stripe.Checkout.Session): Promise<string | null> {
    const customer = typeof s.customer === 'string' ? s.customer : s.customer?.id;
    const intentId = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id;
    if (!customer || !intentId) return null;
    const intent = await this.stripe.paymentIntents.retrieve(intentId);
    if (intent.setup_future_usage !== 'off_session') return null;
    const method = typeof intent.payment_method === 'string' ? intent.payment_method : intent.payment_method?.id;
    return method ? `${customer}|${method}` : null;
  }
}
