import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v4 as uuidv4 } from 'uuid';
import { eq, inArray, sql } from 'drizzle-orm';
import {
  createDbConnection,
  getDatabaseUrl,
  orders,
  portfolios,
  securitiesHoldings,
  trades as tradesTable,
  users,
  type Database,
} from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { seedDatabase } from '../db/seed.js';

export type LabIsolationLevel =
  | 'read committed'
  | 'repeatable read'
  | 'serializable';

export interface ConcurrencyScenarioMetrics {
  isolationLevel: LabIsolationLevel;
  parallelClients: number;
  initialAskQuantity: number;
  orderSizePerClient: number;
  committedTrades: number;
  rejectedDepleted: number;
  serializationFailures: number;
  retryAttempts: number;
  rollbackRatePct: number;
  finalRemainingQuantity: number;
  expectedRemainingQuantity: number;
  oversellCount: number;
  lostUpdateDrift: number;
  anomalyCount: number;
  avgRowLockWaitMs: number;
  p95RowLockWaitMs: number;
  totalDurationMs: number;
  effectiveCommitsPerSec: number;
  passedInvariant: boolean;
}

export interface ConcurrencyLabReport {
  generatedAt: string;
  symbol: string;
  askPrice: number;
  parallelClients: number;
  initialAskQuantity: number;
  results: ConcurrencyScenarioMetrics[];
}

function isSerializationError(err: any): boolean {
  const code = err?.code || err?.cause?.code;
  const msg = String(err?.message || err?.cause?.message || '');
  return (
    code === '40001' ||
    code === '40P01' ||
    msg.includes('could not serialize access') ||
    msg.includes('deadlock detected')
  );
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(3));
}

