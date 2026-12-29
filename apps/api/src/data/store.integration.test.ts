import { randomUUID } from 'node:crypto';
import { CreateTableCommand, DynamoDBClient, waitUntilTableExists } from '@aws-sdk/client-dynamodb';
import { beforeAll, describe, expect, it } from 'vitest';
import { DynamoStore } from './dynamo-store.ts';
import { MemoryStore } from './memory-store.ts';
import { create, retrying, update, WriteConflict, type Rec, type Store } from './store.ts';

const endpoint = process.env.DYNAMODB_ENDPOINT;
if (!endpoint) throw new Error('Set DYNAMODB_ENDPOINT to a DynamoDB Local address, e.g. http://localhost:8000');

const config = { endpoint, region: 'us-east-2', credentials: { accessKeyId: 'local', secretAccessKey: 'local' } };
const table = `test-${randomUUID()}`;

beforeAll(async () => {
  const client = new DynamoDBClient(config);
  const attr = (AttributeName: string) => ({ AttributeName, AttributeType: 'S' as const });
  const keys = (hash: string, range: string) => [
    { AttributeName: hash, KeyType: 'HASH' as const },
    { AttributeName: range, KeyType: 'RANGE' as const },
  ];
  await client.send(
    new CreateTableCommand({
      TableName: table,
      BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: ['pk', 'sk', 'gsi1pk', 'gsi1sk'].map(attr),
      KeySchema: keys('pk', 'sk'),
      GlobalSecondaryIndexes: [
        { IndexName: 'gsi1', KeySchema: keys('gsi1pk', 'gsi1sk'), Projection: { ProjectionType: 'ALL' } },
      ],
    }),
  );
  await waitUntilTableExists({ client, maxWaitTime: 30 }, { TableName: table });
});

type Row = Rec & { n: number };
const stores: [string, () => Store][] = [
  ['MemoryStore', () => new MemoryStore()],
  ['DynamoStore', () => new DynamoStore(table, config)],
];

describe.each(stores)('%s', (_name, make) => {
  const store = make();
  const pk = randomUUID();

  it('creates once', async () => {
    await store.write([create<Row>({ pk, sk: 'A#1', gsi1pk: `g-${pk}`, gsi1sk: '2', n: 1 })]);
    await expect(store.write([create<Row>({ pk, sk: 'A#1', n: 2 })])).rejects.toBeInstanceOf(WriteConflict);
    expect(await store.get<Row>(pk, 'A#1')).toMatchObject({ n: 1, v: 1 });
  });
  it('writes nothing when one of several writes conflicts', async () => {
    const row = (await store.get<Row>(pk, 'A#1')) as Row;
    await expect(store.write([create<Row>({ pk, sk: 'A#2', n: 2 }), update({ ...row, v: 99 })])).rejects.toBeInstanceOf(
      WriteConflict,
    );
    expect(await store.get(pk, 'A#2')).toBeNull();
  });
  it('queries by prefix and by index, in order', async () => {
    await store.write([
      create<Row>({ pk, sk: 'A#3', gsi1pk: `g-${pk}`, gsi1sk: '1', n: 3 }),
      create<Row>({ pk, sk: 'B#1', n: 4 }),
    ]);
    expect((await store.query<Row>(pk, 'A#')).map((r) => r.n)).toEqual([1, 3]);
    expect((await store.queryIndex<Row>(`g-${pk}`)).map((r) => r.n)).toEqual([3, 1]);
  });
  it('loses no update under contention', async () => {
    const bump = () =>
      retrying(async () => {
        const row = (await store.get<Row>(pk, 'B#1')) as Row;
        await store.write([update({ ...row, n: row.n + 1 })]);
      }, 20);
    await Promise.all(Array.from({ length: 5 }, bump));
    expect((await store.get<Row>(pk, 'B#1'))?.n).toBe(9);
  });
});
