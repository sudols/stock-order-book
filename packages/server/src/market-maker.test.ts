import { describe, expect, it } from 'vitest';
import { MatchingEngine } from './matching-engine.js';
import { PortfolioManager } from './portfolio-manager.js';
import { MarketMakerController } from './market-maker.js';

describe('Multi-Agent Bot Simulation Engine', () => {
  it('places orders for all 7 distinct bot personas when enabled at 100% weight', async () => {
    const engine = new MatchingEngine();
    const pm = new PortfolioManager();
    const controller = new MarketMakerController();

    controller.updateConfig({
      personas: {
        MARKET_MAKER: { enabled: true, weight: 100 },
        WHALE: { enabled: true, weight: 100 },
        RETAIL: { enabled: true, weight: 100 },
        MEDIUM: { enabled: true, weight: 100 },
        MOMENTUM: { enabled: true, weight: 100 },
        MEAN_REVERSION: { enabled: true, weight: 100 },
        NOISE: { enabled: true, weight: 100 },
      },
    });

    await controller.stepSymbol('TCS', {
      matchingEngine: engine,
      portfolioManager: pm,
    });

    const state = controller.getState();
    expect(state.totalOrdersPlaced).toBeGreaterThanOrEqual(8); // MM places 2 + 6 other personas
    expect(state.personaOrderCounts.MARKET_MAKER).toBe(2);
    expect(state.personaOrderCounts.WHALE).toBe(1);
    expect(state.personaOrderCounts.RETAIL).toBe(1);
    expect(state.personaOrderCounts.MEDIUM).toBe(1);
    expect(state.personaOrderCounts.MOMENTUM).toBe(1);
    expect(state.personaOrderCounts.MEAN_REVERSION).toBe(1);
    expect(state.personaOrderCounts.NOISE).toBe(1);

    const userIds = new Set(state.recentActions.map((a) => a.userId));
    expect(userIds.has('sim-bot-mm')).toBe(true);
    expect(userIds.has('sim-bot-whale')).toBe(true);
    expect(userIds.has('sim-bot-retail')).toBe(true);
    expect(userIds.has('sim-bot-medium')).toBe(true);
    expect(userIds.has('sim-bot-momentum')).toBe(true);
    expect(userIds.has('sim-bot-mean-rev')).toBe(true);
    expect(userIds.has('sim-bot-noise')).toBe(true);
  });

  it('tracks Market Maker inventory when a user dumps a large sell and skews quotes down', async () => {
    const engine = new MatchingEngine();
    const pm = new PortfolioManager();
    const controller = new MarketMakerController();

    // Disable other bots so only Market Maker quotes
    controller.updateConfig({
      spreadTicks: 2,
      volatilityMultiplier: 1.0,
      inventorySkewFactor: 1.5,
      personas: {
        MARKET_MAKER: { enabled: true, weight: 100, minQty: 50, maxQty: 50, priceOffsetTicks: 0 },
        WHALE: { enabled: false },
        RETAIL: { enabled: false },
        MEDIUM: { enabled: false },
        MOMENTUM: { enabled: false },
        MEAN_REVERSION: { enabled: false },
        NOISE: { enabled: false },
      },
    });

    await controller.stepSymbol('TCS', { matchingEngine: engine, portfolioManager: pm });
    const initialBid = engine.getOrderBook('TCS')!.getTop10Bids()[0].price;

    // User dumps a large market sell of 50 shares into the Market Maker's resting bid
    pm.initializeUser('user-seller-1');
    const sellRes = await engine.placeOrderAsync({
      id: 'user-dump-1',
      userId: 'user-seller-1',
      symbol: 'TCS',
      side: 'sell',
      price: initialBid,
      quantity: 50,
      orderType: 'MARKET',
      execFlag: 'GTC',
      timestamp: Date.now(),
    });
    expect('success' in sellRes && Boolean(sellRes.success)).toBe(true);
    if ('success' in sellRes && sellRes.success) {
      expect(sellRes.success.trades.length).toBeGreaterThan(0);
    }

    // Next step should sync MM inventory (+50) and skew quotes downward
    await controller.stepSymbol('TCS', { matchingEngine: engine, portfolioManager: pm });
    const state = controller.getState();
    expect(state.mmInventoryBySymbol.TCS).toBe(50);

    const newActions = state.recentActions.filter((a) => a.persona === 'MARKET_MAKER');
    // Most recent MM bid should be lower than initialBid due to positive inventory skew
    const latestMmBid = newActions.find((a) => a.side === 'buy')!;
    expect(latestMmBid.price).toBeLessThan(initialBid);
  });

  it('applies regime presets and fine buy/sell bias controls accurately', async () => {
    const engine = new MatchingEngine();
    const pm = new PortfolioManager();
    const controller = new MarketMakerController();

    const bullConfig = controller.applyRegime('BULL_RALLY');
    expect(bullConfig.regime).toBe('BULL_RALLY');
    expect(bullConfig.driftBpsPerTick).toBeGreaterThan(0);
    expect(bullConfig.personas.RETAIL.buyBiasPct).toBeGreaterThan(50);

    // Force 100% sell bias on Retail & disable others
    controller.updateConfig({
      personas: {
        MARKET_MAKER: { enabled: false },
        WHALE: { enabled: false },
        RETAIL: { enabled: true, weight: 100, buyBiasPct: 0, minQty: 3, maxQty: 3 },
        MEDIUM: { enabled: false },
        MOMENTUM: { enabled: false },
        MEAN_REVERSION: { enabled: false },
        NOISE: { enabled: false },
      },
    });

    await controller.stepSymbol('TCS', { matchingEngine: engine, portfolioManager: pm });
    const latest = controller.getState().recentActions[0];
    expect(latest.persona).toBe('RETAIL');
    expect(latest.side).toBe('sell');
    expect(latest.quantity).toBe(3);
  });
});
