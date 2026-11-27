import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MatchingEngine } from './matching-engine';
import { OrderBook } from './orderbook';
import { OrderBook as NaiveOrderBook } from './orderbook-naive';
import { OrderBook as OptimizedOrderBook } from './orderbook-optimized';
import { PortfolioManager } from './portfolio-manager';
import type { Order } from '@orderbook/shared';
import { v4 as uuidv4 } from 'uuid';

// Test all 3 OrderBook variants to ensure identical behavior
const VARIANTS = [
    { name: 'Baseline', OrderBook },
    { name: 'Naive', OrderBook: NaiveOrderBook },
    { name: 'Optimized', OrderBook: OptimizedOrderBook },
];

VARIANTS.forEach(({ name, OrderBook: OrderBookClass }) => {
    describe(`MatchingEngine with ${name} OrderBook`, () => {
        let orderBook: any;
        let portfolioManager: PortfolioManager;
        let engine: MatchingEngine;

        const USER_A = 'user-a';
        const USER_B = 'user-b';

        beforeEach(() => {
            orderBook = new OrderBookClass();
            portfolioManager = new PortfolioManager();
            engine = new MatchingEngine(orderBook, portfolioManager);
            portfolioManager.initializeUser(USER_A);
            portfolioManager.initializeUser(USER_B);
        });

        function createOrder(
            userId: string,
            side: 'buy' | 'sell',
            price: number,
            quantity: number,
        ): Order {
            return {
                id: uuidv4(),
                userId,
                side,
                price,
                quantity,
                timestamp: Date.now(),
            };
        }

        it('should execute a perfect match trade', () => {
            const order = createOrder(USER_A, 'buy', 100, 10);
            engine.placeOrder(order);
            
            const result = engine.placeOrder(createOrder(USER_B, 'sell', 100, 10));
            
            expect(result.success?.trades).toHaveLength(1);
            expect(result.success?.trades[0].price).toBe(100);
            expect(orderBook.size).toBe(0);

            const pA = portfolioManager.getPortfolio(USER_A);
            expect(pA?.usd).toBe(9000); // 10000 - 1000
        });

        it('should handle partial fills', () => {
            engine.placeOrder(createOrder(USER_A, 'buy', 100, 10));
            const result = engine.placeOrder(createOrder(USER_B, 'sell', 100, 4));

            expect(result.success?.trades[0].quantity).toBe(4);
            expect(orderBook.getBestBid()?.quantity).toBe(6);
        });

        it('should handle multi-level fills', () => {
            engine.placeOrder(createOrder(USER_B, 'sell', 99, 5));
            engine.placeOrder(createOrder(USER_B, 'sell', 100, 5));

            const result = engine.placeOrder(createOrder(USER_A, 'buy', 100, 8));
            
            expect(result.success?.trades).toHaveLength(2);
            expect(result.success?.trades[0].price).toBe(99); 
            expect(result.success?.trades[1].price).toBe(100);
        });

        it('should reject insufficient funds', () => {
            const result = engine.placeOrder(createOrder(USER_A, 'buy', 100, 1000));
            expect(result.error).toBe('Insufficient funds');
        });

        it('should reject invalid inputs', () => {
            expect(engine.placeOrder(createOrder(USER_A, 'buy', -100, 10)).error).toBeDefined();
        });

        it('should support cancellations', () => {
            const order = createOrder(USER_A, 'buy', 100, 10);
            engine.placeOrder(order);
            expect(orderBook.size).toBe(1);
            
            engine.cancelOrder(order.id, USER_A);
            expect(orderBook.size).toBe(0);
        });

        it('should maintain FIFO order at same price level', () => {
            const order1 = createOrder(USER_A, 'sell', 100, 5);
            const order2 = createOrder(USER_B, 'sell', 100, 5);
            
            engine.placeOrder(order1);
            engine.placeOrder(order2);

            const bestAsk = orderBook.getBestAsk();
            expect(bestAsk?.id).toBe(order1.id); // First in, first out
        });

        it('should handle complex multi-price scenarios', () => {
            // Build a book with multiple price levels
            engine.placeOrder(createOrder(USER_B, 'sell', 98, 3));
            engine.placeOrder(createOrder(USER_B, 'sell', 99, 2));
            engine.placeOrder(createOrder(USER_B, 'sell', 100, 4));
            engine.placeOrder(createOrder(USER_B, 'sell', 101, 1));

            // Sweep through multiple levels
            const result = engine.placeOrder(createOrder(USER_A, 'buy', 100, 7));

            expect(result.success?.trades).toHaveLength(3);
            expect(result.success?.trades[0].price).toBe(98);
            expect(result.success?.trades[1].price).toBe(99);
            expect(result.success?.trades[2].price).toBe(100);
            expect(result.success?.trades[2].quantity).toBe(2); // Partial fill

            // Check remaining book state
            expect(orderBook.getBestAsk()?.price).toBe(100);
            expect(orderBook.getBestAsk()?.quantity).toBe(2);
        });
    });
});

