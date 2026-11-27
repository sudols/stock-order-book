import type { Server as SocketServer } from 'socket.io';
import type {
  ExecutionTelemetry,
  PriceHistoryItem,
  Trade,
} from '@orderbook/shared';
import type { MatchingEngine } from '../matching-engine.js';

const MIN_INTERVAL_MS = 50;
const MAX_INTERVAL_MS = 5000;
const MAX_PRICE_POINTS_PER_WINDOW = 40;
const MAX_TRADES_PER_WINDOW = 25;

/**
 * Downsamples an intra-window burst of price points to at most `maxPoints`
 * while preserving chronological order, the opening tick, the window min/max
 * extremes, and the exact closing tick (LTP).
 */
export function conflatePricePoints(
  items: PriceHistoryItem[],
  maxPoints: number = MAX_PRICE_POINTS_PER_WINDOW,
): PriceHistoryItem[] {
  if (items.length <= maxPoints) return items;

  const lastIdx = items.length - 1;
  let minIdx = 0;
  let maxIdx = 0;
  for (let i = 1; i < items.length; i++) {
    if (items[i].price < items[minIdx].price) minIdx = i;
    if (items[i].price > items[maxIdx].price) maxIdx = i;
  }

  const keepIndices = new Set<number>([0, minIdx, maxIdx, lastIdx]);
  const stride = (items.length - 1) / Math.max(1, maxPoints - 1);
  for (let k = 1; k < maxPoints - 1 && keepIndices.size < maxPoints; k++) {
    keepIndices.add(Math.round(k * stride));
  }

  return Array.from(keepIndices)
    .sort((a, b) => a - b)
    .map((idx) => items[idx]);
}

/**
 * Fixed-interval WebSocket market-data conflation broadcaster.
 *
 * Buffers high-frequency order book mutations, executed trades, price ticks,
 * and execution telemetry in memory and flushes at most one bounded snapshot
 * frame per active symbol every `intervalMs` window. This prevents thousands of
 * orders per second from flooding Socket.io or freezing the React UI.
 */
export class MarketFeedBroadcaster {
  private readonly matchingEngine: MatchingEngine;
  private readonly io: SocketServer;
  private intervalMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;

  private dirtyBooks = new Set<string>();
  private dirtyTickers = new Set<string>();
  private pendingTrades = new Map<string, Trade[]>();
  private pendingPriceItems = new Map<string, PriceHistoryItem[]>();
  private pendingTelemetry = new Map<string, ExecutionTelemetry>();

  constructor(deps: {
    matchingEngine: MatchingEngine;
    io: SocketServer;
    intervalMs?: number;
  }) {
    this.matchingEngine = deps.matchingEngine;
    this.io = deps.io;
    this.intervalMs = this.clampInterval(deps.intervalMs ?? 250);
  }

  private clampInterval(ms: number): number {
    if (!Number.isFinite(ms)) return 250;
    return Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, Math.round(ms)));
  }

  public getIntervalMs(): number {
    return this.intervalMs;
  }

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.flush();
    }, this.intervalMs);
    this.timer.unref?.();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public setIntervalMs(ms: number): number {
    const next = this.clampInterval(ms);
    if (next === this.intervalMs && this.timer) return this.intervalMs;
    this.intervalMs = next;
    if (this.timer) {
      this.stop();
      this.start();
    }
    return this.intervalMs;
  }

  public markBookDirty(symbol: string = 'TCS'): void {
    this.dirtyBooks.add(symbol);
  }

  public enqueuePriceItems(items: PriceHistoryItem[], symbol: string): void {
    if (items.length === 0) return;
    let buf = this.pendingPriceItems.get(symbol);
    if (!buf) {
      buf = [];
      this.pendingPriceItems.set(symbol, buf);
    }
    for (const item of items) {
      buf.push(item.symbol ? item : { ...item, symbol });
    }
    // Keep intra-window buffer bounded even under extreme >10k/tick bursts
    if (buf.length > 400) {
      const compacted = conflatePricePoints(buf, MAX_PRICE_POINTS_PER_WINDOW);
      this.pendingPriceItems.set(symbol, compacted);
    }
    this.dirtyBooks.add(symbol);
  }

  public enqueueTrade(trade: Trade, symbol: string): void {
    const tagged = trade.symbol ? trade : { ...trade, symbol };
    const existing = this.pendingTrades.get(symbol) ?? [];
    // Maintain newest-first bounded list per window
    const updated = [tagged, ...existing].slice(0, MAX_TRADES_PER_WINDOW);
    this.pendingTrades.set(symbol, updated);
    this.dirtyTickers.add(symbol);
    this.dirtyBooks.add(symbol);
  }

  public enqueueTelemetry(telemetry: ExecutionTelemetry, symbol: string): void {
    this.pendingTelemetry.set(symbol, { ...telemetry, symbol });
  }

  public flush(): void {
    const now = Date.now();

    if (this.dirtyBooks.size > 0) {
      for (const symbol of this.dirtyBooks) {
        const book = this.matchingEngine.getOrderBook(symbol);
        if (!book) continue;
        this.io.to(`orderbook:${symbol}`).emit('orderbookUpdate', {
          symbol,
          bids: book.getTop10Bids(),
          asks: book.getTop10Asks(),
          obi: book.getOrderBookImbalance(5),
          timestamp: now,
        });
      }
      this.dirtyBooks.clear();
    }

    if (this.pendingPriceItems.size > 0) {
      for (const [symbol, rawItems] of this.pendingPriceItems.entries()) {
        if (rawItems.length === 0) continue;
        const items = conflatePricePoints(rawItems, MAX_PRICE_POINTS_PER_WINDOW);
        this.io.to(`priceHistory:${symbol}`).emit('priceHistoryBatch', {
          symbol,
          items,
        });
      }
      this.pendingPriceItems.clear();
    }

    if (this.pendingTrades.size > 0) {
      for (const [symbol, trades] of this.pendingTrades.entries()) {
        if (trades.length === 0) continue;
        this.io.to(`trades:${symbol}`).emit('tradeBatch', {
          symbol,
          trades,
        });
      }
      this.pendingTrades.clear();
    }

    if (this.dirtyTickers.size > 0) {
      for (const symbol of this.dirtyTickers) {
        this.io
          .to('tickers')
          .emit('symbolTickerUpdate', this.matchingEngine.getSymbolTicker(symbol));
      }
      this.dirtyTickers.clear();
    }

    if (this.pendingTelemetry.size > 0) {
      for (const [symbol, telemetry] of this.pendingTelemetry.entries()) {
        this.io.to(`orderbook:${symbol}`).emit('executionTelemetry', {
          ...telemetry,
          symbol,
          serverBroadcastTimestamp: now,
        });
      }
      this.pendingTelemetry.clear();
    }
  }
}
