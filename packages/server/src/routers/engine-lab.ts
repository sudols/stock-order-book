import { initTRPC } from '@trpc/server';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import type { Server as SocketServer } from 'socket.io';
import type {
  DataStructureConfig,
  EngineBenchmarkResult,
  LabScenarioEvent,
  LabScenarioResult,
  MarketFeedConfig,
  Order,
} from '@orderbook/shared';
import type { MatchingEngine } from '../matching-engine.js';
import { ModularOrderBook } from '../services/modular-orderbook.js';
import { LatencyMiddleware } from '../services/latency-middleware.js';
import { MicrostructurePolicyEngine } from '../services/microstructure-policy.js';

const t = initTRPC.create();

const PriceIndexSchema = z.enum([
  'RED_BLACK_TREE',
  'BINARY_SEARCH_ARRAY',
  'BINARY_HEAP',
  'NAIVE_ARRAY',
]);

const IntraPriceQueueSchema = z.enum([
  'DOUBLY_LINKED_LIST',
  'RING_BUFFER',
  'ARRAY_SLICE',
]);

export function runDataStructureBenchmark(
  orderCount: number,
  config: DataStructureConfig,
): EngineBenchmarkResult {
  const count = Math.min(Math.max(500, orderCount), 50_000);
  const book = new ModularOrderBook('BENCH', config);
  const latenciesUs: number[] = [];

  const memBefore = process.memoryUsage().heapUsed;
  const totalStartNs = process.hrtime.bigint();

  for (let i = 0; i < count; i++) {
    const side: 'buy' | 'sell' = i % 2 === 0 ? 'buy' : 'sell';
    const priceOffset = ((i * 7) % 40) - 20;
    const price = Number((1000 + priceOffset * 0.5).toFixed(2));
    const order: Order = {
      id: `bench-${i}`,
      userId: `bench-user-${i % 10}`,
      symbol: 'BENCH',
      side,
      price,
      quantity: 1 + (i % 10),
      timestamp: i,
    };

    const t0 = process.hrtime.bigint();
    if (i % 5 === 0 && book.size > 20) {
      book.removeOrder(`bench-${i - 10}`);
    } else {
      book.addOrder(order);
    }
    const t1 = process.hrtime.bigint();
    latenciesUs.push(Number(t1 - t0) / 1000);
  }

  const totalDurationMs = Number(
    (Number(process.hrtime.bigint() - totalStartNs) / 1_000_000).toFixed(2),
  );
  const memAfter = process.memoryUsage().heapUsed;
  const memoryDeltaKb = Math.max(0, Number(((memAfter - memBefore) / 1024).toFixed(1)));

  latenciesUs.sort((a, b) => a - b);
  const avgLatencyUs = Number(
    (latenciesUs.reduce((s, v) => s + v, 0) / latenciesUs.length).toFixed(2),
  );
  const p99LatencyUs = Number(
    (latenciesUs[Math.min(latenciesUs.length - 1, Math.floor(latenciesUs.length * 0.99))] ?? 0).toFixed(2),
  );
  const ordersPerSec =
    totalDurationMs > 0 ? Math.round((count / totalDurationMs) * 1000) : count;

  return {
    orderCount: count,
    config,
    totalDurationMs,
    ordersPerSec,
    avgLatencyUs,
    p99LatencyUs,
    memoryDeltaKb,
  };
}

