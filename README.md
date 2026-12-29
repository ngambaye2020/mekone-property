# MEKONE Property Management

A rental from application to deposit refund: apply and screen, sign and pay, move in, move out.

**React, TypeScript, Vite, Tailwind, shadcn/ui, Apollo Client, GraphQL, Turborepo, Terraform, AWS (us-east-2), GitHub Actions**

> Demo: screening, bank checks, locks and payments are mocks, and the lease is a sample. Read
> [docs/go-live.md](docs/go-live.md) before real tenants use it.

## Run it on your computer

You need Node 22.18 or newer. No AWS account is needed.

```bash
npm install
npm run dev
```

Open http://localhost:5173, choose **Sign in**, and pick a test person. Data resets when the server restarts.

To test manager review, sign in with an email such as `sam+lowcredit@example.com`. Other tags: `+nocredit`, `+eviction`,
`+lowincome`, `+vendorfail`.

To jump ahead and run the rent and deadline jobs:

```bash
curl -X POST 'http://localhost:4000/local/clock?date=2027-02-01'
```

## Deploy it

You need the AWS CLI (signed in as an administrator), Terraform 1.11 or newer, and ideally the GitHub CLI (`gh auth login`).

```bash
scripts/setup.sh        # once: state bucket, deploy roles, GitHub environments
git push                # main deploys dev
```

Prod is off at first. To turn it on, add the repository variable `DEPLOY_PROD` with the value `true` under Settings >
Secrets and variables > Actions > Variables. Each push then also asks for your approval to deploy prod.

Or deploy from your computer with `scripts/deploy.sh dev`.

Then create an account on the site, make yourself a manager, and sign in again to add a property and its units:

```bash
scripts/make-manager.sh dev you@example.com
```

## Tear it down

```bash
scripts/teardown.sh dev         # deletes the stage and all of its data
scripts/teardown.sh bootstrap   # last: deploy roles and state bucket
```

## Checks

| Command                                                            | What it does                                             |
| ------------------------------------------------------------------ | -------------------------------------------------------- |
| `npm run lint`, `npm run typecheck`, `npm test`                    | Lint, types, unit tests                                  |
| `DYNAMODB_ENDPOINT=http://localhost:8000 npm run test:integration` | Storage tests against DynamoDB Local                     |
| `npx playwright install chromium`, then `npm run test:e2e`         | One whole rental in a browser                            |
| `npm run codegen`                                                  | Updates the GraphQL types after a schema or query change |

## Where things are

| Path                    | What                                                                                          |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| `apps/web`              | The site                                                                                      |
| `apps/api`              | GraphQL API, webhook, screening steps and scheduled jobs                                      |
| `packages/domain`       | Rules, proration, ledger, deposits and inspections, with no AWS in it                         |
| `packages/integrations` | Vendor interfaces, mocks and Stripe                                                           |
| `infra/terraform`       | `bootstrap` (once per account) and `app` (dev and prod)                                       |
| `design/tokens.json`    | Colors, type and radii in the W3C design-token format                                         |
| `docs`                  | [Architecture](docs/architecture.md), [going live](docs/go-live.md), [Stripe](docs/stripe.md) |

To change the photo, replace `apps/web/public/mek.JPG`. Keep the capital `JPG`, because AWS treats `mek.jpg` as another file.
