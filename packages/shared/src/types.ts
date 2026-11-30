// ─── Order ───────────────────────────────────────────────
export interface Order {
  id: string;
  userId: string;
  symbol?: string;
  side: 'buy' | 'sell';
  price: number;
  quantity: number;
  timestamp: number;
  orderType?: 'LIMIT' | 'MARKET';
  execFlag?: 'GTC' | 'IOC' | 'FOK' | 'POST_ONLY' | 'ICEBERG';
  displayQuantity?: number;
  icebergReserve?: number;
}

// ─── Trade ───────────────────────────────────────────────
export interface Trade {
  id: string;
  symbol?: string;
  buyOrderId: string;
  sellOrderId: string;
  buyerId: string;
  sellerId: string;
  price: number;
  quantity: number;
  timestamp: number;
}

// ─── Portfolio ───────────────────────────────────────────
export interface Portfolio {
  usd: number;
  stocks: number;
  cashBalance?: number;
  lockedCash?: number;
  holdings?: Record<string, { quantity: number; lockedQuantity: number }>;
}

// ─── Price History ───────────────────────────────────────
export interface PriceHistoryItem {
  time: string;
  price: number;
  symbol?: string;
  timestamp?: number;
  seq?: number;
}

// ─── OrderBook Imbalance (NR-07 / S3-03) ────────────────
export interface OBIMetrics {
  symbol: string;
  obi: number;          // (V_bid - V_ask) / (V_bid + V_ask) in [-1.0, +1.0]
  bidVolumeTop5: number;
  askVolumeTop5: number;
  levelsUsed: number;   // 5
  timestamp: number;
}

// ─── Symbol Ticker (FR-04 / S3-04) ───────────────────────
export interface SymbolTicker {
  symbol: string;
  ltp: number | null;
  basePrice: number;
  change: number;
  changePct: number;
  lowerBand: number;
  upperBand: number;
  timestamp: number;
}

// ─── OrderBook Snapshot (sent to clients) ────────────────
export interface OrderBookSnapshot {
  symbol?: string;
  bids: Order[];
  asks: Order[];
  priceHistory: PriceHistoryItem[];
  obi?: OBIMetrics;
  recentTrades?: Trade[];
  ltp?: number | null;
  timestamp: number;
}

// ─── OrderBook Update (sent to clients on every change) ──────
export interface OrderBookUpdate {
  symbol?: string;
  bids: Order[];
  asks: Order[];
  obi?: OBIMetrics;
  timestamp: number;
}

// ─── Market Parameters (FR-04) ───────────────────────────
export interface MarketParams {
  symbol: string;
  companyName?: string;
  tickSize: number;       // e.g. 0.05
  lotSize: number;        // e.g. 1
  basePrice: number;      // e.g. 3500.00
  circuitLimitPct: number; // e.g. 10.00 representing ±10%
  isHalted?: boolean;
  haltReason?: string;
  haltResumeAt?: number | null;
}

export const SUPPORTED_SYMBOLS = ['TSLA', 'TCS', 'INFY', 'RELIANCE', 'HDFCBANK'] as const;
export type SupportedSymbol = (typeof SUPPORTED_SYMBOLS)[number];

export const DEFAULT_MARKET_PARAMS: Record<SupportedSymbol, MarketParams> = {
  TSLA: {
    symbol: 'TSLA',
    companyName: 'Tesla Inc',
    tickSize: 0.01,
    lotSize: 1,
    basePrice: 197.0,
    circuitLimitPct: 20.0,
    isHalted: false,
  },
  TCS: {
    symbol: 'TCS',
    companyName: 'Tata Consultancy Services Ltd',
    tickSize: 0.05,
    lotSize: 1,
    basePrice: 3500.0,
    circuitLimitPct: 10.0,
    isHalted: false,
  },
  INFY: {
    symbol: 'INFY',
    companyName: 'Infosys Ltd',
    tickSize: 0.05,
    lotSize: 1,
    basePrice: 1500.0,
    circuitLimitPct: 10.0,
    isHalted: false,
  },
  RELIANCE: {
    symbol: 'RELIANCE',
    companyName: 'Reliance Industries Ltd',
    tickSize: 0.05,
    lotSize: 1,
    basePrice: 2500.0,
    circuitLimitPct: 10.0,
    isHalted: false,
  },
  HDFCBANK: {
    symbol: 'HDFCBANK',
    companyName: 'HDFC Bank Ltd',
    tickSize: 0.05,
    lotSize: 1,
    basePrice: 1600.0,
    circuitLimitPct: 10.0,
    isHalted: false,
  },
};

// ─── Result type for error handling ──────────────────────
export type Result<T, E = string> =
  | { success: T; error?: never }
  | { success?: never; error: E };

// ─── Order Book Depth Level (NR-02, NR-07) ─────────────────
export interface DepthLevel {
  price: number;
  quantity: number;
  orderCount: number;
  cumulativeVolume: number;
}

// ─── Dual-Engine Latency Telemetry (NR-04 / S4-03) ───────
export interface ExecutionTelemetry {
  symbol: string;
  tradeId: string;
  matchingLatencyNs: number;
  matchingLatencyUs: number;
  dbSettlementLatencyMs: number;
  walPersistLatencyMs?: number;
  injectedDelayMs?: number;
  networkLatencyMs?: number;
  serverBroadcastTimestamp: number;
  totalEngineLatencyMs: number;
  tradeCount: number;
  timestamp: number;
}

// ─── AI Tutor Types (NR-02) ───────────────────────────────
export interface ToolCallAudit {
  id: string;
  toolName: string;
  args: Record<string, any>;
  result?: any;
  executionTimeMs: number;
  timestamp: number;
}

export interface AITutorResponse {
  answer: string;
  symbol: string;
  toolAudit: ToolCallAudit[];
  usedTools: string[];
  latencyMs: number;
  model: string;
}

export * from './types/trace.js';
export * from './types/wal.js';
export * from './types/engine-lab.js';
export * from './types/bots.js';

// ─── SEO & Growth Hacking Contracts ───────────────────────
export type GrowthStage =
  | 'acquisition_view'
  | 'activation_interact'
  | 'activation_auth_open'
  | 'activation_signup'
  | 'activation_first_trade'
  | 'retention_replay';

export interface GrowthEventInput {
  stage: GrowthStage;
  path: string;
  symbol?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  referrer?: string;
  sessionId: string;
  meta?: Record<string, string | number | boolean>;
}

export interface GrowthEventRecord extends GrowthEventInput {
  id: string;
  timestamp: number;
}

export interface GrowthFunnelSummary {
  totalSessions: number;
  stageCounts: Record<GrowthStage, number>;
  conversionRates: {
    visitorToInteractPct: number;
    visitorToSignupPct: number;
    signupToFirstTradePct: number;
    visitorToReplayPct: number;
  };
  topUtmSources: Array<{
    source: string;
    medium: string;
    sessions: number;
    signups: number;
  }>;
  topLandingPaths: Array<{
    path: string;
    views: number;
  }>;
  recentEvents: GrowthEventRecord[];
}

export interface RouteSeoMeta {
  path: string;
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  keywords: string[];
  ogType: 'website' | 'article';
  ogUrl: string;
  ogTitle: string;
  ogDescription: string;
  jsonLd: Array<Record<string, unknown>>;
}