export async function runEngineLabScenario(
  scenario: 'LATENCY_ARBITRAGE' | 'SPOOFING_FLOOD' | 'FLASH_CRASH',
  symbol: string,
  matchingEngine: MatchingEngine,
): Promise<LabScenarioResult> {
  const labConfig = matchingEngine.getEngineLabConfig();
  const basePrice = matchingEngine.getMarketParams(symbol)?.basePrice ?? 1500;

  if (scenario === 'LATENCY_ARBITRAGE') {
    const speedBumpEnabled = labConfig.latency.speedBumpEnabled;
    const effectiveSpeedBumpMs = speedBumpEnabled
      ? Math.max(labConfig.latency.speedBumpMs, 35)
      : 0;
    const middleware = new LatencyMiddleware({
      wireDelayMs: 0,
      jitterMs: 0,
      jitterDistribution: 'NONE',
      speedBumpEnabled,
      speedBumpMs: effectiveSpeedBumpMs,
      diskStallMs: 0,
    });

    const timeline: LabScenarioEvent[] = [];
    const raceBook = new ModularOrderBook(symbol, labConfig.dataStructures);
    const staleQuote: Order = {
      id: uuidv4(),
      userId: 'slow-market-maker',
      symbol,
      side: 'sell',
      price: basePrice,
      quantity: 50,
      timestamp: Date.now(),
    };
    raceBook.addOrder(staleQuote);

    timeline.push({
      step: 1,
      actor: 'Slow Liquidity Provider',
      action: 'RESTING_QUOTE',
      latencyMs: 0,
      detail: `Resting 50 ${symbol} @ ₹${basePrice.toFixed(2)} on book before news event.`,
    });

    const arrivalOrder: Array<{ actor: string; elapsedMs: number; action: string }> = [];

    // Slow trader sends cancel/re-quote (passive, bypasses IEX speed bump; 20ms wire latency)
    const slowPromise = (async () => {
      const t0 = performance.now();
      await new Promise((r) => setTimeout(r, 20));
      const bump = middleware.computeOrderDelay(false);
      if (bump.totalDelayMs > 0) {
        await new Promise((r) => setTimeout(r, bump.totalDelayMs));
      }
      const cancelled = raceBook.removeOrder(staleQuote.id);
      const elapsedMs = Number((performance.now() - t0).toFixed(2));
      arrivalOrder.push({
        actor: 'Slow Liquidity Provider',
        elapsedMs,
        action: cancelled ? 'CANCEL_PROTECTED' : 'TOO_LATE_SNIPED',
      });
    })();

    // Fast HFT bot reacts in 2ms, but hits the asymmetric IEX speed bump when enabled!
    const fastPromise = (async () => {
      const t0 = performance.now();
      await new Promise((r) => setTimeout(r, 2));
      await middleware.applyWireAndSpeedBumpDelay(true);
      const target = raceBook.getBestAsk();
      let sniped = false;
      if (target && target.id === staleQuote.id) {
        raceBook.removeOrder(target.id);
        sniped = true;
      }
      const elapsedMs = Number((performance.now() - t0).toFixed(2));
      arrivalOrder.push({
        actor: 'Fast Arbitrage Bot',
        elapsedMs,
        action: sniped ? 'SNIPED_STALE_QUOTE' : 'BLOCKED_MISS',
      });
    })();

    await Promise.all([slowPromise, fastPromise]);

    arrivalOrder.forEach((ev, idx) => {
      timeline.push({
        step: idx + 2,
        actor: ev.actor,
        action: ev.action,
        latencyMs: ev.elapsedMs,
        detail:
          ev.action === 'CANCEL_PROTECTED'
            ? 'Re-quoted stale ask before aggressive bot arrived!'
            : ev.action === 'SNIPED_STALE_QUOTE'
              ? 'Front-ran slow trader and sniped stale quote!'
              : 'Delayed by IEX Speed Bump; quote already safely updated.',
      });
    });

    const botSniped = arrivalOrder.some((e) => e.action === 'SNIPED_STALE_QUOTE');
    const frontRunPrevented = !botSniped;

    return {
      scenario,
      symbol,
      speedBumpEnabled,
      summary: frontRunPrevented
        ? `IEX Speed Bump (${effectiveSpeedBumpMs}ms asymmetric delay) neutralized the Fast Bot and protected the Slow Trader from front-running.`
        : `Without an IEX Speed Bump, the Fast Arbitrage Bot arrived first and sniped the Slow Trader's stale quote.`,
      metrics: {
        frontRunPrevented,
        botSniped,
        effectiveSpeedBumpMs,
        winner: arrivalOrder[0]?.actor || 'Unknown',
      },
      timeline,
    };
  }

  if (scenario === 'SPOOFING_FLOOD') {
    const policyConfig = labConfig.microstructure;
    const policy = new MicrostructurePolicyEngine({
      ...policyConfig,
      spoofingThrottleEnabled: true,
      maxCancelsPerWindow: policyConfig.maxCancelsPerWindow || 5,
      cancelWindowMs: policyConfig.cancelWindowMs || 2000,
    });

    const timeline: LabScenarioEvent[] = [];
    let spoofsThrottled = 0;
    const totalAttempts = 10;

    for (let i = 1; i <= totalAttempts; i++) {
      const check = policy.checkCancelThrottle('spoofer-bot');
      if (!check.allowed) spoofsThrottled++;
      timeline.push({
        step: i,
        actor: 'Spoofer Bot',
        action: check.allowed ? 'CANCEL_ACCEPTED' : 'THROTTLED_PENALTY',
        latencyMs: check.penaltyMs,
        detail: check.allowed
          ? `Layering cancel #${i} processed (${check.recentCancels}/${policy.getConfig().maxCancelsPerWindow} in window).`
          : check.reason || 'Cancel throttled with 250ms penalty.',
      });
    }

    return {
      scenario,
      symbol,
      speedBumpEnabled: labConfig.latency.speedBumpEnabled,
      summary: `Anti-spoofing detector intercepted ${spoofsThrottled} of ${totalAttempts} rapid layering cancellations.`,
      metrics: {
        totalAttempts,
        spoofsThrottled,
        maxCancelsPerWindow: policy.getConfig().maxCancelsPerWindow,
      },
      timeline,
    };
  }

  // FLASH_CRASH
  const book = new ModularOrderBook(symbol, labConfig.dataStructures);
  const tick = matchingEngine.getMarketParams(symbol)?.tickSize ?? 0.05;
  for (let lvl = 0; lvl < 6; lvl++) {
    const p = Number((basePrice - lvl * tick * 4).toFixed(2));
    book.addOrder({
      id: `fc-bid-${lvl}`,
      userId: `mm-${lvl}`,
      symbol,
      side: 'buy',
      price: p,
      quantity: 25,
      timestamp: lvl,
    });
  }

  let sweepRemaining = 135;
  let filledQty = 0;
  let totalValue = 0;
  let levelsSwept = 0;
  const timeline: LabScenarioEvent[] = [];

  while (sweepRemaining > 0) {
    const bid = book.getBestBid();
    if (!bid) break;
    const fill = Math.min(sweepRemaining, bid.quantity);
    sweepRemaining -= fill;
    filledQty += fill;
    totalValue += fill * bid.price;
    levelsSwept++;
    book.removeOrder(bid.id);
    timeline.push({
      step: levelsSwept,
      actor: 'Panic Market Sell',
      action: 'LEVEL_SWEPT',
      latencyMs: 0.01,
      detail: `Swept ${fill} shares @ ₹${bid.price.toFixed(2)}`,
    });
  }

  const vwap = filledQty > 0 ? Number((totalValue / filledQty).toFixed(2)) : basePrice;
  const finalPrice = timeline.length > 0 ? Number((totalValue / filledQty).toFixed(2)) : basePrice;
  const lastLevelPrice = Number((basePrice - (levelsSwept - 1) * tick * 4).toFixed(2));
  const priceDropPct = basePrice > 0 ? Number((((basePrice - lastLevelPrice) / basePrice) * 100).toFixed(2)) : 0;

  return {
    scenario,
    symbol,
    speedBumpEnabled: labConfig.latency.speedBumpEnabled,
    summary: `135-share panic sell swept ${levelsSwept} bid tiers (VWAP ₹${vwap.toFixed(2)}, ${priceDropPct}% drawdown).`,
    metrics: {
      tradesExecuted: levelsSwept,
      filledQty,
      vwap,
      lastLevelPrice,
      priceDropPct,
      remainingDepth: book.size,
      avgStartPrice: finalPrice,
    },
    timeline,
  };
}

