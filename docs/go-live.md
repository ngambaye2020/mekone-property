# Before real tenants use it

This is a working demo with mocked vendors. These items are open on purpose.

## Legal (ask a lawyer in each state)

- [ ] Replace the sample lease in `apps/api/src/services/documents.ts`.
- [ ] Check the deposit return days, notice days and application fee for each property.
- [ ] Find out whether the state wants deposits in a separate bank account, or with interest. The ledger keeps deposits
      apart, but it isn't a bank account.
- [ ] Put your screening agency's details in `adverseActionNotice()` in `packages/domain/src/screening.ts`.
- [ ] Review the screening consent text and the approval rules for fair housing.
- [ ] Decide how long to keep records.

## Vendors

- [ ] Screening, bank income and smart locks are mocks.
- [ ] Email: people see messages under My rentals, but nothing is emailed. The denial notice, for example, is only on the
      site. Add Amazon SES or another sender.
- [ ] Stripe works in test mode only, and live keys are refused. Stripe can't send the deposit back in this build, so a
      manager makes the bank transfer and records its reference.

## AWS

- [ ] Add a domain with an ACM certificate, and WAF.
- [ ] Set `alarm_email` in `infra/terraform/app/environments/prod.tfvars`.
- [ ] Cognito's built-in email sender has a low daily limit. Connect SES for real sign-ups.
- [ ] Require MFA for managers.
- [ ] Use separate AWS accounts for dev and prod if more people get access.

## Known limits

- One person pays for the whole lease. Rent isn't split between roommates.
- Unpaid rent isn't taken out of the deposit automatically.
- If someone leaves after their planned move-out date, extra days aren't charged.
- There are no late fees, rent increases or lease renewals. After the first term, a lease runs month to month.
