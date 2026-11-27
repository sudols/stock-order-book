export type PriceIndexType =
  | 'RED_BLACK_TREE'
  | 'BINARY_SEARCH_ARRAY'
  | 'BINARY_HEAP'
  | 'NAIVE_ARRAY';

export type IntraPriceQueueType =
  | 'DOUBLY_LINKED_LIST'
  | 'RING_BUFFER'
  | 'ARRAY_SLICE';

export type SelfTradePreventionPolicy =
  | 'ALLOW'
  | 'CANCEL_NEWEST'
  | 'CANCEL_OLDEST'
  | 'DECREMENT_AND_CANCEL';

export type AuctionMode = 'CDA' | 'FBA';

export type CircuitHaltMode = 'MANUAL_RESUME' | 'TIMED_COOLDOWN';

export type ExecutionFlag = 'GTC' | 'IOC' | 'FOK' | 'POST_ONLY' | 'ICEBERG';

export type JitterDistribution = 'NONE' | 'UNIFORM' | 'GAUSSIAN';

export type LabScenarioType =
  | 'LATENCY_ARBITRAGE'
  | 'SPOOFING_FLOOD'
  | 'FLASH_CRASH';

export interface DataStructureConfig {
  priceIndex: PriceIndexType;
  intraPriceQueue: IntraPriceQueueType;
}

export interface LatencyInjectionConfig {
  wireDelayMs: number; // 0 to 250ms
  jitterMs: number; // 0 to 100ms
  jitterDistribution: JitterDistribution;
  speedBumpEnabled: boolean; // Asymmetric IEX-style speed bump on aggressive orders
  speedBumpMs: number; // e.g., 10ms (or 0.35ms)
  diskStallMs: number; // 0 to 50ms simulated fsync delay
}

export interface MicrostructurePolicyConfig {
  stpPolicy: SelfTradePreventionPolicy;
  auctionMode: AuctionMode;
  fbaBatchIntervalMs: number;
  spoofingThrottleEnabled: boolean;
  maxCancelsPerWindow: number;
  cancelWindowMs: number;
  /** Automatically halt trading when a trade hits lowerBand or upperBand */
  autoHaltOnCircuitHit: boolean;
  /** Behavior on auto-halt: stay halted until manual resume or auto-resume after cooldown */
  circuitHaltMode: CircuitHaltMode;
  /** Cooldown duration in seconds when circuitHaltMode === 'TIMED_COOLDOWN' (5–120s) */
  circuitHaltCooldownSec: number;
}

export interface MarketFeedConfig {
  /** Fixed server-to-client WebSocket broadcast / conflation interval in ms (50–5000ms) */
  broadcastIntervalMs: number;
  /** Fixed number of price points displayed in the frontend trading chart window (20–400) */
  chartWindowSize: number;
}

export interface EngineLabConfig {
  dataStructures: DataStructureConfig;
  latency: LatencyInjectionConfig;
  microstructure: MicrostructurePolicyConfig;
  feed: MarketFeedConfig;
}

export const DEFAULT_ENGINE_LAB_CONFIG: EngineLabConfig = {
  dataStructures: {
    priceIndex: 'BINARY_SEARCH_ARRAY',
    intraPriceQueue: 'ARRAY_SLICE',
  },
  latency: {
    wireDelayMs: 0,
    jitterMs: 0,
    jitterDistribution: 'NONE',
    speedBumpEnabled: false,
    speedBumpMs: 10,
    diskStallMs: 0,
  },
  microstructure: {
    stpPolicy: 'ALLOW',
    auctionMode: 'CDA',
    fbaBatchIntervalMs: 500,
    spoofingThrottleEnabled: false,
    maxCancelsPerWindow: 5,
    cancelWindowMs: 2000,
    autoHaltOnCircuitHit: false,
    circuitHaltMode: 'TIMED_COOLDOWN',
    circuitHaltCooldownSec: 15,
  },
  feed: {
    broadcastIntervalMs: 250,
    chartWindowSize: 100,
  },
};

export interface HotSwapReport {
  symbol: string;
  previous: DataStructureConfig;
  current: DataStructureConfig;
  migratedOrders: number;
  droppedOrders: number;
  durationUs: number;
}

export interface EngineBenchmarkResult {
  orderCount: number;
  config: DataStructureConfig;
  totalDurationMs: number;
  ordersPerSec: number;
  avgLatencyUs: number;
  p99LatencyUs: number;
  memoryDeltaKb: number;
}

export interface LabScenarioEvent {
  step: number;
  actor: string;
  action: string;
  latencyMs: number;
  detail: string;
}

export interface LabScenarioResult {
  scenario: LabScenarioType;
  symbol: string;
  speedBumpEnabled: boolean;
  summary: string;
  metrics: Record<string, string | number | boolean>;
  timeline: LabScenarioEvent[];
}
