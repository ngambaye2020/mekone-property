import { SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';
import { GetParametersCommand, SSMClient } from '@aws-sdk/client-ssm';
import { MockIncome, MockLock, MockPayments, MockScreening, StripePayments } from '@mekone/integrations';
import { DynamoStore } from '../data/dynamo-store.ts';
import type { Deps } from '../deps.ts';
import { S3Files } from '../files.ts';

export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Environment variable ${name} is not set`);
  return value;
}

let cached: Promise<Deps> | undefined;

export function awsDeps(): Promise<Deps> {
  cached ??= load().catch((error: unknown) => {
    cached = undefined;
    throw error;
  });
  return cached;
}

/** Replace a mock here when you connect a real vendor. */
async function load(): Promise<Deps> {
  const sfn = new SFNClient({});
  return {
    store: new DynamoStore(env('TABLE_NAME')),
    files: new S3Files(env('FILES_BUCKET')),
    payments: process.env.PAYMENT_PROVIDER === 'stripe' ? await stripe() : new MockPayments(),
    screening: new MockScreening(),
    income: new MockIncome(),
    locks: new MockLock(),
    now: () => new Date(),
    siteUrl: env('SITE_URL'),
    async startScreening(applicationId) {
      // The name makes this idempotent: Step Functions ignores a repeat with the same name and input.
      try {
        await sfn.send(
          new StartExecutionCommand({
            stateMachineArn: env('SCREENING_STATE_MACHINE_ARN'),
            name: applicationId,
            input: JSON.stringify({ applicationId }),
          }),
        );
      } catch (error) {
        if (!(error instanceof Error && error.name === 'ExecutionAlreadyExists')) throw error;
      }
    },
  };
}

async function stripe(): Promise<StripePayments> {
  const prefix = env('STRIPE_PARAMETER_PREFIX');
  const Names = [`${prefix}/secret-key`, `${prefix}/webhook-secret`];
  const out = await new SSMClient({}).send(new GetParametersCommand({ Names, WithDecryption: true }));
  const [key, secret] = Names.map((n) => out.Parameters?.find((p) => p.Name === n)?.Value);
  if (!key || !secret) throw new Error('Stripe parameters are missing. Run scripts/set-stripe-keys.sh.');
  return new StripePayments(key, secret);
}
