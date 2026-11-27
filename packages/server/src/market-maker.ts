import 'dotenv/config';
import { v4 as uuidv4 } from 'uuid';
import {
  BOT_PERSONA_META,
  DEFAULT_BOT_SIM_CONFIG,
  DEFAULT_MARKET_PARAMS,
  REGIME_PRESETS,
  SUPPORTED_SYMBOLS,
  type BotActionLog,
  type BotPersona,
  type BotPersonaConfig,
  type BotRuntimeState,
  type BotSimulationConfig,
  type MarketParams,
  type MarketRegime,
  type Order,
  type SupportedSymbol,
} from '@orderbook/shared';
import type { Server as SocketServer } from 'socket.io';
import type { MatchingEngine } from './matching-engine.js';
import type { PortfolioManager } from './portfolio-manager.js';

const BOT_SECRET_KEY = process.env.BOT_SECRET_KEY || 'mock-market-maker-bot';
const DEFAULT_SYMBOL: SupportedSymbol = 'TCS';

const ALL_PERSONAS: BotPersona[] = [
  'MARKET_MAKER',
  'WHALE',
  'RETAIL',
  'MEDIUM',
  'MOMENTUM',
  'MEAN_REVERSION',
  'NOISE',
];

const randomInt = (min: number, max: number): number => {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return Math.floor(Math.random() * (hi - lo + 1)) + lo;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function snapToTick(price: number, tickSize: number): number {
  const safeTick = tickSize > 0 ? tickSize : 0.05;
  const ticks = Math.round(price / safeTick);
  return Number((ticks * safeTick).toFixed(2));
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function cloneConfig(cfg: BotSimulationConfig): BotSimulationConfig {
  const personas = {} as Record<BotPersona, BotPersonaConfig>;
  for (const p of ALL_PERSONAS) {
    personas[p] = { ...cfg.personas[p] };
  }
  return {
    ...cfg,
    fairValueOverrides: { ...cfg.fairValueOverrides },
    personas,
  };
}

export interface BotEngineDeps {
  matchingEngine: MatchingEngine;
  portfolioManager: PortfolioManager;
  io?: SocketServer;
  onBookUpdated?: (symbol: string) => void;
}

export class MarketMakerController {
  private activeUntil = 0;
  private config: BotSimulationConfig = cloneConfig(DEFAULT_BOT_SIM_CONFIG);
  private totalOrdersPlaced = 0;
  private mmInventoryBySymbol: Record<string, number> = {};
  private seenTradeIds = new Set<string>();
  private personaOrderCounts: Record<BotPersona, number> = {
    MARKET_MAKER: 0,
    WHALE: 0,
    RETAIL: 0,
    MEDIUM: 0,
    MOMENTUM: 0,
    MEAN_REVERSION: 0,
    NOISE: 0,
  };
  private recentActions: BotActionLog[] = [];
  private refPrices: Record<string, number> = {};

  constructor() {
    for (const sym of SUPPORTED_SYMBOLS) {
      this.refPrices[sym] = DEFAULT_MARKET_PARAMS[sym].basePrice;
      this.mmInventoryBySymbol[sym] = 0;
    }
  }

  activate(durationMs: number) {
    this.activeUntil = Date.now() + durationMs;
  }

  extend(durationMs: number) {
    if (this.checkActive()) {
      this.activeUntil += durationMs;
    } else {
      this.activeUntil = Date.now() + durationMs;
    }
  }

  pause() {
    this.activeUntil = 0;
  }

  checkActive(): boolean {
    return Date.now() < this.activeUntil;
  }

  getConfig(): BotSimulationConfig {
    return cloneConfig(this.config);
  }

  updateConfig(patch: {
    regime?: MarketRegime;
    intervalMs?: number;
    driftBpsPerTick?: number;
    volatilityMultiplier?: number;
    spreadTicks?: number;
    inventorySkewFactor?: number;
    fairValueOverrides?: Record<string, number>;
    personas?: Partial<Record<BotPersona, Partial<BotPersonaConfig>>>;
  }): BotSimulationConfig {
    if (patch.regime !== undefined) this.config.regime = patch.regime;
    if (patch.intervalMs !== undefined) {
      this.config.intervalMs = clamp(Math.round(patch.intervalMs), 150, 2500);
    }
    if (patch.driftBpsPerTick !== undefined) {
      this.config.driftBpsPerTick = clamp(patch.driftBpsPerTick, -50, 50);
    }
    if (patch.volatilityMultiplier !== undefined) {
      this.config.volatilityMultiplier = clamp(patch.volatilityMultiplier, 0.2, 5.0);
    }
    if (patch.spreadTicks !== undefined) {
      this.config.spreadTicks = clamp(Math.round(patch.spreadTicks), 1, 30);
    }
    if (patch.inventorySkewFactor !== undefined) {
      this.config.inventorySkewFactor = clamp(patch.inventorySkewFactor, 0, 2.0);
    }
    if (patch.fairValueOverrides !== undefined) {
      for (const [sym, val] of Object.entries(patch.fairValueOverrides)) {
        if (val <= 0 || !Number.isFinite(val)) {
          delete this.config.fairValueOverrides[sym];
        } else {
          this.config.fairValueOverrides[sym] = val;
        }
      }
    }
    if (patch.personas) {
      for (const p of ALL_PERSONAS) {
        const pPatch = patch.personas[p];
        if (!pPatch) continue;
        const curr = this.config.personas[p];
        if (pPatch.enabled !== undefined) curr.enabled = pPatch.enabled;
        if (pPatch.weight !== undefined) curr.weight = clamp(pPatch.weight, 0, 100);
        if (pPatch.minQty !== undefined) curr.minQty = Math.max(1, Math.round(pPatch.minQty));
        if (pPatch.maxQty !== undefined) {
          curr.maxQty = Math.max(curr.minQty, Math.round(pPatch.maxQty));
        }
        if (curr.minQty > curr.maxQty) curr.maxQty = curr.minQty;
        if (pPatch.aggressionPct !== undefined) {
          curr.aggressionPct = clamp(pPatch.aggressionPct, 0, 100);
        }
        if (pPatch.priceOffsetTicks !== undefined) {
          curr.priceOffsetTicks = clamp(Math.round(pPatch.priceOffsetTicks), -20, 20);
        }
        if (pPatch.buyBiasPct !== undefined) {
          curr.buyBiasPct = clamp(pPatch.buyBiasPct, 0, 100);
        }
      }
    }
    return this.getConfig();
  }

  applyRegime(regime: MarketRegime): BotSimulationConfig {
    const preset = REGIME_PRESETS[regime];
    if (!preset) return this.getConfig();
    const { personaOverrides, ...topPatch } = preset.patch;
    return this.updateConfig({
      ...topPatch,
      personas: personaOverrides,
    });
  }

  resetInventory() {
    for (const sym of Object.keys(this.mmInventoryBySymbol)) {
      this.mmInventoryBySymbol[sym] = 0;
    }
  }

  getState(): BotRuntimeState {
    const now = Date.now();
    return {
      isActive: now < this.activeUntil,
      remainingLeaseMs: Math.max(0, this.activeUntil - now),
      totalOrdersPlaced: this.totalOrdersPlaced,
      mmInventoryBySymbol: { ...this.mmInventoryBySymbol },
      personaOrderCounts: { ...this.personaOrderCounts },
      recentActions: [...this.recentActions],
      config: this.getConfig(),
    };
  }

  private recordAction(action: BotActionLog) {
    this.totalOrdersPlaced += 1;
    this.personaOrderCounts[action.persona] =
      (this.personaOrderCounts[action.persona] ?? 0) + 1;
    this.recentActions.unshift(action);
    if (this.recentActions.length > 30) {
      this.recentActions.length = 30;
    }
  }

  /**
   * Sync Market Maker inventory from any recent trades (including user-initiated fills).
   */
  public syncMarketMakerInventory(symbol: string, matchingEngine: MatchingEngine) {
    const mmUserId = BOT_PERSONA_META.MARKET_MAKER.userId;
    const trades = matchingEngine.getRecentTrades(symbol, 50);
    for (const t of trades) {
      if (this.seenTradeIds.has(t.id)) continue;
      this.seenTradeIds.add(t.id);
      if (this.seenTradeIds.size > 5000) {
        // Trim oldest entries safely
        const first = this.seenTradeIds.values().next().value;
        if (first) this.seenTradeIds.delete(first);
      }
      if (t.buyerId === mmUserId) {
        this.mmInventoryBySymbol[symbol] =
          (this.mmInventoryBySymbol[symbol] ?? 0) + t.quantity;
      }
      if (t.sellerId === mmUserId) {
        this.mmInventoryBySymbol[symbol] =
          (this.mmInventoryBySymbol[symbol] ?? 0) - t.quantity;
      }
    }
  }

  private getSymbolBounds(symbol: string, params: MarketParams) {
    const limitPct = params.circuitLimitPct ?? 10;
    // Stay slightly inside circuit limits so bot orders are never rejected for rounding
    const safePct = Math.max(1, limitPct - 0.5) / 100;
    const minPrice = snapToTick(params.basePrice * (1 - safePct), params.tickSize);
    const maxPrice = snapToTick(params.basePrice * (1 + safePct), params.tickSize);
    return { minPrice, maxPrice };
  }

  private computeReferencePrice(
    symbol: string,
    params: MarketParams,
    matchingEngine: MatchingEngine,
  ): { refPrice: number; bestBid: number | null; bestAsk: number | null; fairValue: number } {
    const book = matchingEngine.getOrderBook(symbol);
    const topBids = book ? book.getTop10Bids() : [];
    const topAsks = book ? book.getTop10Asks() : [];
    const bestBid = topBids.length > 0 ? topBids[0].price : null;
    const bestAsk = topAsks.length > 0 ? topAsks[0].price : null;
    const ltp = matchingEngine.getLastTradedPrice(symbol);
    const fairValue = this.config.fairValueOverrides[symbol] || params.basePrice;

    let anchor: number;
    if (bestBid !== null && bestAsk !== null) {
      anchor = (bestBid + bestAsk) / 2;
    } else if (ltp !== null) {
      anchor = ltp;
    } else {
      anchor = this.refPrices[symbol] ?? fairValue;
    }

    // Apply configured directional drift (bps per tick)
    const driftMultiplier = 1 + this.config.driftBpsPerTick / 10_000;
    let nextRef = anchor * driftMultiplier;

    const { minPrice, maxPrice } = this.getSymbolBounds(symbol, params);
    nextRef = clamp(snapToTick(nextRef, params.tickSize), minPrice, maxPrice);
    this.refPrices[symbol] = nextRef;

    return { refPrice: nextRef, bestBid, bestAsk, fairValue };
  }

  private async submitBotOrder(
    persona: BotPersona,
    symbol: string,
    side: 'buy' | 'sell',
    price: number,
    quantity: number,
    orderType: 'LIMIT' | 'MARKET',
    deps: BotEngineDeps,
  ) {
    const userId = BOT_PERSONA_META[persona].userId;
    deps.portfolioManager.initializeUser(userId);
    await deps.portfolioManager.getPortfolioFromDb(userId, symbol).catch(() => {});

    const order: Order = {
      id: uuidv4(),
      userId,
      symbol,
      side,
      price,
      quantity,
      orderType,
      execFlag: orderType === 'LIMIT' && persona === 'WHALE' && quantity >= 100 ? 'ICEBERG' : 'GTC',
      ...(orderType === 'LIMIT' && persona === 'WHALE' && quantity >= 100
        ? { displayQuantity: Math.max(10, Math.floor(quantity / 4)) }
        : {}),
      timestamp: Date.now(),
    };

    const res = await deps.matchingEngine.placeOrderAsync(order);
    if ('success' in res && res.success) {
      this.recordAction({
        persona,
        userId,
        symbol,
        side,
        price: orderType === 'MARKET' ? res.success.trades[0]?.price ?? price : price,
        quantity,
        orderType,
        timestamp: order.timestamp,
      });
    }
  }

  /**
   * Execute one simulation step for a given symbol across all enabled bot personas.
   */
  public async stepSymbol(symbol: string, deps: BotEngineDeps): Promise<void> {
    const params =
      deps.matchingEngine.getMarketParams(symbol) ??
      DEFAULT_MARKET_PARAMS[symbol as SupportedSymbol];
    if (!params || params.isHalted) return;

    this.syncMarketMakerInventory(symbol, deps.matchingEngine);

    const tick = params.tickSize || 0.05;
    const { minPrice, maxPrice } = this.getSymbolBounds(symbol, params);
    const { refPrice, bestBid, bestAsk, fairValue } = this.computeReferencePrice(
      symbol,
      params,
      deps.matchingEngine,
    );

    const vol = this.config.volatilityMultiplier;

    // 1. Inventory-Aware Market Maker (quotes both sides)
    const mmCfg = this.config.personas.MARKET_MAKER;
    if (mmCfg.enabled && Math.random() * 100 <= mmCfg.weight) {
      const inv = this.mmInventoryBySymbol[symbol] ?? 0;
      // Positive inventory (MM bought lots from sellers) -> negative skew (lower quotes)
      const invSkewTicks = clamp(
        Math.round(-(inv / 40) * this.config.inventorySkewFactor),
        -15,
        15,
      );
      const effectiveHalfSpreadTicks = Math.max(
        1,
        Math.round((this.config.spreadTicks * vol) / 2),
      );
      const randomJitter = randomInt(-Math.ceil(vol), Math.ceil(vol));
      const center = refPrice + (mmCfg.priceOffsetTicks + invSkewTicks + randomJitter) * tick;

      const bidPrice = clamp(
        snapToTick(center - effectiveHalfSpreadTicks * tick, tick),
        minPrice,
        maxPrice,
      );
      const askPrice = clamp(
        snapToTick(Math.max(bidPrice + tick, center + effectiveHalfSpreadTicks * tick), tick),
        minPrice,
        maxPrice,
      );

      const bidQty = randomInt(mmCfg.minQty, mmCfg.maxQty) * params.lotSize;
      const askQty = randomInt(mmCfg.minQty, mmCfg.maxQty) * params.lotSize;

      await this.submitBotOrder('MARKET_MAKER', symbol, 'buy', bidPrice, bidQty, 'LIMIT', deps);
      await this.submitBotOrder('MARKET_MAKER', symbol, 'sell', askPrice, askQty, 'LIMIT', deps);
    }

    // 2. Momentum / Trend Follower (reads recent trade velocity)
    const momCfg = this.config.personas.MOMENTUM;
    if (momCfg.enabled && Math.random() * 100 <= momCfg.weight) {
      const recent = deps.matchingEngine.getRecentTrades(symbol, 8);
      let side: 'buy' | 'sell' = Math.random() * 100 < momCfg.buyBiasPct ? 'buy' : 'sell';
      if (recent.length >= 2) {
        const newest = recent[0].price;
        const oldest = recent[recent.length - 1].price;
        const velocity = newest - oldest;
        if (velocity > tick) side = 'buy';
        else if (velocity < -tick) side = 'sell';
      }

      const isMarket = Math.random() * 100 < momCfg.aggressionPct;
      const qty = randomInt(momCfg.minQty, momCfg.maxQty) * params.lotSize;
      const offset = (side === 'buy' ? 1 : -1) * Math.max(1, Math.round(vol)) + momCfg.priceOffsetTicks;
      const limitPrice = clamp(snapToTick(refPrice + offset * tick, tick), minPrice, maxPrice);
      await this.submitBotOrder(
        'MOMENTUM',
        symbol,
        side,
        limitPrice,
        qty,
        isMarket ? 'MARKET' : 'LIMIT',
        deps,
      );
    }

    // 3. Mean-Reversion / Value Bot (fades sharp deviations from fairValue)
    const mrCfg = this.config.personas.MEAN_REVERSION;
    if (mrCfg.enabled && Math.random() * 100 <= mrCfg.weight) {
      const devPct = (refPrice - fairValue) / fairValue;
      let side: 'buy' | 'sell';
      if (devPct <= -0.0015) {
        side = 'buy';
      } else if (devPct >= 0.0015) {
        side = 'sell';
      } else {
        side = Math.random() * 100 < mrCfg.buyBiasPct ? 'buy' : 'sell';
      }
      const isMarket = Math.random() * 100 < mrCfg.aggressionPct;
      const qty = randomInt(mrCfg.minQty, mrCfg.maxQty) * params.lotSize;
      const targetOffset = mrCfg.priceOffsetTicks * tick;
      const limitPrice = clamp(
        snapToTick((side === 'buy' ? (bestBid ?? refPrice) : (bestAsk ?? refPrice)) + targetOffset, tick),
        minPrice,
        maxPrice,
      );
      await this.submitBotOrder(
        'MEAN_REVERSION',
        symbol,
        side,
        limitPrice,
        qty,
        isMarket ? 'MARKET' : 'LIMIT',
        deps,
      );
    }

    // 4. Institutional Whale / Block Trader
    const whaleCfg = this.config.personas.WHALE;
    if (whaleCfg.enabled && Math.random() * 100 <= whaleCfg.weight) {
      const side: 'buy' | 'sell' = Math.random() * 100 < whaleCfg.buyBiasPct ? 'buy' : 'sell';
      const isMarket = Math.random() * 100 < whaleCfg.aggressionPct;
      const qty = randomInt(whaleCfg.minQty, whaleCfg.maxQty) * params.lotSize;
      const sweepTicks = side === 'buy' ? randomInt(1, 4) : -randomInt(1, 4);
      const limitPrice = clamp(
        snapToTick(refPrice + (sweepTicks + whaleCfg.priceOffsetTicks) * tick, tick),
        minPrice,
        maxPrice,
      );
      await this.submitBotOrder(
        'WHALE',
        symbol,
        side,
        limitPrice,
        qty,
        isMarket ? 'MARKET' : 'LIMIT',
        deps,
      );
    }

    // 5. Retail, Medium & Noise Traders
    const flowPersonas: Array<{ persona: BotPersona; spreadMult: number }> = [
      { persona: 'RETAIL', spreadMult: 2 },
      { persona: 'MEDIUM', spreadMult: 4 },
      { persona: 'NOISE', spreadMult: 7 },
    ];

    for (const { persona, spreadMult } of flowPersonas) {
      const cfg = this.config.personas[persona];
      if (!cfg.enabled || Math.random() * 100 > cfg.weight) continue;

      const side: 'buy' | 'sell' = Math.random() * 100 < cfg.buyBiasPct ? 'buy' : 'sell';
      const isMarket = Math.random() * 100 < cfg.aggressionPct;
      const qty = randomInt(cfg.minQty, cfg.maxQty) * params.lotSize;
      const maxLevelTicks = Math.max(1, Math.round(spreadMult * vol));
      const levelOffset =
        side === 'buy' ? -randomInt(0, maxLevelTicks) : randomInt(0, maxLevelTicks);
      const limitPrice = clamp(
        snapToTick(refPrice + (levelOffset + cfg.priceOffsetTicks) * tick, tick),
        minPrice,
        maxPrice,
      );

      await this.submitBotOrder(
        persona,
        symbol,
        side,
        limitPrice,
        qty,
        isMarket ? 'MARKET' : 'LIMIT',
        deps,
      );
    }

    // Mark book dirty on fixed-interval broadcaster when available (prevents socket flooding)
    if (deps.onBookUpdated) {
      deps.onBookUpdated(symbol);
    } else if (deps.io) {
      const book = deps.matchingEngine.getOrderBook(symbol);
      if (book) {
        deps.io.to(`orderbook:${symbol}`).emit('orderbookUpdate', {
          symbol,
          bids: book.getTop10Bids(),
          asks: book.getTop10Asks(),
          obi: book.getOrderBookImbalance(5),
          timestamp: Date.now(),
        });
      }
    }
  }
}

export const marketMakerController = new MarketMakerController();

async function placeOrderHttpFallback(
  apiUrl: string,
  side: 'buy' | 'sell',
  price: number,
  quantity: number,
  symbol: string = DEFAULT_SYMBOL,
) {
  try {
    await fetch(`${apiUrl}/placeOrder`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bot-secret': BOT_SECRET_KEY,
      },
      body: JSON.stringify({
        token: BOT_SECRET_KEY,
        symbol,
        side,
        price,
        quantity,
      }),
    });
  } catch {
    // ignore standalone CLI transient errors
  }
}