export function createEngineLabRouter(deps: {
  matchingEngine: MatchingEngine;
  io: SocketServer;
  onFeedConfigChanged?: (feed: MarketFeedConfig) => void;
}) {
  const { matchingEngine, io, onFeedConfigChanged } = deps;

  return t.router({
    getConfig: t.procedure.query(() => {
      return {
        config: matchingEngine.getEngineLabConfig(),
        marketParams: matchingEngine.getAllMarketParams(),
      };
    }),

    hotSwapDataStructures: t.procedure
      .input(
        z.object({
          priceIndex: PriceIndexSchema,
          intraPriceQueue: IntraPriceQueueSchema,
        }),
      )
      .mutation(({ input }) => {
        const reports = matchingEngine.hotSwapOrderBooks(input);
        const config = matchingEngine.getEngineLabConfig();
        io.emit('engineLabConfigUpdate', config);
        return { reports, config };
      }),

    updateLatency: t.procedure
      .input(
        z.object({
          wireDelayMs: z.number().min(0).max(250).optional(),
          jitterMs: z.number().min(0).max(100).optional(),
          jitterDistribution: z.enum(['NONE', 'UNIFORM', 'GAUSSIAN']).optional(),
          speedBumpEnabled: z.boolean().optional(),
          speedBumpMs: z.number().min(0).max(100).optional(),
          diskStallMs: z.number().min(0).max(50).optional(),
        }),
      )
      .mutation(({ input }) => {
        matchingEngine.latencyMiddleware.updateConfig(input);
        const config = matchingEngine.getEngineLabConfig();
        io.emit('engineLabConfigUpdate', config);
        return config;
      }),

    updateMicrostructure: t.procedure
      .input(
        z.object({
          stpPolicy: z
            .enum(['ALLOW', 'CANCEL_NEWEST', 'CANCEL_OLDEST', 'DECREMENT_AND_CANCEL'])
            .optional(),
          auctionMode: z.enum(['CDA', 'FBA']).optional(),
          fbaBatchIntervalMs: z.number().min(100).max(5000).optional(),
          spoofingThrottleEnabled: z.boolean().optional(),
          maxCancelsPerWindow: z.number().min(1).max(50).optional(),
          cancelWindowMs: z.number().min(200).max(10000).optional(),
          autoHaltOnCircuitHit: z.boolean().optional(),
          circuitHaltMode: z.enum(['MANUAL_RESUME', 'TIMED_COOLDOWN']).optional(),
          circuitHaltCooldownSec: z.number().int().min(5).max(120).optional(),
        }),
      )
      .mutation(({ input }) => {
        matchingEngine.microstructurePolicy.updateConfig(input);
        const config = matchingEngine.getEngineLabConfig();
        io.emit('engineLabConfigUpdate', config);
        return config;
      }),

    updateMarketFeed: t.procedure
      .input(
        z.object({
          broadcastIntervalMs: z.number().int().min(50).max(5000).optional(),
          chartWindowSize: z.number().int().min(20).max(400).optional(),
        }),
      )
      .mutation(({ input }) => {
        const feed = matchingEngine.updateMarketFeedConfig(input);
        onFeedConfigChanged?.(feed);
        const config = matchingEngine.getEngineLabConfig();
        io.emit('engineLabConfigUpdate', config);
        return config;
      }),

    updateMarketParams: t.procedure
      .input(
        z.object({
          symbol: z.string(),
          tickSize: z.number().min(0.01).max(5.0).optional(),
          lotSize: z.number().int().min(1).max(100).optional(),
          circuitLimitPct: z.number().min(1).max(50).optional(),
          isHalted: z.boolean().optional(),
        }),
      )
      .mutation(({ input }) => {
        const existing = matchingEngine.getMarketParams(input.symbol);
        if (!existing) {
          throw new Error(`Unknown symbol ${input.symbol}`);
        }
        const updated = {
          ...existing,
          ...(input.tickSize !== undefined ? { tickSize: input.tickSize } : {}),
          ...(input.lotSize !== undefined ? { lotSize: input.lotSize } : {}),
          ...(input.circuitLimitPct !== undefined
            ? { circuitLimitPct: input.circuitLimitPct }
            : {}),
        };
        matchingEngine.setMarketParams(input.symbol, updated);
        if (input.isHalted !== undefined) {
          matchingEngine.setSymbolHalted(input.symbol, input.isHalted, {
            reason: input.isHalted ? 'Manual trading halt via Engine Lab' : undefined,
          });
        } else {
          const allParams = matchingEngine.getAllMarketParams();
          io.emit('marketParamsUpdate', allParams);
          io.to('tickers').emit(
            'symbolTickerUpdate',
            matchingEngine.getSymbolTicker(input.symbol),
          );
        }
        return matchingEngine.getMarketParams(input.symbol) ?? updated;
      }),

    clearFbaBatch: t.procedure
      .input(z.object({ symbol: z.string().default('TCS') }))
      .mutation(({ input }) => {
        const result = matchingEngine.microstructurePolicy.clearFbaBatch(input.symbol);
        const book = matchingEngine.getOrCreateOrderBook(input.symbol);
        for (const o of result.unmatchedOrders) {
          if (!book.getOrderById(o.id)) {
            book.addOrder(o);
          }
        }
        for (const tr of result.trades) {
          matchingEngine.replayTradeRecord(input.symbol, tr, true);
        }
        io.to(`orderbook:${input.symbol}`).emit('orderbookUpdate', {
          symbol: input.symbol,
          bids: book.getTop10Bids(),
          asks: book.getTop10Asks(),
          obi: book.getOrderBookImbalance(5),
          timestamp: Date.now(),
        });
        return {
          clearingPrice: result.clearingPrice,
          matchedVolume: result.matchedVolume,
          tradesCount: result.trades.length,
          unmatchedCount: result.unmatchedOrders.length,
        };
      }),

    runBenchmark: t.procedure
      .input(
        z.object({
          orderCount: z.number().int().min(500).max(50_000).default(5000),
          priceIndex: PriceIndexSchema.optional(),
          intraPriceQueue: IntraPriceQueueSchema.optional(),
        }),
      )
      .mutation(({ input }) => {
        const active = matchingEngine.getEngineLabConfig().dataStructures;
        const targetConfig: DataStructureConfig = {
          priceIndex: input.priceIndex ?? active.priceIndex,
          intraPriceQueue: input.intraPriceQueue ?? active.intraPriceQueue,
        };
        return runDataStructureBenchmark(input.orderCount, targetConfig);
      }),

    runScenario: t.procedure
      .input(
        z.object({
          scenario: z.enum(['LATENCY_ARBITRAGE', 'SPOOFING_FLOOD', 'FLASH_CRASH']),
          symbol: z.string().default('TCS'),
        }),
      )
      .mutation(async ({ input }) => {
        return await runEngineLabScenario(
          input.scenario,
          input.symbol,
          matchingEngine,
        );
      }),
  });
}
