import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { MatchingEngine } from '../matching-engine.js';
import {
  MarketFeedBroadcaster,
  conflatePricePoints,
} from './market-feed-broadcaster.js';

function createMockIo() {
  const emitted: Array<{ room: string; event: string; payload: any }> = [];
  const io = {
    to(room: string) {
      return {
        emit(event: string, payload: any) {
          emitted.push({ room, event, payload });
        },
      };
    },
  };
  return { io: io as any, emitted };
}

describe('MarketFeedBroadcaster (Fixed-Interval Socket Conflation)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('conflates thousands of trades inside a single window into one bounded socket frame per stream', () => {
    const engine = new MatchingEngine();
    engine.setPriceHistoryCoalesceMs(0);

    const { io, emitted } = createMockIo();
    const broadcaster = new MarketFeedBroadcaster({
      matchingEngine: engine,
      io,
      intervalMs: 250,
    });

    engine.onPriceHistoryPush = (item, symbol) => {
      broadcaster.enqueuePriceItems([item], symbol);
    };
    engine.onTradeExecuted = (trade, symbol) => {
      broadcaster.enqueueTrade(trade, symbol);
    };
    engine.onExecutionTelemetry = (telemetry, symbol) => {
      broadcaster.enqueueTelemetry(telemetry, symbol);
    };

    broadcaster.start();

    // Execute 2,000 matched trades synchronously inside <1ms (one window)
    for (let i = 1; i <= 2000; i++) {
      // Include a sharp dip at i=500 and spike at i=1500
      let price = 3500 + ((i % 20) * 0.05);
      if (i === 500) price = 3450.0;
      if (i === 1500) price = 3580.0;
      if (i === 2000) price = 3512.5;
      price = Number(price.toFixed(2));

      engine.placeOrder({
        id: uuidv4(),
        userId: 'seller-burst',
        symbol: 'TCS',
        side: 'sell',
        price,
        quantity: 1,
        timestamp: i,
      });
      engine.placeOrder({
        id: uuidv4(),
        userId: 'buyer-burst',
        symbol: 'TCS',
        side: 'buy',
        price,
        quantity: 1,
        timestamp: i,
      });
    }

    // Nothing emitted before the 250ms fixed window tick
    expect(emitted).toHaveLength(0);

    // Advance one fixed window tick
    vi.advanceTimersByTime(250);

    const bookUpdates = emitted.filter((e) => e.event === 'orderbookUpdate');
    const priceBatches = emitted.filter((e) => e.event === 'priceHistoryBatch');
    const tradeBatches = emitted.filter((e) => e.event === 'tradeBatch');
    const tickerUpdates = emitted.filter((e) => e.event === 'symbolTickerUpdate');
    const telemetryEvents = emitted.filter((e) => e.event === 'executionTelemetry');

    // Exactly 1 frame per stream instead of 2,000+ individual socket emits
    expect(bookUpdates).toHaveLength(1);
    expect(priceBatches).toHaveLength(1);
    expect(tradeBatches).toHaveLength(1);
    expect(tickerUpdates).toHaveLength(1);
    expect(telemetryEvents).toHaveLength(1);
    expect(telemetryEvents[0].room).toBe('orderbook:TCS');

    // Bounded price batch preserves extremes (3450, 3580) and true final LTP (3512.5)
    const items = priceBatches[0].payload.items as Array<{ price: number }>;
    expect(items.length).toBeLessThanOrEqual(40);
    expect(items.some((p) => p.price === 3450.0)).toBe(true);
    expect(items.some((p) => p.price === 3580.0)).toBe(true);
    expect(items[items.length - 1].price).toBe(3512.5);

    // Bounded trade batch keeps newest 25 trades with latest fill first
    expect(tradeBatches[0].payload.trades).toHaveLength(25);
    expect(tradeBatches[0].payload.trades[0].price).toBe(3512.5);
    expect(tickerUpdates[0].payload.ltp).toBe(3512.5);

    broadcaster.stop();
    engine.clearAll();
  });

  it('dynamically adjusts intervalMs within [50, 5000] and flushes buffered updates at the new cadence', () => {
    const engine = new MatchingEngine();
    const { io, emitted } = createMockIo();
    const broadcaster = new MarketFeedBroadcaster({
      matchingEngine: engine,
      io,
      intervalMs: 1000,
    });

    broadcaster.start();
    expect(broadcaster.setIntervalMs(10)).toBe(50);
    expect(broadcaster.setIntervalMs(9999)).toBe(5000);
    expect(broadcaster.setIntervalMs(100)).toBe(100);

    broadcaster.markBookDirty('TSLA');
    vi.advanceTimersByTime(99);
    expect(emitted).toHaveLength(0);

    vi.advanceTimersByTime(1);
    expect(emitted).toHaveLength(1);
    expect(emitted[0].event).toBe('orderbookUpdate');
    expect(emitted[0].payload.symbol).toBe('TSLA');

    broadcaster.stop();
  });

  it('conflatePricePoints preserves first, min, max, and last when downsampling', () => {
    const raw = Array.from({ length: 200 }, (_, i) => ({
      time: '10:00:00',
      price: i === 33 ? 90 : i === 141 ? 210 : 100 + (i % 5),
      symbol: 'TSLA',
      seq: i + 1,
    }));
    const sampled = conflatePricePoints(raw, 40);
    expect(sampled).toHaveLength(40);
    expect(sampled[0].seq).toBe(1);
    expect(sampled[sampled.length - 1].seq).toBe(200);
    expect(sampled.some((p) => p.price === 90)).toBe(true);
    expect(sampled.some((p) => p.price === 210)).toBe(true);
  });

  it('updates and clamps feed config on MatchingEngine', () => {
    const engine = new MatchingEngine();
    const updated = engine.updateMarketFeedConfig({
      broadcastIntervalMs: 500,
      chartWindowSize: 150,
    });
    expect(updated).toEqual({ broadcastIntervalMs: 500, chartWindowSize: 150 });
    expect(engine.getEngineLabConfig().feed).toEqual({
      broadcastIntervalMs: 500,
      chartWindowSize: 150,
    });
  });
});