describe('Multi-Symbol Architecture & Market Parameters (FR-04 / S2-04)', () => {
    let engine: MatchingEngine;
    let pm: PortfolioManager;

    const ALICE = 'user-alice';
    const BOB = 'user-bob';

    beforeEach(() => {
        pm = new PortfolioManager();
        // MatchingEngine with default 4 core symbols: TCS, INFY, RELIANCE, HDFCBANK
        engine = new MatchingEngine(undefined, pm);
        pm.initializeUser(ALICE);
        pm.initializeUser(BOB);
        // Deposit sufficient funds for Indian equity price ranges
        pm.deposit(ALICE, { usd: 1_000_000, stocks: 500 });
        pm.deposit(BOB, { usd: 1_000_000, stocks: 500 });
    });

    it('can concurrently submit and match orders for TCS and INFY without state crosstalk', () => {
        const tcsBook = engine.getOrderBook('TCS')!;
        const infyBook = engine.getOrderBook('INFY')!;

        expect(tcsBook).toBeDefined();
        expect(infyBook).toBeDefined();

        // 1. Place resting sell orders:
        // TCS base price 3500: sell 10 shares @ ₹3,500.00
        const tcsSell: Order = {
            id: uuidv4(),
            userId: BOB,
            symbol: 'TCS',
            side: 'sell',
            price: 3500.00,
            quantity: 10,
            timestamp: Date.now(),
        };
        const tcsSellRes = engine.placeOrder(tcsSell);
        expect(tcsSellRes.success).toBeDefined();
        expect(tcsBook.size).toBe(1);
        expect(infyBook.size).toBe(0);

        // INFY base price 1500: sell 10 shares @ ₹1,500.00
        const infySell: Order = {
            id: uuidv4(),
            userId: BOB,
            symbol: 'INFY',
            side: 'sell',
            price: 1500.00,
            quantity: 10,
            timestamp: Date.now(),
        };
        const infySellRes = engine.placeOrder(infySell);
        expect(infySellRes.success).toBeDefined();
        expect(tcsBook.size).toBe(1);
        expect(infyBook.size).toBe(1);

        // 2. Aggressive buy order on TCS: buy 4 shares @ ₹3,500.00
        const tcsBuy: Order = {
            id: uuidv4(),
            userId: ALICE,
            symbol: 'TCS',
            side: 'buy',
            price: 3500.00,
            quantity: 4,
            timestamp: Date.now(),
        };
        const tcsMatchRes = engine.placeOrder(tcsBuy);
        expect(tcsMatchRes.success?.trades).toHaveLength(1);
        expect(tcsMatchRes.success?.trades[0].symbol).toBe('TCS');
        expect(tcsMatchRes.success?.trades[0].price).toBe(3500.00);
        expect(tcsMatchRes.success?.trades[0].quantity).toBe(4);

        // State verification: TCS book now has 6 resting shares; INFY book is completely untouched (10 shares)
        expect(tcsBook.getBestAsk()?.quantity).toBe(6);
        expect(infyBook.getBestAsk()?.quantity).toBe(10);
        expect(infyBook.getBestAsk()?.price).toBe(1500.00);

        // 3. Aggressive buy order on INFY: buy 10 shares @ ₹1,500.00
        const infyBuy: Order = {
            id: uuidv4(),
            userId: ALICE,
            symbol: 'INFY',
            side: 'buy',
            price: 1500.00,
            quantity: 10,
            timestamp: Date.now(),
        };
        const infyMatchRes = engine.placeOrder(infyBuy);
        expect(infyMatchRes.success?.trades).toHaveLength(1);
        expect(infyMatchRes.success?.trades[0].symbol).toBe('INFY');
        expect(infyMatchRes.success?.trades[0].price).toBe(1500.00);
        expect(infyMatchRes.success?.trades[0].quantity).toBe(10);

        // INFY book is now completely clear; TCS book still has its 6 resting shares
        expect(infyBook.size).toBe(0);
        expect(tcsBook.size).toBe(1);
        expect(tcsBook.getBestAsk()?.quantity).toBe(6);
    });

    it('rejects an order for ₹1,400.03 for invalid tick size (must be ₹1,400.05)', () => {
        const order: Order = {
            id: uuidv4(),
            userId: ALICE,
            symbol: 'INFY',
            side: 'buy',
            price: 1400.03, // Invalid tick: not a multiple of 0.05
            quantity: 5,
            timestamp: Date.now(),
        };

        const result = engine.placeOrder(order);
        expect(result.error).toBeDefined();
        expect(result.error).toMatch(/Invalid tick size.*1400\.03.*0\.05/i);

        // Conforming tick size ₹1,400.05 succeeds
        const validOrder: Order = {
            ...order,
            id: uuidv4(),
            price: 1400.05,
        };
        const validResult = engine.placeOrder(validOrder);
        expect(validResult.success).toBeDefined();
    });

    it('rejects an order placed outside the ±10% circuit band with an explanatory message', () => {
        // INFY base price is 1500.00 -> ±10% circuit band is [1350.00, 1650.00]
        
        // 1. Price above upper limit (+10%): ₹1,700.00
        const orderHigh: Order = {
            id: uuidv4(),
            userId: ALICE,
            symbol: 'INFY',
            side: 'buy',
            price: 1700.00,
            quantity: 1,
            timestamp: Date.now(),
        };
        const resHigh = engine.placeOrder(orderHigh);
        expect(resHigh.error).toBeDefined();
        expect(resHigh.error).toContain('outside the ±10% circuit band [₹1350.00, ₹1650.00] for INFY');

        // 2. Price below lower limit (-10%): ₹1,300.00
        const orderLow: Order = {
            id: uuidv4(),
            userId: ALICE,
            symbol: 'INFY',
            side: 'buy',
            price: 1300.00,
            quantity: 1,
            timestamp: Date.now(),
        };
        const resLow = engine.placeOrder(orderLow);
        expect(resLow.error).toBeDefined();
        expect(resLow.error).toContain('outside the ±10% circuit band [₹1350.00, ₹1650.00] for INFY');

        // 3. Orders exactly on the boundary: ₹1,350.00 and ₹1,650.00 must be accepted
        const orderBoundaryLower: Order = {
            id: uuidv4(),
            userId: ALICE,
            symbol: 'INFY',
            side: 'buy',
            price: 1350.00,
            quantity: 1,
            timestamp: Date.now(),
        };
        expect(engine.placeOrder(orderBoundaryLower).success).toBeDefined();

        const orderBoundaryUpper: Order = {
            id: uuidv4(),
            userId: BOB,
            symbol: 'INFY',
            side: 'sell',
            price: 1650.00,
            quantity: 1,
            timestamp: Date.now(),
        };
        expect(engine.placeOrder(orderBoundaryUpper).success).toBeDefined();

        // 4. Test TCS base price ₹3,500.00 -> band is [₹3150.00, ₹3850.00]
        const tcsHigh: Order = {
            id: uuidv4(),
            userId: ALICE,
            symbol: 'TCS',
            side: 'buy',
            price: 3900.00,
            quantity: 1,
            timestamp: Date.now(),
        };
        const resTcsHigh = engine.placeOrder(tcsHigh);
        expect(resTcsHigh.error).toBeDefined();
        expect(resTcsHigh.error).toContain('outside the ±10% circuit band [₹3150.00, ₹3850.00] for TCS');
    });

    it('rejects orders for halted symbols', () => {
        engine.setMarketParams('RELIANCE', {
            symbol: 'RELIANCE',
            tickSize: 0.05,
            lotSize: 1,
            basePrice: 2500.00,
            circuitLimitPct: 10.0,
            isHalted: true,
        });

        const order: Order = {
            id: uuidv4(),
            userId: ALICE,
            symbol: 'RELIANCE',
            side: 'buy',
            price: 2500.00,
            quantity: 1,
            timestamp: Date.now(),
        };

        const res = engine.placeOrder(order);
        expect(res.error).toBe('Trading is halted for symbol RELIANCE');
    });

    it('validates standard lot sizes', () => {
        engine.setMarketParams('HDFCBANK', {
            symbol: 'HDFCBANK',
            tickSize: 0.05,
            lotSize: 5, // custom lot size of 5 shares
            basePrice: 1600.00,
            circuitLimitPct: 10.0,
            isHalted: false,
        });

        const invalidOrder: Order = {
            id: uuidv4(),
            userId: ALICE,
            symbol: 'HDFCBANK',
            side: 'buy',
            price: 1600.00,
            quantity: 7, // not a multiple of 5
            timestamp: Date.now(),
        };

        const res = engine.placeOrder(invalidOrder);
        expect(res.error).toMatch(/Invalid lot size.*quantity 7 must be a multiple of lot size 5/i);

        const validOrder: Order = {
            ...invalidOrder,
            id: uuidv4(),
            quantity: 10,
        };
        expect(engine.placeOrder(validOrder).success).toBeDefined();
    });

    it('supports symbol-specific order cancellations', () => {
        const order: Order = {
            id: uuidv4(),
            userId: ALICE,
            symbol: 'TCS',
            side: 'buy',
            price: 3500.00,
            quantity: 5,
            timestamp: Date.now(),
        };

        engine.placeOrder(order);
        expect(engine.getOrderBook('TCS')?.size).toBe(1);

        // Cancel with explicit symbol
        const cancelRes = engine.cancelOrder(order.id, ALICE, 'TCS');
        expect(cancelRes.success).toBeDefined();
        expect(engine.getOrderBook('TCS')?.size).toBe(0);
    });

    it('tracks price history per symbol independently', () => {
        // Trade in TCS
        engine.placeOrder({
            id: uuidv4(),
            userId: BOB,
            symbol: 'TCS',
            side: 'sell',
            price: 3500.00,
            quantity: 2,
            timestamp: Date.now(),
        });
        engine.placeOrder({
            id: uuidv4(),
            userId: ALICE,
            symbol: 'TCS',
            side: 'buy',
            price: 3500.00,
            quantity: 2,
            timestamp: Date.now(),
        });

        // Trade in INFY
        engine.placeOrder({
            id: uuidv4(),
            userId: BOB,
            symbol: 'INFY',
            side: 'sell',
            price: 1520.00,
            quantity: 5,
            timestamp: Date.now(),
        });
        engine.placeOrder({
            id: uuidv4(),
            userId: ALICE,
            symbol: 'INFY',
            side: 'buy',
            price: 1520.00,
            quantity: 5,
            timestamp: Date.now(),
        });

        const tcsHistory = engine.getPriceHistory('TCS');
        const infyHistory = engine.getPriceHistory('INFY');

        expect(tcsHistory.length).toBeGreaterThan(0);
        expect(tcsHistory[0].price).toBe(3500.00);

        expect(infyHistory.length).toBeGreaterThan(0);
        expect(infyHistory[0].price).toBe(1520.00);
    });
});

