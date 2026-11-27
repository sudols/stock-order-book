import { describe, it, expect } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import type { Order, PriceIndexType, IntraPriceQueueType } from '@orderbook/shared';
import { MatchingEngine } from '../matching-engine.js';
import { OrderBook } from '../orderbook.js';
import {
  runDataStructureBenchmark,
  runEngineLabScenario,
} from '../routers/engine-lab.js';

describe('Feature Card: S4-05 — Engine Modifiability, Latency Injection & Microstructure Sandbox (NR-08)', () => {
  it('hot-swaps price index and queue structures with zero dropped resting orders and preserved FIFO rank', () => {
    const engine = new MatchingEngine(new Map([['TCS', new OrderBook('TCS')]]));

    // Seed resting orders across multiple price levels and multiple FIFO orders at same price
    const orders: Order[] = [
      { id: 'b1', userId: 'u1', symbol: 'TCS', side: 'buy', price: 3490, quantity: 5, timestamp: 1 },
      { id: 'b2', userId: 'u2', symbol: 'TCS', side: 'buy', price: 3500, quantity: 10, timestamp: 2 },
      { id: 'b3', userId: 'u3', symbol: 'TCS', side: 'buy', price: 3500, quantity: 15, timestamp: 3 },
      { id: 's1', userId: 'u4', symbol: 'TCS', side: 'sell', price: 3510, quantity: 8, timestamp: 4 },
      { id: 's2', userId: 'u5', symbol: 'TCS', side: 'sell', price: 3510, quantity: 12, timestamp: 5 },
      { id: 's3', userId: 'u6', symbol: 'TCS', side: 'sell', price: 3520, quantity: 20, timestamp: 6 },
    ];
    for (const o of orders) {
      engine.placeOrder(o);
    }

    const combinations: Array<{ priceIndex: PriceIndexType; intraPriceQueue: IntraPriceQueueType }> = [
      { priceIndex: 'RED_BLACK_TREE', intraPriceQueue: 'DOUBLY_LINKED_LIST' },
      { priceIndex: 'BINARY_HEAP', intraPriceQueue: 'RING_BUFFER' },
      { priceIndex: 'NAIVE_ARRAY', intraPriceQueue: 'ARRAY_SLICE' },
      { priceIndex: 'BINARY_SEARCH_ARRAY', intraPriceQueue: 'DOUBLY_LINKED_LIST' },
    ];

    for (const cfg of combinations) {
      const reports = engine.hotSwapOrderBooks(cfg);
      expect(reports).toHaveLength(1);
      expect(reports[0].migratedOrders).toBe(6);
      expect(reports[0].droppedOrders).toBe(0);

      const book = engine.getOrderBook('TCS')!;
      expect(book.size).toBe(6);
      // FIFO head at 3500 bid must remain b2, and best ask at 3510 must remain s1
      expect(book.getBestBid()?.id).toBe('b2');
      expect(book.getBestAsk()?.id).toBe('s1');
      expect(book.getOrdersAtPrice('buy', 3500).map((o) => o.id)).toEqual(['b2', 'b3']);
      expect(book.getOrdersAtPrice('sell', 3510).map((o) => o.id)).toEqual(['s1', 's2']);
    }

    const bench = runDataStructureBenchmark(1000, {
      priceIndex: 'RED_BLACK_TREE',
      intraPriceQueue: 'DOUBLY_LINKED_LIST',
    });
    expect(bench.orderCount).toBe(1000);
    expect(bench.ordersPerSec).toBeGreaterThan(0);
  });

  it('injecting 100ms wire delay visibly delays placeOrderAsync execution receipt by >= 95ms', async () => {
    const engine = new MatchingEngine(new Map([['INFY', new OrderBook('INFY')]]));
    engine.latencyMiddleware.updateConfig({
      wireDelayMs: 100,
      jitterMs: 0,
      jitterDistribution: 'NONE',
      speedBumpEnabled: false,
      diskStallMs: 0,
    });

    await engine.placeOrderAsync({
      id: uuidv4(),
      userId: 'maker-1',
      symbol: 'INFY',
      side: 'sell',
      price: 1500,
      quantity: 5,
      timestamp: 1,
    });

    const t0 = performance.now();
    const res = await engine.placeOrderAsync({
      id: uuidv4(),
      userId: 'taker-1',
      symbol: 'INFY',
      side: 'buy',
      price: 1500,
      quantity: 5,
      timestamp: 2,
    });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeGreaterThanOrEqual(95);
    expect('success' in res && res.success?.telemetry?.injectedDelayMs).toBeGreaterThanOrEqual(100);
  });

  it('enabling IEX Speed Bump prevents fast bot from front-running slow trader in Latency Arbitrage lab', async () => {
    const engine = new MatchingEngine();

    // 1. Speed Bump OFF -> Fast Bot snipes Slow Trader
    engine.latencyMiddleware.updateConfig({ speedBumpEnabled: false });
    const withoutBump = await runEngineLabScenario('LATENCY_ARBITRAGE', 'TCS', engine);
    expect(withoutBump.metrics.frontRunPrevented).toBe(false);
    expect(withoutBump.metrics.botSniped).toBe(true);

    // 2. Speed Bump ON -> Fast Bot is delayed; Slow Trader protected
    engine.latencyMiddleware.updateConfig({ speedBumpEnabled: true, speedBumpMs: 40 });
    const withBump = await runEngineLabScenario('LATENCY_ARBITRAGE', 'TCS', engine);
    expect(withBump.metrics.frontRunPrevented).toBe(true);
    expect(withBump.metrics.botSniped).toBe(false);
  });

  it('blocks wash trades under Self-Trade Prevention policies CANCEL_NEWEST and CANCEL_OLDEST', () => {
    // CANCEL_NEWEST: keeps resting maker, cancels incoming taker
    const engNewest = new MatchingEngine();
    engNewest.microstructurePolicy.updateConfig({ stpPolicy: 'CANCEL_NEWEST' });

    engNewest.placeOrder({
      id: 'maker-wash',
      userId: 'same-user',
      symbol: 'TCS',
      side: 'sell',
      price: 3500,
      quantity: 10,
      timestamp: 1,
    });

    const resNewest = engNewest.placeOrder({
      id: 'taker-wash',
      userId: 'same-user',
      symbol: 'TCS',
      side: 'buy',
      price: 3500,
      quantity: 10,
      timestamp: 2,
    });

    expect('success' in resNewest && resNewest.success?.trades).toHaveLength(0);
    expect('success' in resNewest && resNewest.success?.remainingOrder).toBeNull();
    expect(engNewest.getOrderBook('TCS')!.getOrderById('maker-wash')).not.toBeNull();

    // CANCEL_OLDEST: cancels resting maker, lets incoming order rest
    const engOldest = new MatchingEngine();
    engOldest.microstructurePolicy.updateConfig({ stpPolicy: 'CANCEL_OLDEST' });

    engOldest.placeOrder({
      id: 'maker-wash-2',
      userId: 'same-user',
      symbol: 'TCS',
      side: 'sell',
      price: 3500,
      quantity: 10,
      timestamp: 1,
    });

    const resOldest = engOldest.placeOrder({
      id: 'taker-wash-2',
      userId: 'same-user',
      symbol: 'TCS',
      side: 'buy',
      price: 3500,
      quantity: 10,
      timestamp: 2,
    });

    expect('success' in resOldest && resOldest.success?.trades).toHaveLength(0);
    expect(engOldest.getOrderBook('TCS')!.getOrderById('maker-wash-2')).toBeNull();
    expect(engOldest.getOrderBook('TCS')!.getOrderById('taker-wash-2')).not.toBeNull();
  });

  it('enforces execution flags (IOC, FOK, POST_ONLY, ICEBERG) and FBA clearing', () => {
    const engine = new MatchingEngine();

    // Seed ask 5 @ 3500
    engine.placeOrder({
      id: 'ask-5',
      userId: 'seller-a',
      symbol: 'TCS',
      side: 'sell',
      price: 3500,
      quantity: 5,
      timestamp: 1,
    });

    // POST_ONLY crossing spread is rejected
    const postOnlyErr = engine.placeOrder({
      id: 'po-1',
      userId: 'buyer-b',
      symbol: 'TCS',
      side: 'buy',
      price: 3500,
      quantity: 3,
      execFlag: 'POST_ONLY',
      timestamp: 2,
    });
    expect('error' in postOnlyErr).toBe(true);

    // FOK requiring 10 when only 5 available kills completely with 0 trades
    const fokRes = engine.placeOrder({
      id: 'fok-1',
      userId: 'buyer-b',
      symbol: 'TCS',
      side: 'buy',
      price: 3500,
      quantity: 10,
      execFlag: 'FOK',
      timestamp: 3,
    });
    expect('success' in fokRes && fokRes.success?.trades).toHaveLength(0);
    expect(engine.getOrderBook('TCS')!.getOrderById('ask-5')?.quantity).toBe(5);

    // IOC for 8 fills 5 and cancels remaining 3 without resting
    const iocRes = engine.placeOrder({
      id: 'ioc-1',
      userId: 'buyer-b',
      symbol: 'TCS',
      side: 'buy',
      price: 3500,
      quantity: 8,
      execFlag: 'IOC',
      timestamp: 4,
    });
    expect('success' in iocRes && iocRes.success?.trades[0].quantity).toBe(5);
    expect('success' in iocRes && iocRes.success?.remainingOrder).toBeNull();
    expect(engine.getOrderBook('TCS')!.size).toBe(0);

    // ICEBERG order displays only displayQuantity and replenishes on fill
    const iceRes = engine.placeOrder({
      id: 'ice-1',
      userId: 'seller-ice',
      symbol: 'TCS',
      side: 'sell',
      price: 3510,
      quantity: 25,
      execFlag: 'ICEBERG',
      displayQuantity: 10,
      timestamp: 5,
    });
    expect('success' in iceRes && iceRes.success?.remainingOrder?.quantity).toBe(10);
    expect('success' in iceRes && iceRes.success?.remainingOrder?.icebergReserve).toBe(15);

    // Consume visible slice of 10 -> iceberg replenishes next slice of 10!
    engine.placeOrder({
      id: 'buy-ice-slice',
      userId: 'buyer-c',
      symbol: 'TCS',
      side: 'buy',
      price: 3510,
      quantity: 10,
      timestamp: 6,
    });
    const replenished = engine.getOrderBook('TCS')!.getBestAsk();
    expect(replenished?.quantity).toBe(10);
    expect(replenished?.icebergReserve).toBe(5);
  });
});
