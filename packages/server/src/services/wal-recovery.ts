import { and, asc, eq, gt, gte, lte, sql } from 'drizzle-orm';
import type {
  WalCancelPayload,
  WalEventPayload,
  WalEventRecord,
  WalEventType,
  WalMatchPayload,
  WalOrderPlacedPayload,
  WalRecoveryReport,
} from '@orderbook/shared';
import { db as defaultDb, marketEventsWal, type Database } from '../db/index.js';
import type { MatchingEngine } from '../matching-engine.js';

export interface WalEventInput {
  symbolId: string;
  eventType: WalEventType;
  payload: WalEventPayload;
}

/**
 * WalRecoveryService — Append-Only Write-Ahead Log & Automated Crash Recovery (NR-06 / S4-01)
 *
 * Guarantees zero-loss durability for the in-memory matching engine:
 *   1. Persists every ORDER_PLACED, MATCH, and CANCEL event to PostgreSQL `market_events_wal`
 *      with a strictly monotonic `sequence_no`.
 *   2. On server boot, compares `lastAppliedSeq` against PostgreSQL's highest `sequence_no`
 *      and sequentially replays all unapplied events into RAM order book queues.
 */
export class WalRecoveryService {
  private db: Database;
  private nextSequenceNo: number | null = null;
  private lastAppliedSeq = 0;
  private writeChain: Promise<unknown> = Promise.resolve();

  constructor(dbClient: Database = defaultDb) {
    this.db = dbClient;
  }

  public getLastAppliedSequenceNo(): number {
    return this.lastAppliedSeq;
  }

  public setLastAppliedSequenceNo(seq: number): void {
    this.lastAppliedSeq = Math.max(0, seq);
  }

  /**
   * Queries PostgreSQL for the highest persisted `sequence_no` in `market_events_wal`.
   */
  public async getLatestSequenceNo(): Promise<number> {
    const rows = await this.db
      .select({
        maxSeq: sql<string | number>`COALESCE(MAX(${marketEventsWal.sequenceNo}), 0)`,
      })
      .from(marketEventsWal);

    return Number(rows[0]?.maxSeq ?? 0);
  }

  /**
   * Appends a single WAL event with a strictly monotonic `sequence_no`.
   */
  public async appendEvent(event: WalEventInput): Promise<WalEventRecord> {
    const [inserted] = await this.appendEvents([event]);
    return inserted;
  }

  /**
   * Appends a batch of WAL events atomically in exact order, serialized via `writeChain`
   * so concurrent order executions never collide on `sequence_no`.
   */
  public async appendEvents(events: WalEventInput[]): Promise<WalEventRecord[]> {
    if (events.length === 0) return [];

    const task = this.writeChain.then(async () => {
      if (this.nextSequenceNo === null) {
        this.nextSequenceNo = await this.getLatestSequenceNo();
      }

      const baseSeq = this.nextSequenceNo;
      const values = events.map((ev, idx) => ({
        symbolId: ev.symbolId,
        eventType: ev.eventType,
        payload: ev.payload as unknown as Record<string, unknown>,
        sequenceNo: baseSeq + idx + 1,
      }));

      const inserted = await this.db
        .insert(marketEventsWal)
        .values(values)
        .returning();

      this.nextSequenceNo = baseSeq + events.length;
      this.lastAppliedSeq = Math.max(this.lastAppliedSeq, this.nextSequenceNo);

      return inserted.map((row) => ({
        eventId: row.eventId,
        symbolId: row.symbolId,
        eventType: row.eventType as WalEventType,
        payload: row.payload as WalEventPayload,
        sequenceNo: Number(row.sequenceNo),
        createdAt:
          row.createdAt instanceof Date
            ? row.createdAt.toISOString()
            : String(row.createdAt),
      }));
    });

    // Keep the chain alive even if an individual write fails (e.g. FK violation on invalid symbol)
    this.writeChain = task.catch(() => {
      this.nextSequenceNo = null;
    });

    return task;
  }

  /**
   * Fetches sequential WAL events for recovery or deterministic time-travel replay (NR-03).
   */
  public async fetchEvents(options?: {
    symbol?: string;
    fromSeq?: number;
    toSeq?: number;
    limit?: number;
  }): Promise<WalEventRecord[]> {
    const conditions = [];

    if (options?.symbol) {
      conditions.push(eq(marketEventsWal.symbolId, options.symbol));
    }
    if (options?.fromSeq !== undefined) {
      conditions.push(gte(marketEventsWal.sequenceNo, options.fromSeq));
    }
    if (options?.toSeq !== undefined) {
      conditions.push(lte(marketEventsWal.sequenceNo, options.toSeq));
    }

    const baseQuery = this.db
      .select()
      .from(marketEventsWal)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(marketEventsWal.sequenceNo));

    const rows =
      options?.limit !== undefined && options.limit > 0
        ? await baseQuery.limit(options.limit)
        : await baseQuery;

