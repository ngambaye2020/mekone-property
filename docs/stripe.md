# Stripe test mode

1. In the Stripe Dashboard, in test mode, turn on **ACH Direct Debit** and **cards** under payment methods.
2. Add a webhook to `https://YOUR-SITE/webhooks/stripe` with these events:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`
   - `checkout.session.expired`
   - `payment_intent.succeeded`
   - `payment_intent.payment_failed`
   - `charge.dispute.created`
3. Run `scripts/set-stripe-keys.sh dev` and paste the test secret key and the webhook signing secret.
4. Set `payment_provider = "stripe"` in `infra/terraform/app/environments/dev.tfvars` and deploy.

Don't switch a stage that has open mock leases. Their saved bank account isn't a Stripe one, so rent collection fails.