describe('Execution Trace & Collision Tree (S3-02 / NR-01)', () => {
    let engine: MatchingEngine;

    beforeEach(() => {
        engine = new MatchingEngine();
    });

    it('builds a multi-tier, multi-FIFO collision tree with exact VWAP and slippage on a market sweep', () => {
        const now = Date.now();
        // Tier 1 ($197.00): two resting ask orders (FIFO #1 and #2)
        const ask1: Order = {
            id: 'ask-tier1-fifo1',
            userId: 'mock-market-maker-bot',
            symbol: 'TSLA',
            side: 'sell',
            price: 197.00,
            quantity: 4,
            timestamp: now,
        };
        const ask2: Order = {
            id: 'ask-tier1-fifo2',
            userId: 'alice-trader-1234',
            symbol: 'TSLA',
            side: 'sell',
            price: 197.00,
            quantity: 6,
            timestamp: now + 1,
        };
        // Tier 2 ($199.00): one resting ask order (partially filled)
        const ask3: Order = {
            id: 'ask-tier2-fifo1',
            userId: 'sim-liquidity-bot',
            symbol: 'TSLA',
            side: 'sell',
            price: 199.00,
            quantity: 10,
            timestamp: now + 2,
        };

        engine.placeOrder(ask1);
        engine.placeOrder(ask2);
        engine.placeOrder(ask3);

        // Taker sweeps 15 shares via MARKET buy: 4 @ 197 + 6 @ 197 + 5 @ 199
        const takerBuy: Order = {
            id: 'taker-buy-sweep',
            userId: 'taker-user-99',
            symbol: 'TSLA',
            side: 'buy',
            price: 0,
            quantity: 15,
            orderType: 'MARKET',
            timestamp: now + 3,
        };

        const res = engine.placeOrder(takerBuy);
        expect(res.error).toBeUndefined();
        expect(res.success).toBeDefined();

        const trace = res.success!.executionTrace;
        expect(trace).toBeDefined();
        expect(trace!.symbol).toBe('TSLA');
        expect(trace!.takerOrderId).toBe('taker-buy-sweep');
        expect(trace!.takerSide).toBe('buy');
        expect(trace!.takerOrderType).toBe('MARKET');
        expect(trace!.requestedQuantity).toBe(15);
        expect(trace!.filledQuantity).toBe(15);
        expect(trace!.remainingQuantity).toBe(0);
        expect(trace!.bestPrice).toBe(197.00);

        // Exact math: (4*197 + 6*197 + 5*199) / 15 = (788 + 1182 + 995) / 15 = 2965 / 15 = 197.6667
        const expectedTotalValue = 4 * 197.00 + 6 * 197.00 + 5 * 199.00;
        const expectedVwap = Number((expectedTotalValue / 15).toFixed(4));
        const expectedSlippage = Number(Math.abs(expectedVwap - 197.00).toFixed(4));
        const expectedSlippagePct = Number(((expectedSlippage / 197.00) * 100).toFixed(4));

        expect(trace!.totalValue).toBe(expectedTotalValue);
        expect(trace!.vwap).toBe(expectedVwap);
        expect(trace!.slippage).toBe(expectedSlippage);
        expect(trace!.slippagePct).toBe(expectedSlippagePct);

        // Verify Collision Tiers & FIFO Queue Ranks
        expect(trace!.tiers).toHaveLength(2);
        expect(trace!.nodes).toHaveLength(3);

        const tier1 = trace!.tiers[0];
        expect(tier1.tierIndex).toBe(1);
        expect(tier1.price).toBe(197.00);
        expect(tier1.totalQuantity).toBe(10);
        expect(tier1.tierSubtotal).toBe(1970);
        expect(tier1.makers).toHaveLength(2);

        expect(tier1.makers[0]).toMatchObject({
            makerOrderId: 'ask-tier1-fifo1',
            makerAlias: 'Market Maker',
            queueRank: 1,
            tierIndex: 1,
            filledQuantity: 4,
            makerRemainingAfter: 0,
            subtotal: 788,
        });

        expect(tier1.makers[1]).toMatchObject({
            makerOrderId: 'ask-tier1-fifo2',
            makerAlias: 'User alice-tr',
            queueRank: 2,
            tierIndex: 1,
            filledQuantity: 6,
            makerRemainingAfter: 0,
            subtotal: 1182,
        });

        const tier2 = trace!.tiers[1];
        expect(tier2.tierIndex).toBe(2);
        expect(tier2.price).toBe(199.00);
        expect(tier2.totalQuantity).toBe(5);
        expect(tier2.tierSubtotal).toBe(995);
        expect(tier2.makers).toHaveLength(1);
        expect(tier2.makers[0]).toMatchObject({
            makerOrderId: 'ask-tier2-fifo1',
            makerAlias: 'Market Maker',
            queueRank: 1,
            tierIndex: 2,
            filledQuantity: 5,
            makerRemainingAfter: 5, // Partial fill: 10 - 5 = 5 remaining
            subtotal: 995,
        });
    });

    it('produces an executionTrace on placeOrderAsync sell sweep with partial rest and omits trace when no trades occur', async () => {
        const now = Date.now();
        // Resting bids at $200.00 and $198.00
        await engine.placeOrderAsync({
            id: 'bid-tier1',
            userId: 'buyer-1',
            symbol: 'TSLA',
            side: 'buy',
            price: 200.00,
            quantity: 3,
            timestamp: now,
        });
        const restOnlyRes = await engine.placeOrderAsync({
            id: 'bid-tier2',
            userId: 'buyer-2',
            symbol: 'TSLA',
            side: 'buy',
            price: 198.00,
            quantity: 5,
            timestamp: now + 1,
        });

        // No trades occurred for resting bids -> executionTrace omitted
        expect(restOnlyRes.success!.trades).toHaveLength(0);
        expect(restOnlyRes.success!.executionTrace).toBeUndefined();

        // Limit sell at $198.00 for 10 shares: fills 3 @ 200 + 5 @ 198, rests 2 @ 198
        const sellRes = await engine.placeOrderAsync({
            id: 'taker-sell-limit',
            userId: 'seller-99',
            symbol: 'TSLA',
            side: 'sell',
            price: 198.00,
            quantity: 10,
            orderType: 'LIMIT',
            timestamp: now + 2,
        });

        expect(sellRes.error).toBeUndefined();
        expect(sellRes.success!.trades).toHaveLength(2);
        expect(sellRes.success!.remainingOrder?.quantity).toBe(2);

        const trace = sellRes.success!.executionTrace;
        expect(trace).toBeDefined();
        expect(trace!.takerSide).toBe('sell');
        expect(trace!.takerOrderType).toBe('LIMIT');
        expect(trace!.requestedQuantity).toBe(10);
        expect(trace!.filledQuantity).toBe(8);
        expect(trace!.remainingQuantity).toBe(2);
        expect(trace!.bestPrice).toBe(200.00);
        // (3*200 + 5*198) / 8 = (600 + 990) / 8 = 1590 / 8 = 198.75
        expect(trace!.totalValue).toBe(1590);
        expect(trace!.vwap).toBe(198.75);
        expect(trace!.slippage).toBe(1.25);
        expect(trace!.tiers).toHaveLength(2);
        expect(trace!.tiers[0].price).toBe(200.00);
        expect(trace!.tiers[1].price).toBe(198.00);
    });
});