    return rows.map((row) => ({
      eventId: row.eventId,
      symbolId: row.symbolId,
      eventType: row.eventType as WalEventType,
      payload: row.payload as WalEventPayload,
      sequenceNo: Number(row.sequenceNo),
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : String(row.createdAt),
    }));
  }

  /**
   * Deterministically applies a single WAL event to the in-memory MatchingEngine.
   */
  public applyEventToEngine(
    engine: MatchingEngine,
    event: Pick<WalEventRecord, 'symbolId' | 'eventType' | 'payload' | 'sequenceNo'>,
  ): void {
    const symbol = event.symbolId;
    const book = engine.getOrCreateOrderBook(symbol);

    switch (event.eventType) {
      case 'ORDER_PLACED': {
        const payload = event.payload as WalOrderPlacedPayload;
        if (!payload?.order) break;
        if (payload.resting !== false && !book.getOrderById(payload.order.id)) {
          book.addOrder({
            ...payload.order,
            symbol: payload.order.symbol || symbol,
          });
        }
        break;
      }

      case 'MATCH': {
        const payload = event.payload as WalMatchPayload;
        if (!payload?.trade) break;

        const maker = book.getOrderById(payload.makerOrderId);
        if (maker) {
          if (payload.makerRemainingAfter <= 0) {
            book.removeOrder(payload.makerOrderId);
          } else {
            maker.quantity = payload.makerRemainingAfter;
          }
        }

        engine.replayTradeRecord(symbol, payload.trade, false);

        if (
          payload.restRemainingTaker &&
          payload.restRemainingTaker.quantity > 0 &&
          !book.getOrderById(payload.restRemainingTaker.id)
        ) {
          book.addOrder({
            ...payload.restRemainingTaker,
            symbol: payload.restRemainingTaker.symbol || symbol,
          });
        }
        break;
      }

      case 'CANCEL': {
        const payload = event.payload as WalCancelPayload;
        if (!payload?.orderId) break;
        book.removeOrder(payload.orderId);
        break;
      }
    }

    if (typeof event.sequenceNo === 'number') {
      this.lastAppliedSeq = Math.max(this.lastAppliedSeq, event.sequenceNo);
    }
  }

  /**
   * Replays an arbitrary array of WAL events into a MatchingEngine in sequence order.
   */
  public replayEventsToEngine(
    engine: MatchingEngine,
    events: WalEventRecord[],
  ): { replayedCount: number; lastSequenceNo: number; symbolsTouched: string[] } {
    if (events.length === 0) {
      return {
        replayedCount: 0,
        lastSequenceNo: this.lastAppliedSeq,
        symbolsTouched: [],
      };
    }

    const ordered = [...events].sort((a, b) => a.sequenceNo - b.sequenceNo);
    const symbolsSet = new Set<string>();

    for (const ev of ordered) {
      this.applyEventToEngine(engine, ev);
      symbolsSet.add(ev.symbolId);
    }

    const lastSequenceNo = ordered[ordered.length - 1].sequenceNo;
    return {
      replayedCount: ordered.length,
      lastSequenceNo,
      symbolsTouched: Array.from(symbolsSet),
    };
  }

  /**
   * Startup Recovery Routine:
   * Compares `lastAppliedSeq` against PostgreSQL's highest `sequence_no`,
   * then replays all unapplied WAL events sequentially into RAM order books.
   */
  public async recoverFromWal(
    engine: MatchingEngine,
    options?: {
      fromSeq?: number;
      symbol?: string;
      batchSize?: number;
    },
  ): Promise<WalRecoveryReport> {
    const startTime = performance.now();
    const previousSequenceNo = options?.fromSeq ?? this.lastAppliedSeq;
    const latestSequenceNo = await this.getLatestSequenceNo();
    const batchSize = options?.batchSize ?? 2000;

    let recoveredCount = 0;

    if (latestSequenceNo > previousSequenceNo) {
      let cursorSeq = previousSequenceNo;

      while (true) {
        const conditions = [gt(marketEventsWal.sequenceNo, cursorSeq)];
        if (options?.symbol) {
          conditions.push(eq(marketEventsWal.symbolId, options.symbol));
        }

        const batch = await this.db
          .select()
          .from(marketEventsWal)
          .where(and(...conditions))
          .orderBy(asc(marketEventsWal.sequenceNo))
          .limit(batchSize);

        if (batch.length === 0) break;

        for (const row of batch) {
          const seq = Number(row.sequenceNo);
          this.applyEventToEngine(engine, {
            symbolId: row.symbolId,
            eventType: row.eventType as WalEventType,
            payload: row.payload as WalEventPayload,
            sequenceNo: seq,
          });
          cursorSeq = seq;
          recoveredCount++;
        }

        if (batch.length < batchSize) break;
      }
    }

    this.nextSequenceNo = Math.max(this.nextSequenceNo ?? 0, latestSequenceNo);
    this.lastAppliedSeq = Math.max(this.lastAppliedSeq, latestSequenceNo);

    const bookSizes: Record<string, number> = {};
    for (const [sym, book] of engine.getAllOrderBooks().entries()) {
      bookSizes[sym] = book.size;
    }

    return {
      recoveredCount,
      previousSequenceNo,
      latestSequenceNo,
      durationMs: Number((performance.now() - startTime).toFixed(2)),
      bookSizes,
    };
  }
}

export const walRecoveryService = new WalRecoveryService();