export async function runIsolationScenario(
  db: Database,
  options: {
    isolationLevel: LabIsolationLevel;
    parallelClients?: number;
    initialAskQuantity?: number;
    symbol?: string;
    askPrice?: number;
    maxRetries?: number;
  },
): Promise<ConcurrencyScenarioMetrics> {
  const parallelClients = options.parallelClients ?? 50;
  const initialAskQuantity = options.initialAskQuantity ?? 10;
  const symbol = options.symbol ?? 'INFY';
  const askPrice = options.askPrice ?? 1500.0;
  const maxRetries = options.maxRetries ?? 12;

  const runTag = `${Date.now()}_${Math.floor(Math.random() * 100000)}`;
  const sellerId = uuidv4();
  const askOrderId = uuidv4();
  const buyerIds = Array.from({ length: parallelClients }, () => uuidv4());

  // Seed seller, ask order, and 50 parallel buyer accounts
  await db.insert(users).values([
    {
      userId: sellerId,
      username: `lab_seller_${runTag}`,
      email: `lab_seller_${runTag}@glassbox.internal`,
      role: 'STUDENT',
    },
    ...buyerIds.map((bid, idx) => ({
      userId: bid,
      username: `lab_buyer_${idx}_${runTag}`.slice(0, 50),
      email: `lab_buyer_${idx}_${runTag}@glassbox.internal`,
      role: 'STUDENT' as const,
    })),
  ]);

  await db.insert(portfolios).values([
    { userId: sellerId, cashBalance: '10000.00', lockedCash: '0.00' },
    ...buyerIds.map((bid) => ({
      userId: bid,
      cashBalance: '100000.00',
      lockedCash: '0.00',
    })),
  ]);

  await db.insert(securitiesHoldings).values([
    {
      userId: sellerId,
      symbolId: symbol,
      quantity: initialAskQuantity,
      lockedQuantity: initialAskQuantity,
    },
    ...buyerIds.map((bid) => ({
      userId: bid,
      symbolId: symbol,
      quantity: 0,
      lockedQuantity: 0,
    })),
  ]);

  await db.insert(orders).values({
    orderId: askOrderId,
    userId: sellerId,
    symbolId: symbol,
    side: 'SELL',
    orderType: 'LIMIT',
    price: askPrice.toFixed(2),
    initialQuantity: initialAskQuantity,
    remainingQuantity: initialAskQuantity,
    status: 'RESTING',
  });

  let committedTrades = 0;
  let rejectedDepleted = 0;
  let serializationFailures = 0;
  let retryAttempts = 0;
  const lockWaitSamplesMs: number[] = [];

  const isReadCommitted = options.isolationLevel === 'read committed';
  const startWallNs = process.hrtime.bigint();

  try {
    await Promise.all(
      buyerIds.map(async (buyerId) => {
        let attempt = 0;

        while (true) {
          try {
            const outcome = await db.transaction(
              async (tx) => {
                const lockStartNs = process.hrtime.bigint();

                // Under READ COMMITTED we model un-locked read-modify-write contention to expose lost updates;
                // under REPEATABLE READ / SERIALIZABLE we enforce pessimistic SELECT ... FOR UPDATE.
                const askRowResult = isReadCommitted
                  ? await tx
                      .select()
                      .from(orders)
                      .where(eq(orders.orderId, askOrderId))
                      .limit(1)
                  : await tx
                      .select()
                      .from(orders)
                      .where(eq(orders.orderId, askOrderId))
                      .for('update');

                const lockEndNs = process.hrtime.bigint();
                lockWaitSamplesMs.push(
                  Number((Number(lockEndNs - lockStartNs) / 1_000_000).toFixed(3)),
                );

                const askRow = askRowResult[0];
                if (!askRow || askRow.remainingQuantity <= 0) {
                  return 'depleted' as const;
                }

                // Deterministic lock ordering on portfolios/holdings when pessimistic locking is enabled
                if (!isReadCommitted) {
                  const sortedIds = [buyerId, sellerId].sort();
                  for (const uid of sortedIds) {
                    await tx
                      .select()
                      .from(portfolios)
                      .where(eq(portfolios.userId, uid))
                      .for('update');
                  }
                }

                // Yield microtask under READ COMMITTED so concurrent transactions observe the same stale snapshot
                if (isReadCommitted) {
                  await new Promise((r) => setTimeout(r, 2));
                }

                const nextRemaining = askRow.remainingQuantity - 1;
                const nextStatus = nextRemaining <= 0 ? 'FILLED' : 'PARTIALLY_FILLED';

                await tx
                  .update(orders)
                  .set({
                    remainingQuantity: Math.max(0, nextRemaining),
                    status: nextStatus,
                  })
                  .where(eq(orders.orderId, askOrderId));

                const buyOrderId = uuidv4();
                await tx.insert(orders).values({
                  orderId: buyOrderId,
                  userId: buyerId,
                  symbolId: symbol,
                  side: 'BUY',
                  orderType: 'MARKET',
                  price: askPrice.toFixed(2),
                  initialQuantity: 1,
                  remainingQuantity: 0,
                  status: 'FILLED',
                });

                await tx.insert(tradesTable).values({
                  tradeId: uuidv4(),
                  buyOrderId,
                  sellOrderId: askOrderId,
                  buyerId,
                  sellerId,
                  symbolId: symbol,
                  price: askPrice.toFixed(2),
                  quantity: 1,
                  takerSide: 'BUY',
                });

                return 'committed' as const;
              },
              { isolationLevel: options.isolationLevel },
            );

            if (outcome === 'committed') {
              committedTrades++;
            } else {
              rejectedDepleted++;
            }
            break;
          } catch (err: any) {
            if (isSerializationError(err)) {
              serializationFailures++;
              if (!isReadCommitted && attempt < maxRetries) {
                attempt++;
                retryAttempts++;
                const jitter = Math.random() * 12 + attempt * 4;
                await new Promise((r) => setTimeout(r, jitter));
                continue;
              }
            }
            rejectedDepleted++;
            break;
          }
        }
      }),
    );

    const endWallNs = process.hrtime.bigint();
    const totalDurationMs = Number(
      (Number(endWallNs - startWallNs) / 1_000_000).toFixed(2),
    );

    const [finalAsk] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderId, askOrderId))
      .limit(1);

    const finalRemainingQuantity = finalAsk?.remainingQuantity ?? 0;
    const expectedRemainingQuantity = Math.max(
      0,
      initialAskQuantity - committedTrades,
    );
    const oversellCount = Math.max(0, committedTrades - initialAskQuantity);
    const actualConsumed = initialAskQuantity - finalRemainingQuantity;
    const lostUpdateDrift = Math.abs(actualConsumed - committedTrades);
    const anomalyCount = oversellCount + lostUpdateDrift;

    const totalAttempts = parallelClients + retryAttempts;
    const rollbackRatePct =
      totalAttempts > 0
        ? Number(((serializationFailures / totalAttempts) * 100).toFixed(2))
        : 0;

    const avgRowLockWaitMs =
      lockWaitSamplesMs.length > 0
        ? Number(
            (
              lockWaitSamplesMs.reduce((a, b) => a + b, 0) /
              lockWaitSamplesMs.length
            ).toFixed(3),
          )
        : 0;

    const effectiveCommitsPerSec =
      totalDurationMs > 0
        ? Number(
            (((committedTrades + rejectedDepleted) / totalDurationMs) * 1000).toFixed(2),
          )
        : 0;

    return {
      isolationLevel: options.isolationLevel,
      parallelClients,
      initialAskQuantity,
      orderSizePerClient: 1,
      committedTrades,
      rejectedDepleted,
      serializationFailures,
      retryAttempts,
      rollbackRatePct,
      finalRemainingQuantity,
      expectedRemainingQuantity,
      oversellCount,
      lostUpdateDrift,
      anomalyCount,
      avgRowLockWaitMs,
      p95RowLockWaitMs: percentile(lockWaitSamplesMs, 95),
      totalDurationMs,
      effectiveCommitsPerSec,
      passedInvariant: anomalyCount === 0 && committedTrades === initialAskQuantity,
    };
  } finally {
    await db
      .delete(users)
      .where(inArray(users.userId, [sellerId, ...buyerIds]));
  }
}