describe('S3-03 Order Book Imbalance (OBI)', () => {
    let book: OrderBook;

    beforeEach(() => {
        book = new OrderBook('TSLA');
    });

    it('returns 0 OBI and zero volumes for an empty order book', () => {
        const metrics = book.getOrderBookImbalance(5);
        expect(metrics.symbol).toBe('TSLA');
        expect(metrics.obi).toBe(0);
        expect(metrics.bidVolumeTop5).toBe(0);
        expect(metrics.askVolumeTop5).toBe(0);
        expect(metrics.levelsUsed).toBe(5);
    });

    it('returns 0 OBI when bid and ask top-5 volumes are equal', () => {
        book.addOrder({ id: 'b1', userId: 'u1', symbol: 'TSLA', side: 'buy', price: 196.00, quantity: 25, timestamp: 1 });
        book.addOrder({ id: 'b2', userId: 'u2', symbol: 'TSLA', side: 'buy', price: 195.00, quantity: 25, timestamp: 2 });
        book.addOrder({ id: 'a1', userId: 'u3', symbol: 'TSLA', side: 'sell', price: 198.00, quantity: 30, timestamp: 3 });
        book.addOrder({ id: 'a2', userId: 'u4', symbol: 'TSLA', side: 'sell', price: 199.00, quantity: 20, timestamp: 4 });

        const metrics = book.getOrderBookImbalance(5);
        expect(metrics.bidVolumeTop5).toBe(50);
        expect(metrics.askVolumeTop5).toBe(50);
        expect(metrics.obi).toBe(0);
    });

    it('pushes OBI > 0.5 during a heavy bid burst matching (V_bid - V_ask) / (V_bid + V_ask)', () => {
        // Bids: 100 + 60 + 40 = 200
        book.addOrder({ id: 'b1', userId: 'u1', symbol: 'TSLA', side: 'buy', price: 196.50, quantity: 100, timestamp: 1 });
        book.addOrder({ id: 'b2', userId: 'u2', symbol: 'TSLA', side: 'buy', price: 196.00, quantity: 60, timestamp: 2 });
        book.addOrder({ id: 'b3', userId: 'u3', symbol: 'TSLA', side: 'buy', price: 195.50, quantity: 40, timestamp: 3 });
        // Asks: 30 + 20 = 50
        book.addOrder({ id: 'a1', userId: 'u4', symbol: 'TSLA', side: 'sell', price: 197.50, quantity: 30, timestamp: 4 });
        book.addOrder({ id: 'a2', userId: 'u5', symbol: 'TSLA', side: 'sell', price: 198.00, quantity: 20, timestamp: 5 });

        const metrics = book.getOrderBookImbalance(5);
        // (200 - 50) / (200 + 50) = 150 / 250 = 0.6
        expect(metrics.bidVolumeTop5).toBe(200);
        expect(metrics.askVolumeTop5).toBe(50);
        expect(metrics.obi).toBe(0.6);
        expect(metrics.obi).toBeGreaterThan(0.5);
    });

    it('drives OBI < -0.5 during a heavy ask burst', () => {
        // Bids: 20
        book.addOrder({ id: 'b1', userId: 'u1', symbol: 'TSLA', side: 'buy', price: 196.00, quantity: 20, timestamp: 1 });
        // Asks: 120 + 60 = 180
        book.addOrder({ id: 'a1', userId: 'u2', symbol: 'TSLA', side: 'sell', price: 197.50, quantity: 120, timestamp: 2 });
        book.addOrder({ id: 'a2', userId: 'u3', symbol: 'TSLA', side: 'sell', price: 198.00, quantity: 60, timestamp: 3 });

        const metrics = book.getOrderBookImbalance(5);
        // (20 - 180) / (20 + 180) = -160 / 200 = -0.8
        expect(metrics.bidVolumeTop5).toBe(20);
        expect(metrics.askVolumeTop5).toBe(180);
        expect(metrics.obi).toBe(-0.8);
        expect(metrics.obi).toBeLessThan(-0.5);
    });

    it('excludes depth tiers beyond the top 5 distinct price levels', () => {
        // 6 distinct bid levels: top 5 have 10 each (sum = 50), 6th deeper level has 1000
        for (let i = 0; i < 5; i++) {
            book.addOrder({
                id: `b-top-${i}`,
                userId: 'u1',
                symbol: 'TSLA',
                side: 'buy',
                price: 196 - i,
                quantity: 10,
                timestamp: i + 1,
            });
        }
        book.addOrder({
            id: 'b-deep-6',
            userId: 'u1',
            symbol: 'TSLA',
            side: 'buy',
            price: 190,
            quantity: 1000,
            timestamp: 10,
        });

        // 6 distinct ask levels: top 5 have 10 each (sum = 50), 6th deeper level has 500
        for (let i = 0; i < 5; i++) {
            book.addOrder({
                id: `a-top-${i}`,
                userId: 'u2',
                symbol: 'TSLA',
                side: 'sell',
                price: 198 + i,
                quantity: 10,
                timestamp: 20 + i,
            });
        }
        book.addOrder({
            id: 'a-deep-6',
            userId: 'u2',
            symbol: 'TSLA',
            side: 'sell',
            price: 210,
            quantity: 500,
            timestamp: 30,
        });

        const metrics = book.getOrderBookImbalance(5);
        expect(metrics.bidVolumeTop5).toBe(50);
        expect(metrics.askVolumeTop5).toBe(50);
        expect(metrics.obi).toBe(0);
    });
});

