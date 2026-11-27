import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createDbConnection, TEST_DATABASE_URL } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { seedDatabase } from '../db/seed.js';
import {
  formatConcurrencyMarkdownReport,
  runConcurrencyLabSuite,
} from './concurrency-lab.js';

describe('Feature Card: S4-04 — Concurrency & Lock Contention Student Lab (NR-08)', () => {
  const { client, db } = createDbConnection(TEST_DATABASE_URL);

  beforeAll(async () => {
    await runMigrations(TEST_DATABASE_URL);
    await seedDatabase(db);
  });

  afterAll(async () => {
    await client.end({ timeout: 5 });
  });

  it('demonstrates serialization anomalies under READ COMMITTED and zero anomalies with retries under REPEATABLE READ (50 parallel clients)', async () => {
    const report = await runConcurrencyLabSuite(db, {
      levels: ['read committed', 'repeatable read', 'serializable'],
      parallelClients: 50,
      initialAskQuantity: 10,
      symbol: 'INFY',
      askPrice: 1500.0,
    });

    expect(report.parallelClients).toBe(50);
    expect(report.results).toHaveLength(3);

    const readCommitted = report.results.find(
      (r) => r.isolationLevel === 'read committed',
    )!;
    const repeatableRead = report.results.find(
      (r) => r.isolationLevel === 'repeatable read',
    )!;
    const serializable = report.results.find(
      (r) => r.isolationLevel === 'serializable',
    )!;

    // 1. READ COMMITTED exhibits measurable serialization anomalies (oversells / lost updates)
    expect(readCommitted.anomalyCount).toBeGreaterThan(0);
    expect(readCommitted.passedInvariant).toBe(false);

    // 2. REPEATABLE READ with FOR UPDATE + retries achieves 0 anomalies and exact 10-share conservation
    expect(repeatableRead.anomalyCount).toBe(0);
    expect(repeatableRead.committedTrades).toBe(10);
    expect(repeatableRead.finalRemainingQuantity).toBe(0);
    expect(repeatableRead.passedInvariant).toBe(true);
    expect(repeatableRead.avgRowLockWaitMs).toBeGreaterThanOrEqual(0);
    expect(repeatableRead.effectiveCommitsPerSec).toBeGreaterThan(0);

    // 3. SERIALIZABLE also achieves 0 anomalies
    expect(serializable.anomalyCount).toBe(0);
    expect(serializable.committedTrades).toBe(10);
    expect(serializable.passedInvariant).toBe(true);

    // 4. Report exports cleanly as Markdown for academic submission
    const markdown = formatConcurrencyMarkdownReport(report);
    expect(markdown).toContain('Glass-Box Concurrency & Lock Contention Benchmark Report');
    expect(markdown).toContain('READ COMMITTED');
    expect(markdown).toContain('REPEATABLE READ');
    expect(markdown).toContain('SERIALIZABLE');
    expect(markdown).toContain('PASS (0 anomalies)');
  }, 30_000);
});
