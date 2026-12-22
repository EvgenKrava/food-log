// One-off: diary and weight rows saved before payments were paused (2026-11-29) still carry a
// 90-day `ttl`, so DynamoDB would delete them. This removes `ttl` from those rows only; scan
// quotas keep theirs. Prints what it would change; writes only with --write. Safe to re-run.
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

export type ExpiringRow = { pk: string; sk: string; ttl: number; kind?: string };

const HISTORY = [
  { kind: 'entry', prefix: 'DAY#' },
  { kind: 'weight', prefix: 'WEIGHT#' },
] as const;

/** Key prefix and `kind` must both match, so an unexpected row is left alone. */
export function isHistoryRow(row: ExpiringRow): boolean {
  return (
    row.pk.startsWith('USER#') &&
    HISTORY.some((h) => row.kind === h.kind && row.sk.startsWith(h.prefix))
  );
}

export async function listExpiring(
  db: DynamoDBDocumentClient,
  table: string,
): Promise<ExpiringRow[]> {
  const rows: ExpiringRow[] = [];
  let start: Record<string, unknown> | undefined;
  do {
    const res = await db.send(
      new ScanCommand({
        TableName: table,
        ConsistentRead: true,
        FilterExpression: 'attribute_exists(#ttl)',
        ProjectionExpression: 'pk, sk, #kind, #ttl',
        ExpressionAttributeNames: { '#ttl': 'ttl', '#kind': 'kind' },
        ExclusiveStartKey: start,
      }),
    );
    rows.push(...((res.Items ?? []) as ExpiringRow[]));
    start = res.LastEvaluatedKey;
  } while (start);
  return rows;
}

/** Returns false when the row was deleted or re-saved since it was listed. */
export async function keepRow(
  db: DynamoDBDocumentClient,
  table: string,
  row: ExpiringRow,
): Promise<boolean> {
  try {
    await db.send(
      new UpdateCommand({
        TableName: table,
        Key: { pk: row.pk, sk: row.sk },
        UpdateExpression: 'REMOVE #ttl',
        // Without the condition an update would re-create a row deleted in the meantime.
        ConditionExpression: '#ttl = :seen',
        ExpressionAttributeNames: { '#ttl': 'ttl' },
        ExpressionAttributeValues: { ':seen': row.ttl },
      }),
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

const isoDay = (ttl: number) => new Date(ttl * 1000).toISOString().slice(0, 10);

/** Counts and dates only: no user ids, foods or weights. */
export function describeRows(rows: readonly ExpiringRow[]): string[] {
  const lines = HISTORY.map(({ kind, prefix }) => {
    const mine = rows.filter((r) => isHistoryRow(r) && r.kind === kind);
    if (mine.length === 0) return `${kind}: 0 rows`;
    const dates = mine.map((r) => r.sk.slice(prefix.length, prefix.length + 10)).sort();
    const expiry = mine.map((r) => r.ttl).sort((a, b) => a - b);
    return `${kind}: ${mine.length} rows, dated ${dates[0]}..${dates.at(-1)}, expiring ${isoDay(expiry[0] ?? 0)}..${isoDay(expiry.at(-1) ?? 0)}`;
  });
  const other = new Map<string, number>();
  for (const r of rows.filter((x) => !isHistoryRow(x))) {
    const group = `${r.pk.split('#')[0]} / ${r.kind ?? 'no kind'}`;
    other.set(group, (other.get(group) ?? 0) + 1);
  }
  return [...lines, ...[...other].map(([group, n]) => `keeps its ttl: ${group}: ${n} rows`)];
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some((a) => a !== '--write')) throw new Error('Usage: keep-history [--write]');
  const write = args.includes('--write');
  const table = process.env.TABLE_NAME ?? 'foodlog';
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

  const rows = await listExpiring(db, table);
  console.log(`Table ${table}: ${rows.length} rows with a ttl`);
  for (const line of describeRows(rows)) console.log(`  ${line}`);

  const history = rows.filter(isHistoryRow);
  if (!write) {
    console.log(`Preview only. --write would remove ttl from ${history.length} rows.`);
    return;
  }
  let kept = 0;
  for (const row of history) if (await keepRow(db, table, row)) kept += 1;
  console.log(`Removed ttl from ${kept} rows, skipped ${history.length - kept} changed meanwhile.`);

  const left = (await listExpiring(db, table)).filter(isHistoryRow).length;
  console.log(`History rows that still expire: ${left}`);
  if (left > 0) process.exitCode = 1;
}

if (process.argv[1] === import.meta.filename) await main();