describe('Multi-Symbol Recent Trades & Tickers (FR-04 / S3-04)', () => {
    it('tracks recent trades, LTP, and ticker deltas independently per symbol with zero cross-symbol bleed', () => {
        const engine = new MatchingEngine();
        const executedHooks: Array<{ symbol: string; price: number; qty: number }> = [];
        engine.onTradeExecuted = (trade, symbol) => {
            executedHooks.push({ symbol, price: trade.price, qty: trade.quantity });
        };

        // Initial tickers before any trades
        const initialTickers = engine.getAllSymbolTickers();
        expect(initialTickers['TCS'].ltp).toBeNull();
        expect(initialTickers['TCS'].basePrice).toBe(3500);
        expect(initialTickers['TCS'].lowerBand).toBe(3150);
        expect(initialTickers['TCS'].upperBand).toBe(3850);
        expect(initialTickers['TCS'].change).toBe(0);
        expect(initialTickers['TCS'].changePct).toBe(0);

        expect(initialTickers['INFY'].ltp).toBeNull();
        expect(initialTickers['INFY'].lowerBand).toBe(1350);
        expect(initialTickers['INFY'].upperBand).toBe(1650);

        // Execute a trade on TCS at 3535.00 (+1.00% over 3500 basePrice)
        engine.placeOrder({
            id: uuidv4(),
            userId: 'seller-tcs',
            symbol: 'TCS',
            side: 'sell',
            price: 3535,
            quantity: 4,
            timestamp: Date.now(),
        });
        engine.placeOrder({
            id: uuidv4(),
            userId: 'buyer-tcs',
            symbol: 'TCS',
            side: 'buy',
            price: 3535,
            quantity: 4,
            timestamp: Date.now(),
        });

        // Execute a trade on INFY at 1485.00 (-1.00% below 1500 basePrice)
        engine.placeOrder({
            id: uuidv4(),
            userId: 'seller-infy',
            symbol: 'INFY',
            side: 'sell',
            price: 1485,
            quantity: 3,
            timestamp: Date.now(),
        });
        engine.placeOrder({
            id: uuidv4(),
            userId: 'buyer-infy',
            symbol: 'INFY',
            side: 'buy',
            price: 1485,
            quantity: 3,
            timestamp: Date.now(),
        });

        // Verify per-symbol isolation in recentTrades
        const tcsTrades = engine.getRecentTrades('TCS');
        const infyTrades = engine.getRecentTrades('INFY');
        const relianceTrades = engine.getRecentTrades('RELIANCE');

        expect(tcsTrades).toHaveLength(1);
        expect(tcsTrades[0].symbol).toBe('TCS');
        expect(tcsTrades[0].price).toBe(3535);
        expect(tcsTrades[0].quantity).toBe(4);

        expect(infyTrades).toHaveLength(1);
        expect(infyTrades[0].symbol).toBe('INFY');
        expect(infyTrades[0].price).toBe(1485);
        expect(infyTrades[0].quantity).toBe(3);

        expect(relianceTrades).toHaveLength(0);

        // Verify LTP and Ticker calculations
        expect(engine.getLastTradedPrice('TCS')).toBe(3535);
        expect(engine.getLastTradedPrice('INFY')).toBe(1485);
        expect(engine.getLastTradedPrice('RELIANCE')).toBeNull();

        const updatedTickers = engine.getAllSymbolTickers();
        expect(updatedTickers['TCS'].ltp).toBe(3535);
        expect(updatedTickers['TCS'].change).toBe(35);
        expect(updatedTickers['TCS'].changePct).toBe(1);

        expect(updatedTickers['INFY'].ltp).toBe(1485);
        expect(updatedTickers['INFY'].change).toBe(-15);
        expect(updatedTickers['INFY'].changePct).toBe(-1);

        expect(updatedTickers['HDFCBANK'].ltp).toBeNull();
        expect(executedHooks).toEqual([
            { symbol: 'TCS', price: 3535, qty: 4 },
            { symbol: 'INFY', price: 1485, qty: 3 },
        ]);

        // clearAll resets recentTrades & LTP
        engine.clearAll();
        expect(engine.getRecentTrades('TCS')).toHaveLength(0);
        expect(engine.getLastTradedPrice('TCS')).toBeNull();
    });

    it('caps recentTrades per symbol at 50 entries newest-first', () => {
        const engine = new MatchingEngine();

        for (let i = 1; i <= 55; i++) {
            const price = Number((197 + i * 0.01).toFixed(2));
            engine.placeOrder({
                id: uuidv4(),
                userId: 'seller-tsla',
                symbol: 'TSLA',
                side: 'sell',
                price,
                quantity: 1,
                timestamp: i,
            });
            engine.placeOrder({
                id: uuidv4(),
                userId: 'buyer-tsla',
                symbol: 'TSLA',
                side: 'buy',
                price,
                quantity: 1,
                timestamp: i,
            });
        }

        const recent50 = engine.getRecentTrades('TSLA', 50);
        expect(recent50).toHaveLength(50);
        // Newest trade should be index 0 (price = 197.55)
        expect(recent50[0].price).toBeCloseTo(197.55, 2);
        // Default limit = 25
        expect(engine.getRecentTrades('TSLA')).toHaveLength(25);
    });
});