export async function startMarketMaker(apiUrl: string, deps?: BotEngineDeps) {
  console.log('   Multi-Agent Market Bot Simulator starting in on-demand mode...');
  console.log(`   Symbols: ${SUPPORTED_SYMBOLS.join(', ')}`);

  const secondarySymbols: SupportedSymbol[] = SUPPORTED_SYMBOLS.filter(
    (s) => s !== DEFAULT_SYMBOL,
  );
  let secondaryIdx = 0;

  while (true) {
    try {
      if (marketMakerController.checkActive()) {
        const secSym = secondarySymbols[secondaryIdx % secondarySymbols.length];
        secondaryIdx++;

        if (deps) {
          await marketMakerController.stepSymbol(DEFAULT_SYMBOL, deps);
          if (secSym) {
            await marketMakerController.stepSymbol(secSym, deps);
          }
        } else {
          // Standalone CLI fallback
          const p = DEFAULT_MARKET_PARAMS[DEFAULT_SYMBOL];
          await placeOrderHttpFallback(apiUrl, 'buy', p.basePrice - p.tickSize, p.lotSize, DEFAULT_SYMBOL);
          await placeOrderHttpFallback(apiUrl, 'sell', p.basePrice + p.tickSize, p.lotSize, DEFAULT_SYMBOL);
        }

        await sleep(marketMakerController.getConfig().intervalMs);
      } else {
        await sleep(1000);
      }
    } catch (e) {
      console.error('[BotSimulator] Loop error:', e);
      await sleep(1000);
    }
  }
}

const isDirectRun = process.argv[1]?.includes('market-maker') || false;
if (isDirectRun) {
  const defaultApiUrl = process.env.API_URL || 'http://localhost:3001/trpc';
  marketMakerController.activate(100 * 365 * 24 * 60 * 60 * 1000);
  startMarketMaker(defaultApiUrl);
}