export async function runConcurrencyLabSuite(
  db: Database,
  options?: {
    levels?: LabIsolationLevel[];
    parallelClients?: number;
    initialAskQuantity?: number;
    symbol?: string;
    askPrice?: number;
  },
): Promise<ConcurrencyLabReport> {
  const levels: LabIsolationLevel[] = options?.levels ?? [
    'read committed',
    'repeatable read',
    'serializable',
  ];
  const parallelClients = options?.parallelClients ?? 50;
  const initialAskQuantity = options?.initialAskQuantity ?? 10;
  const symbol = options?.symbol ?? 'INFY';
  const askPrice = options?.askPrice ?? 1500.0;

  const results: ConcurrencyScenarioMetrics[] = [];
  for (const level of levels) {
    const metrics = await runIsolationScenario(db, {
      isolationLevel: level,
      parallelClients,
      initialAskQuantity,
      symbol,
      askPrice,
    });
    results.push(metrics);
  }

  return {
    generatedAt: new Date().toISOString(),
    symbol,
    askPrice,
    parallelClients,
    initialAskQuantity,
    results,
  };
}

export function formatConcurrencyMarkdownReport(report: ConcurrencyLabReport): string {
  const lines: string[] = [
    `# Glass-Box Concurrency & Lock Contention Benchmark Report`,
    ``,
    `- **Generated:** \`${report.generatedAt}\``,
    `- **Instrument:** \`${report.symbol}\` @ ₹${report.askPrice.toFixed(2)}`,
    `- **Contention Storm:** ${report.parallelClients} parallel async clients targeting 1 resting ask order (${report.initialAskQuantity} shares available)`,
    ``,
    `| Isolation Level | Committed Trades | Anomalies (Oversell + Drift) | Serialization Rollbacks (` + '`40001`' + `) | Rollback Rate | Avg Lock Wait (ms) | P95 Lock Wait (ms) | Throughput (tx/sec) | Invariant |`,
    `| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |`,
  ];

  for (const r of report.results) {
    lines.push(
      `| \`${r.isolationLevel.toUpperCase()}\` | ${r.committedTrades} / ${r.initialAskQuantity} | **${r.anomalyCount}** (${r.oversellCount} oversell, ${r.lostUpdateDrift} drift) | ${r.serializationFailures} (${r.retryAttempts} retries) | ${r.rollbackRatePct}% | ${r.avgRowLockWaitMs} ms | ${r.p95RowLockWaitMs} ms | ${r.effectiveCommitsPerSec} | ${r.passedInvariant ? 'PASS (0 anomalies)' : 'FAIL (anomaly detected)'} |`,
    );
  }

  lines.push(
    ``,
    `## Key Takeaways`,
    `1. **READ COMMITTED:** Permits stale snapshot reads across concurrent transactions, resulting in lost updates and oversold inventory (\`anomalyCount > 0\`).`,
    `2. **REPEATABLE READ (with \`SELECT ... FOR UPDATE\` + retry):** Detects concurrent modification via PostgreSQL MVCC \`40001\` serialization failures, retries cleanly, and guarantees **0 anomalies** with exact share conservation.`,
    `3. **SERIALIZABLE:** Enforces full serializability with higher contention rollbacks and measurable throughput trade-offs.`,
    ``,
  );

  return lines.join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (flag: string): string | undefined => {
    const idx = args.indexOf(flag);
    return idx !== -1 ? args[idx + 1] : undefined;
  };

  const clients = Number(getArg('--clients')) || 50;
  const askQty = Number(getArg('--ask-qty')) || 10;
  const isoArg = getArg('--isolation') || 'all';
  const format = getArg('--format') || 'markdown';
  const outPath = getArg('--out');

  const levels: LabIsolationLevel[] =
    isoArg === 'all'
      ? ['read committed', 'repeatable read', 'serializable']
      : [isoArg.replace(/_/g, ' ').toLowerCase() as LabIsolationLevel];

  const dbUrl = getDatabaseUrl();
  await runMigrations(dbUrl);
  const { client, db } = createDbConnection(dbUrl);
  await seedDatabase(db);

  try {
    console.log(
      `🚀 Running Glass-Box Concurrency Lab (${clients} parallel clients vs ${askQty}-share resting ask)...`,
    );
    const report = await runConcurrencyLabSuite(db, {
      levels,
      parallelClients: clients,
      initialAskQuantity: askQty,
    });

    const markdown = formatConcurrencyMarkdownReport(report);
    const outputContent =
      format === 'json' ? JSON.stringify(report, null, 2) : markdown;

    if (outPath) {
      const resolved = path.resolve(process.cwd(), outPath);
      await fs.mkdir(path.dirname(resolved), { recursive: true });
      await fs.writeFile(resolved, outputContent, 'utf8');
      console.log(`📄 Exported benchmark report to: ${resolved}`);
    }

    if (format === 'both') {
      console.log(markdown);
      console.log('\n--- JSON REPORT ---\n' + JSON.stringify(report, null, 2));
    } else {
      console.log('\n' + outputContent);
    }
  } finally {
    await client.end({ timeout: 5 });
  }
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err) => {
    console.error('Concurrency lab failed:', err);
    process.exit(1);
  });
}