describe('Dual-Engine Latency Telemetry (S4-03 / NR-04)', () => {
    it('broadcasts high-resolution nanosecond matching telemetry on every executed trade', () => {
        const engine = new MatchingEngine();
        const telemetryEvents: Array<{ symbol: string; matchingLatencyNs: number; matchingLatencyUs: number; dbSettlementLatencyMs: number }> = [];

        engine.onExecutionTelemetry = (telemetry, symbol) => {
            telemetryEvents.push({
                symbol,
                matchingLatencyNs: telemetry.matchingLatencyNs,
                matchingLatencyUs: telemetry.matchingLatencyUs,
                dbSettlementLatencyMs: telemetry.dbSettlementLatencyMs,
            });
        };

        engine.placeOrder({
            id: uuidv4(),
            userId: 'maker-1',
            symbol: 'TCS',
            side: 'sell',
            price: 3500,
            quantity: 10,
            timestamp: 1,
        });

        // Resting order should not broadcast trade telemetry
        expect(telemetryEvents).toHaveLength(0);

        const res = engine.placeOrder({
            id: uuidv4(),
            userId: 'taker-1',
            symbol: 'TCS',
            side: 'buy',
            price: 3500,
            quantity: 10,
            timestamp: 2,
        });

        expect('success' in res && res.success).toBeTruthy();
        expect(telemetryEvents).toHaveLength(1);
        expect(telemetryEvents[0].symbol).toBe('TCS');
        expect(telemetryEvents[0].matchingLatencyNs).toBeGreaterThan(0);
        expect(telemetryEvents[0].matchingLatencyUs).toBeGreaterThanOrEqual(0);
        expect(telemetryEvents[0].dbSettlementLatencyMs).toBe(0);
        expect(engine.getRecentTelemetry('TCS')).toHaveLength(1);
    });
});

