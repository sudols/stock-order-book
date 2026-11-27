export type BotPersona =
  | 'MARKET_MAKER'
  | 'WHALE'
  | 'RETAIL'
  | 'MEDIUM'
  | 'MOMENTUM'
  | 'MEAN_REVERSION'
  | 'NOISE';

export type MarketRegime =
  | 'NORMAL'
  | 'BULL_RALLY'
  | 'BEAR_CRASH'
  | 'HIGH_VOLATILITY'
  | 'WHALE_ACCUMULATION'
  | 'SIDEWAYS_CHOP';

export interface BotPersonaConfig {
  enabled: boolean;
  /** Activity probability / frequency weight (0-100) */
  weight: number;
  /** Minimum order quantity (in lots) */
  minQty: number;
  /** Maximum order quantity (in lots) */
  maxQty: number;
  /** Probability (0-100) of crossing the spread / using MARKET orders */
  aggressionPct: number;
  /** Manual price offset in ticks (-20 to +20) relative to reference price */
  priceOffsetTicks: number;
  /** Directional bias (0 = all sellers, 50 = balanced, 100 = all buyers) */
  buyBiasPct: number;
}

export interface BotSimulationConfig {
  regime: MarketRegime;
  /** Simulation tick interval in milliseconds (150 - 2500) */
  intervalMs: number;
  /** Directional drift in basis points per tick (-50 to +50) */
  driftBpsPerTick: number;
  /** Multiplier for tick step volatility & spread widening (0.2 - 5.0) */
  volatilityMultiplier: number;
  /** Base Market Maker spread width in ticks (1 - 30) */
  spreadTicks: number;
  /** How strongly the Market Maker skews quotes based on absorbed inventory (0.0 - 2.0) */
  inventorySkewFactor: number;
  /** Optional per-symbol fair value anchor override */
  fairValueOverrides: Record<string, number>;
  /** Per-persona fine controls */
  personas: Record<BotPersona, BotPersonaConfig>;
}

export interface BotActionLog {
  persona: BotPersona;
  userId: string;
  symbol: string;
  side: 'buy' | 'sell';
  price: number;
  quantity: number;
  orderType: 'LIMIT' | 'MARKET';
  timestamp: number;
}

export interface BotRuntimeState {
  isActive: boolean;
  remainingLeaseMs: number;
  totalOrdersPlaced: number;
  /** Net Market Maker inventory per symbol (positive = long, negative = short) */
  mmInventoryBySymbol: Record<string, number>;
  personaOrderCounts: Record<BotPersona, number>;
  recentActions: BotActionLog[];
  config: BotSimulationConfig;
}

export interface BotPersonaMeta {
  id: BotPersona;
  userId: string;
  label: string;
  shortLabel: string;
  description: string;
}

export const BOT_PERSONA_META: Record<BotPersona, BotPersonaMeta> = {
  MARKET_MAKER: {
    id: 'MARKET_MAKER',
    userId: 'sim-bot-mm',
    label: 'Market Maker (Inventory-Aware)',
    shortLabel: 'MM Bot',
    description: 'Quotes both bid & ask around LTP; skews prices when absorbing your large trades.',
  },
  WHALE: {
    id: 'WHALE',
    userId: 'sim-bot-whale',
    label: 'Institutional Whale / Block',
    shortLabel: 'Whale',
    description: 'Places large block/sweep orders that cause sharp price impact & liquidity shocks.',
  },
  RETAIL: {
    id: 'RETAIL',
    userId: 'sim-bot-retail',
    label: 'Retail Traders (Small)',
    shortLabel: 'Retail',
    description: 'Frequent small orders around the touch with configurable buyer/seller sentiment.',
  },
  MEDIUM: {
    id: 'MEDIUM',
    userId: 'sim-bot-medium',
    label: 'Medium / Swing Traders',
    shortLabel: 'Medium',
    description: 'Moderate-sized limit and market orders building depth across multiple price levels.',
  },
  MOMENTUM: {
    id: 'MOMENTUM',
    userId: 'sim-bot-momentum',
    label: 'Momentum / Trend Follower',
    shortLabel: 'Momentum',
    description: 'Chases recent LTP velocity—piles into rallies and sells into sharp drops.',
  },
  MEAN_REVERSION: {
    id: 'MEAN_REVERSION',
    userId: 'sim-bot-mean-rev',
    label: 'Mean-Reversion / Value',
    shortLabel: 'Mean-Rev',
    description: 'Buys sharp dips and sells spikes relative to fair value, creating bounces.',
  },
  NOISE: {
    id: 'NOISE',
    userId: 'sim-bot-noise',
    label: 'Noise / Zero-Intelligence',
    shortLabel: 'Noise',
    description: 'Random liquidity and price discovery orders across the order book.',
  },
};

