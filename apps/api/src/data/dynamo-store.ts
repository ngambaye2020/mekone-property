import { DynamoDBClient, TransactionCanceledException, type DynamoDBClientConfig } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { WriteConflict, type Rec, type Store, type Write } from './store.ts';

export class DynamoStore implements Store {
  private readonly db: DynamoDBDocumentClient;
  private readonly table: string;

  constructor(table: string, config: DynamoDBClientConfig = {}) {
    this.table = table;
    this.db = DynamoDBDocumentClient.from(new DynamoDBClient(config), {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async get<T extends Rec>(pk: string, sk: string): Promise<T | null> {
    const out = await this.db.send(new GetCommand({ TableName: this.table, Key: { pk, sk }, ConsistentRead: true }));
    return (out.Item as T | undefined) ?? null;
  }

  query<T extends Rec>(pk: string, skPrefix: string): Promise<T[]> {
    return this.all<T>({
      ConsistentRead: true,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :sk)',
      ExpressionAttributeValues: { ':pk': pk, ':sk': skPrefix },
    });
  }

  queryIndex<T extends Rec>(gsi1pk: string): Promise<T[]> {
    return this.all<T>({
      IndexName: 'gsi1',
      KeyConditionExpression: 'gsi1pk = :pk',
      ExpressionAttributeValues: { ':pk': gsi1pk },
    });
  }

  async write(writes: Write[]): Promise<void> {
    try {
      await this.db.send(
        new TransactWriteCommand({
          TransactItems: writes.map(({ put, expect }) => ({
            Put: {
              TableName: this.table,
              Item: put,
              ...(expect === 'new'
                ? { ConditionExpression: 'attribute_not_exists(pk)' }
                : { ConditionExpression: 'v = :v', ExpressionAttributeValues: { ':v': expect } }),
            },
          })),
        }),
      );
    } catch (error) {
      const contention = ['ConditionalCheckFailed', 'TransactionConflict'];
      if (
        error instanceof TransactionCanceledException &&
        error.CancellationReasons?.some((r) => contention.includes(r.Code ?? ''))
      )
        throw new WriteConflict();
      throw error;
    }
  }

  private async all<T>(input: Omit<ConstructorParameters<typeof QueryCommand>[0], 'TableName'>): Promise<T[]> {
    const items: T[] = [];
    let ExclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const page = await this.db.send(new QueryCommand({ TableName: this.table, ...input, ExclusiveStartKey }));
      items.push(...((page.Items ?? []) as T[]));
      ExclusiveStartKey = page.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return items;
  }
}