describe('Live Price History Pipeline', () => {
    it('records every fill price in a same-millisecond multi-tier sweep without lagging behind LTP', () => {
        const engine = new MatchingEngine();

        // Seed 4 resting ask tiers at 3500, 3505, 3510, 3515
        for (const price of [3500, 3505, 3510, 3515]) {
            engine.placeOrder({
                id: uuidv4(),
                userId: 'maker-ask',
                symbol: 'TCS',
                side: 'sell',
                price,
                quantity: 5,
                timestamp: 1000,
            });
        }

        // Single aggressive buy sweeps all 4 tiers in <1ms
        const res = engine.placeOrder({
            id: uuidv4(),
            userId: 'taker-buy',
            symbol: 'TCS',
            side: 'buy',
            price: 3520,
            quantity: 20,
            timestamp: 1001,
        });

        expect('success' in res && res.success?.trades).toHaveLength(4);
        const history = engine.getPriceHistory('TCS');
        expect(history.map((p) => p.price)).toEqual([3500, 3505, 3510, 3515]);
        expect(history[history.length - 1].price).toBe(engine.getLastTradedPrice('TCS'));
        expect(history.map((p) => p.seq)).toEqual([1, 2, 3, 4]);
    });

    it('emits leading trade immediately and flushes rapid burst trades via trailing batch', async () => {
        const engine = new MatchingEngine();
        const pushed: number[] = [];
        const batched: number[][] = [];

        engine.onPriceHistoryPush = (item) => {
            pushed.push(item.price);
        };
        engine.onPriceHistoryBatch = (items) => {
            batched.push(items.map((i) => i.price));
        };

        for (const price of [197.0, 197.1, 197.2, 197.3]) {
            engine.placeOrder({
                id: uuidv4(),
                userId: 'maker-tsla',
                symbol: 'TSLA',
                side: 'sell',
                price,
                quantity: 1,
                timestamp: 2000,
            });
        }

        engine.placeOrder({
            id: uuidv4(),
            userId: 'taker-tsla',
            symbol: 'TSLA',
            side: 'buy',
            price: 198.0,
            quantity: 4,
            timestamp: 2001,
        });

        // First fill emits immediately on leading edge
        expect(pushed).toEqual([197.0]);

        // Remaining fills flush via trailing coalesced batch within ~32ms
        await new Promise((resolve) => setTimeout(resolve, 60));
        expect(batched.flat()).toEqual([197.1, 197.2, 197.3]);
        const history = engine.getPriceHistory('TSLA');
        expect(history[history.length - 1].price).toBe(197.3);
        expect(engine.getLastTradedPrice('TSLA')).toBe(197.3);

        engine.clearAll();
    });

    it('retains the latest 400 trade prices at full fidelity without dropping the 400th point', () => {
        const engine = new MatchingEngine();

        for (let i = 1; i <= 405; i++) {
            const price = Number((3500 + (i % 50) * 0.05).toFixed(2));
            engine.placeOrder({
                id: uuidv4(),
                userId: 'seller',
                symbol: 'TCS',
                side: 'sell',
                price,
                quantity: 1,
                timestamp: i,
            });
            engine.placeOrder({
                id: uuidv4(),
                userId: 'buyer',
                symbol: 'TCS',
                side: 'buy',
                price,
                quantity: 1,
                timestamp: i,
            });
        }

        const history = engine.getPriceHistory('TCS');
        expect(history).toHaveLength(400);
        expect(history[history.length - 1].price).toBe(engine.getLastTradedPrice('TCS'));
        expect(history[history.length - 1].seq).toBe(405);
    });
});