export const DEFAULT_BOT_SIM_CONFIG: BotSimulationConfig = {
  regime: 'NORMAL',
  intervalMs: 450,
  driftBpsPerTick: 0,
  volatilityMultiplier: 1.0,
  spreadTicks: 2,
  inventorySkewFactor: 0.75,
  fairValueOverrides: {},
  personas: {
    MARKET_MAKER: {
      enabled: true,
      weight: 100,
      minQty: 5,
      maxQty: 20,
      aggressionPct: 0,
      priceOffsetTicks: 0,
      buyBiasPct: 50,
    },
    WHALE: {
      enabled: true,
      weight: 15,
      minQty: 60,
      maxQty: 200,
      aggressionPct: 65,
      priceOffsetTicks: 0,
      buyBiasPct: 50,
    },
    RETAIL: {
      enabled: true,
      weight: 80,
      minQty: 1,
      maxQty: 5,
      aggressionPct: 35,
      priceOffsetTicks: 0,
      buyBiasPct: 50,
    },
    MEDIUM: {
      enabled: true,
      weight: 50,
      minQty: 10,
      maxQty: 35,
      aggressionPct: 30,
      priceOffsetTicks: 0,
      buyBiasPct: 50,
    },
    MOMENTUM: {
      enabled: true,
      weight: 45,
      minQty: 8,
      maxQty: 30,
      aggressionPct: 75,
      priceOffsetTicks: 1,
      buyBiasPct: 50,
    },
    MEAN_REVERSION: {
      enabled: true,
      weight: 40,
      minQty: 10,
      maxQty: 30,
      aggressionPct: 25,
      priceOffsetTicks: 0,
      buyBiasPct: 50,
    },
    NOISE: {
      enabled: true,
      weight: 60,
      minQty: 1,
      maxQty: 10,
      aggressionPct: 20,
      priceOffsetTicks: 0,
      buyBiasPct: 50,
    },
  },
};

export const REGIME_PRESETS: Record<
  MarketRegime,
  {
    label: string;
    description: string;
    patch: Partial<Omit<BotSimulationConfig, 'personas'>> & {
      personaOverrides?: Partial<Record<BotPersona, Partial<BotPersonaConfig>>>;
    };
  }
> = {
  NORMAL: {
    label: 'Normal Balanced',
    description: 'Balanced two-sided liquidity, tight spread, neutral drift.',
    patch: {
      regime: 'NORMAL',
      intervalMs: 450,
      driftBpsPerTick: 0,
      volatilityMultiplier: 1.0,
      spreadTicks: 2,
      inventorySkewFactor: 0.75,
      personaOverrides: {
        RETAIL: { buyBiasPct: 50, aggressionPct: 35 },
        WHALE: { weight: 15, buyBiasPct: 50 },
        MOMENTUM: { weight: 45 },
      },
    },
  },
  BULL_RALLY: {
    label: 'Bull Rally',
    description: 'Strong upward drift, aggressive retail & momentum buyers, whale accumulation.',
    patch: {
      regime: 'BULL_RALLY',
      intervalMs: 350,
      driftBpsPerTick: 12,
      volatilityMultiplier: 1.4,
      spreadTicks: 3,
      inventorySkewFactor: 0.9,
      personaOverrides: {
        RETAIL: { buyBiasPct: 78, aggressionPct: 60 },
        WHALE: { weight: 30, buyBiasPct: 80, aggressionPct: 75 },
        MOMENTUM: { weight: 75, aggressionPct: 85 },
        MEAN_REVERSION: { weight: 20 },
      },
    },
  },
  BEAR_CRASH: {
    label: 'Bear Sell-Off',
    description: 'Sharp downward drift, heavy whale & momentum selling, widened spreads.',
    patch: {
      regime: 'BEAR_CRASH',
      intervalMs: 300,
      driftBpsPerTick: -15,
      volatilityMultiplier: 2.0,
      spreadTicks: 5,
      inventorySkewFactor: 1.2,
      personaOverrides: {
        RETAIL: { buyBiasPct: 22, aggressionPct: 65 },
        WHALE: { weight: 35, buyBiasPct: 15, aggressionPct: 85 },
        MOMENTUM: { weight: 80, aggressionPct: 90 },
        MEAN_REVERSION: { weight: 25 },
      },
    },
  },
  HIGH_VOLATILITY: {
    label: 'High Volatility',
    description: 'Fast ticks, wide spreads, big swings in both directions.',
    patch: {
      regime: 'HIGH_VOLATILITY',
      intervalMs: 250,
      driftBpsPerTick: 0,
      volatilityMultiplier: 3.0,
      spreadTicks: 6,
      inventorySkewFactor: 1.4,
      personaOverrides: {
        WHALE: { weight: 35, buyBiasPct: 50, aggressionPct: 80 },
        MOMENTUM: { weight: 70, aggressionPct: 85 },
        MEAN_REVERSION: { weight: 65, aggressionPct: 45 },
      },
    },
  },
  WHALE_ACCUMULATION: {
    label: 'Whale Accumulation',
    description: 'Large institutional buyers steadily absorbing supply with mild upward drift.',
    patch: {
      regime: 'WHALE_ACCUMULATION',
      intervalMs: 400,
      driftBpsPerTick: 5,
      volatilityMultiplier: 1.1,
      spreadTicks: 2,
      inventorySkewFactor: 0.6,
      personaOverrides: {
        WHALE: { weight: 55, buyBiasPct: 90, aggressionPct: 70 },
        RETAIL: { buyBiasPct: 45, aggressionPct: 30 },
        MOMENTUM: { weight: 40 },
      },
    },
  },
  SIDEWAYS_CHOP: {
    label: 'Sideways Chop',
    description: 'Range-bound market where Mean-Reversion dominates and keeps price near fair value.',
    patch: {
      regime: 'SIDEWAYS_CHOP',
      intervalMs: 500,
      driftBpsPerTick: 0,
      volatilityMultiplier: 0.7,
      spreadTicks: 1,
      inventorySkewFactor: 0.5,
      personaOverrides: {
        WHALE: { weight: 5 },
        MOMENTUM: { weight: 15 },
        MEAN_REVERSION: { weight: 85, aggressionPct: 40 },
        RETAIL: { buyBiasPct: 50 },
      },
    },
  },
};
