import Stripe from 'stripe';
import { describe, expect, it } from 'vitest';
import { MockIncome, MockLock, MockPayments, MockScreening, StripePayments } from './index.ts';

const applicant = (email: string) => ({ applicationId: 'a1', fullName: 'A', email, statedMonthlyIncome: 500_000 });

describe('mock vendors', () => {
  it('picks an outcome from the email tag', async () => {
    expect((await new MockScreening().run(applicant('a@example.com'))).creditScore).toBe(735);
    expect((await new MockScreening().run(applicant('a+lowcredit@example.com'))).creditScore).toBe(560);
    await expect(new MockScreening().run(applicant('a+vendorfail@example.com'))).rejects.toThrow();
    expect((await new MockIncome().verify(applicant('a+lowincome@example.com'))).verifiedMonthlyIncome).toBe(200_000);
  });
  it('issues six-digit PINs', async () => {
    expect((await new MockLock().createPin()).pin).toMatch(/^\d{6}$/);
  });
  it('settles cards at once but not ACH', async () => {
    expect((await new MockPayments().start({ paymentId: 'p', method: 'CARD' })).state).toBe('SETTLED');
    expect((await new MockPayments().start({ paymentId: 'p', method: 'ACH' })).state).toBe('PROCESSING');
  });
});

describe('stripe adapter', () => {
  const secret = 'whsec_unit';
  const provider = new StripePayments(['sk', 'test', 'unit'].join('_'), secret);
  const send = (type: string, object: object) => {
    const payload = JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object } });
    return provider.parseWebhook(payload, Stripe.webhooks.generateTestHeaderString({ payload, secret }));
  };
  it('refuses live keys', () => {
    expect(() => new StripePayments(['sk', 'live', 'x'].join('_'), secret)).toThrow(/test-mode/);
  });
  it('rejects a forged signature', async () => {
    await expect(provider.parseWebhook('{}', 't=1,v1=bad')).rejects.toThrow();
  });
  it('treats a completed ACH checkout as processing, not settled', async () => {
    const session = { metadata: { paymentId: 'p1' }, payment_status: 'unpaid', customer: null };
    expect(await send('checkout.session.completed', session)).toEqual({ type: 'PROCESSING', paymentId: 'p1' });
    expect(await send('checkout.session.async_payment_succeeded', { ...session, payment_status: 'paid' })).toEqual({
      type: 'SETTLED',
      paymentId: 'p1',
    });
  });
  it('ignores a failed card try and events without our id', async () => {
    const failed = { metadata: { paymentId: 'p1' }, last_payment_error: { payment_method: { type: 'card' } } };
    expect(await send('payment_intent.payment_failed', failed)).toBeNull();
    expect(await send('payment_intent.succeeded', { metadata: {} })).toBeNull();
  });
});
