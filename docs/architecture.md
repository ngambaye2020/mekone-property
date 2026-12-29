# Architecture

```mermaid
flowchart LR
  B[Browser] --> CF[CloudFront]
  CF --> S3W[S3: website]
  CF -->|/graphql| API[API Gateway]
  CF -->|/webhooks/stripe| API
  B -->|sign in| COG[Cognito]
  B -->|photos, signed URL| S3F[S3: leases and photos]
  API --> G[graphql Lambda]
  API --> W[webhook Lambda]
  G --> DB[(DynamoDB)]
  W --> DB
  G -->|fee paid| SF[Step Functions]
  W -->|fee paid| SF
  SF --> WF[workflow Lambda] --> DB
  EB[EventBridge Scheduler] --> J[jobs Lambda] --> DB
```

## Stages

| Application                                                                                     | Lease                                                                                                                                                             |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AWAITING_FEE` → `SCREENING` → `APPROVED` or `NEEDS_REVIEW` → `APPROVED` or `DENIED` → `LEASED` | `PENDING_SIGNATURE` → `PENDING_PAYMENT` → `PAYMENT_PROCESSING` → `READY_FOR_MOVE_IN` → `ACTIVE` → `NOTICE_GIVEN` → `DEPOSIT_REVIEW` → `REFUND_PENDING` → `CLOSED` |

The allowed moves are in `packages/domain/src/lifecycle.ts`. Nothing can skip a stage.

## Decisions worth knowing

- **Rules never deny.** `decide()` returns approve or review. Only a manager can decline, and a decline needs a reason and
  creates an adverse-action notice.
- **Roommates always mean a manager review.** Only the applicant consents to screening, so roommates aren't screened.
- **No double booking.** Reserving a unit writes the unit, application and lease in one DynamoDB transaction that fails if
  any of them changed.
- **No double charges.** Each payment is saved before the provider is called, and its id is the idempotency key. Ledger
  entries have fixed ids, so a repeated webhook or job can't post twice.
- **ACH isn't final.** Money counts when it settles. If the bank returns it later, the ledger entries are reversed. Before
  move-in, that also takes back the temporary PIN.
- **Double-entry ledger.** Every entry sums to zero. Deposit cash and operating cash are separate accounts.
- **PINs are never stored.** The app keeps only the lock's code id and shows each PIN once.
- **Two PINs.** A one-day PIN for the inspection, then the permanent one, because nobody can photograph a unit that they
  can't enter.
- **Identity is the verified email.** That's how a roommate reaches a lease. The API rejects unverified addresses.

## Data

One DynamoDB table. Record types and keys are in `apps/api/src/data/records.ts`. The `gsi1` index lists units, properties,
payments of a lease, and leases or applications by status.

## Connecting a real vendor

1. Write a class for the interface in `packages/integrations/src/types.ts`.
2. Return it from `load()` in `apps/api/src/handlers/aws-deps.ts`.
3. Put its keys in Parameter Store, as `scripts/set-stripe-keys.sh` does.
