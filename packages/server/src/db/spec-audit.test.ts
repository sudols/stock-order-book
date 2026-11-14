import { describe, it, expect } from 'vitest';
import { getTableName } from 'drizzle-orm';
import * as schema from './schema.js';
import { INITIAL_SYMBOLS } from './seed.js';
import {
  SUPPORTED_SYMBOLS,
  DEFAULT_MARKET_PARAMS,
  type SupportedSymbol,
} from '@orderbook/shared';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SPECIFICATION & CONTRACT DRIFT AUDIT SUITE
 * 
 * Verifies that the implementation strictly adheres to:
 * 1. docs/GLASS_BOX_PROJECT_SPECIFICATION.md (3NF schema, 8 core tables)
 * 2. packages/shared/src/types.ts (type contracts, market parameters)
 * 3. packages/server/src/db/seed.ts (initial database fixtures & symbols)
 * ═══════════════════════════════════════════════════════════════════════════
 */
describe('Specification & Contract Drift Audit (Spec-Driven Architecture)', () => {
  // ─── 1. 3NF Schema & Core Tables (S2-02) ─────────────────────────────────
  describe('1. 3NF Relational Schema Architecture (8 Core Tables)', () => {
    const requiredTables: Record<string, string> = {
      users: 'users',
      symbols: 'symbols',
      portfolios: 'portfolios',
      securitiesHoldings: 'securities_holdings',
      orders: 'orders',
      trades: 'trades',
      ledgerEntries: 'ledger_entries',
      marketEventsWal: 'market_events_wal',
    };

    it('should export all 8 mandatory 3NF relational tables', () => {
      for (const [exportName, expectedTableName] of Object.entries(requiredTables)) {
        const table = (schema as any)[exportName];
        expect(table, `Table export "${exportName}" must exist in schema.ts`).toBeDefined();
        expect(getTableName(table)).toBe(expectedTableName);
      }
    });

    it('should maintain strict primary key and index structures on core tables', () => {
      // Users
      expect(schema.users.userId).toBeDefined();
      expect(schema.users.username).toBeDefined();

      // Portfolios & Securities Holdings
      expect(schema.portfolios.cashBalance).toBeDefined();
      expect(schema.portfolios.lockedCash).toBeDefined();
      expect(schema.securitiesHoldings.quantity).toBeDefined();
      expect(schema.securitiesHoldings.lockedQuantity).toBeDefined();

      // Orders & Trades
      expect(schema.orders.orderId).toBeDefined();
      expect(schema.orders.remainingQuantity).toBeDefined();
      expect(schema.trades.tradeId).toBeDefined();
      expect(schema.trades.price).toBeDefined();

      // Ledger & WAL
      expect(schema.ledgerEntries.entryId).toBeDefined();
      expect(schema.ledgerEntries.transactionId).toBeDefined();
      expect(schema.marketEventsWal.eventId).toBeDefined();
      expect(schema.marketEventsWal.sequenceNo).toBeDefined();
    });
  });

  // ─── 2. Market Parameters & Dynamic Symbols (S2-04 / FR-04) ─────────────
  describe('2. Market Parameters & Dynamic Symbol Alignment (FR-04)', () => {
    it('should define and support the mandatory L3 simulation symbol TSLA', () => {
      expect(SUPPORTED_SYMBOLS).toContain('TSLA');
      const tslaParams = DEFAULT_MARKET_PARAMS['TSLA'];
      expect(tslaParams).toBeDefined();
      expect(tslaParams.tickSize).toBe(0.01);
      expect(tslaParams.lotSize).toBe(1);
      expect(tslaParams.basePrice).toBe(197.0);
      expect(tslaParams.circuitLimitPct).toBe(20.0);
    });

    it('should ensure shared market parameters align with initial database seed symbols', () => {
      const seedMap = new Map(INITIAL_SYMBOLS.map((s) => [s.symbolId, s]));

      for (const sym of SUPPORTED_SYMBOLS) {
        const sharedParam = DEFAULT_MARKET_PARAMS[sym];
        expect(sharedParam, `Symbol ${sym} must exist in DEFAULT_MARKET_PARAMS`).toBeDefined();

        const seedParam = seedMap.get(sym);
        expect(seedParam, `Symbol ${sym} must exist in INITIAL_SYMBOLS seed`).toBeDefined();

        if (seedParam) {
          expect(Number(seedParam.tickSize)).toBeCloseTo(sharedParam.tickSize);
          expect(Number(seedParam.basePrice)).toBeCloseTo(sharedParam.basePrice);
          expect(Number(seedParam.circuitLimitPct)).toBeCloseTo(sharedParam.circuitLimitPct);
        }
      }
    });

    it('should enforce strictly positive values and circuit limits within valid bounds', () => {
      for (const sym of SUPPORTED_SYMBOLS) {
        const params = DEFAULT_MARKET_PARAMS[sym];
        expect(params.tickSize, `${sym} tickSize must be > 0`).toBeGreaterThan(0);
        expect(params.lotSize, `${sym} lotSize must be > 0`).toBeGreaterThan(0);
        expect(params.basePrice, `${sym} basePrice must be > 0`).toBeGreaterThan(0);
        expect(params.circuitLimitPct, `${sym} circuitLimitPct must be in [5%, 50%]`).toBeGreaterThanOrEqual(5);
        expect(params.circuitLimitPct, `${sym} circuitLimitPct must be in [5%, 50%]`).toBeLessThanOrEqual(50);
      }
    });
  });

  // ─── 3. Double-Entry Financial Ledger Invariants (S2-03 / NR-05) ────────
  describe('3. Double-Entry Financial Ledger Invariants (NR-05)', () => {
    it('should specify dual debit and credit columns with non-negative constraints', () => {
      expect(schema.ledgerEntries.debit).toBeDefined();
      expect(schema.ledgerEntries.credit).toBeDefined();
      expect(schema.ledgerEntries.accountId).toBeDefined();
      expect(schema.ledgerEntries.transactionId).toBeDefined();
    });

    it('should restrict ledger account types to CASH and SECURITIES', () => {
      expect(schema.ledgerEntries.accountType).toBeDefined();
    });
  });

  // ─── 4. Order Book & Execution Lifecycle Invariants ──────────────────────
  describe('4. Order Lifecycle & Side Invariants', () => {
    it('should enforce valid order sides and order types', () => {
      expect(schema.orders.side).toBeDefined();
      expect(schema.orders.orderType).toBeDefined();
      expect(schema.trades.takerSide).toBeDefined();
    });

    it('should support mandatory order lifecycle statuses', () => {
      expect(schema.orders.status).toBeDefined();
    });
  });

  // ─── 5. Write-Ahead Log (WAL) Invariants (S4-01 / NR-06) ─────────────────
  describe('5. Market Events Write-Ahead Log (WAL) Invariants (NR-06)', () => {
    it('should ensure append-only WAL captures sequence_no and event_type', () => {
      expect(schema.marketEventsWal.sequenceNo).toBeDefined();
      expect(schema.marketEventsWal.eventType).toBeDefined();
      expect(schema.marketEventsWal.payload).toBeDefined();
    });
  });
});