describe('Circuit Breaker Auto-Halt & Recovery Modes', () => {
    it('auto-halts when a trade hits the upper circuit band in MANUAL_RESUME mode and stays halted until resumed', () => {
        const engine = new MatchingEngine();
        engine.microstructurePolicy.updateConfig({
            autoHaltOnCircuitHit: true,
            circuitHaltMode: 'MANUAL_RESUME',
        });

        // INFY basePrice = 1500, ±10% -> upperBand = 1650.00
        engine.placeOrder({
            id: uuidv4(),
            userId: 'maker-infy',
            symbol: 'INFY',
            side: 'sell',
            price: 1650,
            quantity: 5,
            timestamp: 1,
        });

        const fillRes = engine.placeOrder({
            id: uuidv4(),
            userId: 'taker-infy',
            symbol: 'INFY',
            side: 'buy',
            price: 1650,
            quantity: 5,
            timestamp: 2,
        });
        expect('success' in fillRes && fillRes.success?.trades).toHaveLength(1);
        expect(engine.getMarketParams('INFY')?.isHalted).toBe(true);
        expect(engine.getMarketParams('INFY')?.haltReason).toContain('upper band');

        // Subsequent order is immediately rejected while halted
        const blocked = engine.placeOrder({
            id: uuidv4(),
            userId: 'next-trader',
            symbol: 'INFY',
            side: 'buy',
            price: 1500,
            quantity: 1,
            timestamp: 3,
        });
        expect(blocked.error).toBe('Trading is halted for symbol INFY');

        // Manual resume keeps existing basePrice (1500) and circuitLimitPct (10%)
        engine.setSymbolHalted('INFY', false);
        const resumedParams = engine.getMarketParams('INFY');
        expect(resumedParams?.isHalted).toBe(false);
        expect(resumedParams?.basePrice).toBe(1500);
        expect(resumedParams?.circuitLimitPct).toBe(10);

        const allowed = engine.placeOrder({
            id: uuidv4(),
            userId: 'next-trader',
            symbol: 'INFY',
            side: 'buy',
            price: 1500,
            quantity: 1,
            timestamp: 4,
        });
        expect('success' in allowed).toBe(true);
    });

    it('auto-halts on lower circuit band hit and auto-resumes after TIMED_COOLDOWN keeping basePrice intact', () => {
        vi.useFakeTimers();
        const engine = new MatchingEngine();
        try {
            engine.microstructurePolicy.updateConfig({
                autoHaltOnCircuitHit: true,
                circuitHaltMode: 'TIMED_COOLDOWN',
                circuitHaltCooldownSec: 5,
            });

            // Trigger at TCS lowerBand = 3150.00 (basePrice 3500, ±10%)
            engine.placeOrder({
                id: uuidv4(),
                userId: 'maker-tcs',
                symbol: 'TCS',
                side: 'buy',
                price: 3150,
                quantity: 2,
                timestamp: 1,
            });
            engine.placeOrder({
                id: uuidv4(),
                userId: 'taker-tcs',
                symbol: 'TCS',
                side: 'sell',
                price: 3150,
                quantity: 2,
                timestamp: 2,
            });

            const haltedParams = engine.getMarketParams('TCS');
            expect(haltedParams?.isHalted).toBe(true);
            expect(haltedParams?.haltReason).toContain('lower band');
            expect(haltedParams?.haltResumeAt).toBeGreaterThan(Date.now());
            expect(haltedParams?.basePrice).toBe(3500);

            vi.advanceTimersByTime(5000);
            const resumed = engine.getMarketParams('TCS');
            expect(resumed?.isHalted).toBe(false);
            expect(resumed?.haltResumeAt).toBeNull();
            expect(resumed?.basePrice).toBe(3500);
            expect(resumed?.circuitLimitPct).toBe(10);
        } finally {
            engine.clearAll();
            vi.useRealTimers();
        }
    });
});





