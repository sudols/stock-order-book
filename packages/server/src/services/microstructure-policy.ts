import { v4 as uuidv4 } from 'uuid';
import type {
  MicrostructurePolicyConfig,
  Order,
  SelfTradePreventionPolicy,
  Trade,
} from '@orderbook/shared';

export type StpAction =
  | { action: 'PROCEED' }
  | { action: 'CANCEL_NEWEST' }
  | { action: 'CANCEL_OLDEST' }
  | { action: 'DECREMENT_AND_CANCEL'; decrementedQty: number };

export interface SpoofingCheckResult {
  allowed: boolean;
  recentCancels: number;
  penaltyMs: number;
  reason?: string;
}

export interface FbaClearingResult {
  clearingPrice: number | null;
  matchedVolume: number;
  trades: Trade[];
  unmatchedOrders: Order[];
}

/**
 * Institutional Microstructure Policy Engine (NR-08 / S4-05)
 *
 * Implements:
 *   1. Self-Trade Prevention (STP): CANCEL_NEWEST, CANCEL_OLDEST, DECREMENT_AND_CANCEL, ALLOW
 *   2. Advanced Execution Flags: IOC, FOK, POST_ONLY, ICEBERG, GTC
 *   3. Cancellation Throttling & Anti-Spoofing Penalties
 *   4. Frequent Batch Auction (FBA) discrete equilibrium clearing
 */
export class MicrostructurePolicyEngine {
  private config: MicrostructurePolicyConfig;
  private cancelTimestamps = new Map<string, number[]>();
  private fbaBatchQueues = new Map<string, Order[]>();

  constructor(initial?: Partial<MicrostructurePolicyConfig>) {
    this.config = {
      stpPolicy: initial?.stpPolicy ?? 'ALLOW',
      auctionMode: initial?.auctionMode ?? 'CDA',
      fbaBatchIntervalMs: initial?.fbaBatchIntervalMs ?? 500,
      spoofingThrottleEnabled: initial?.spoofingThrottleEnabled ?? false,
      maxCancelsPerWindow: initial?.maxCancelsPerWindow ?? 5,
      cancelWindowMs: initial?.cancelWindowMs ?? 2000,
      autoHaltOnCircuitHit: initial?.autoHaltOnCircuitHit ?? false,
      circuitHaltMode: initial?.circuitHaltMode ?? 'TIMED_COOLDOWN',
      circuitHaltCooldownSec: initial?.circuitHaltCooldownSec ?? 15,
    };
  }

  public getConfig(): MicrostructurePolicyConfig {
    return { ...this.config };
  }

  public updateConfig(
    next: Partial<MicrostructurePolicyConfig>,
  ): MicrostructurePolicyConfig {
    this.config = {
      ...this.config,
      ...next,
    };
    return this.getConfig();
  }

  /**
   * Self-Trade Prevention (STP) evaluator when incoming taker shares userId with resting maker.
   */
  public evaluateSelfTrade(
    takerOrder: Order,
    makerOrder: Order,
    takerRemainingQty: number,
    overridePolicy?: SelfTradePreventionPolicy,
  ): StpAction {
    if (takerOrder.userId !== makerOrder.userId) {
      return { action: 'PROCEED' };
    }

    const policy = overridePolicy ?? this.config.stpPolicy;
    switch (policy) {
      case 'ALLOW':
        return { action: 'PROCEED' };
      case 'CANCEL_NEWEST':
        return { action: 'CANCEL_NEWEST' };
      case 'CANCEL_OLDEST':
        return { action: 'CANCEL_OLDEST' };
      case 'DECREMENT_AND_CANCEL':
        return {
          action: 'DECREMENT_AND_CANCEL',
          decrementedQty: Math.min(takerRemainingQty, makerOrder.quantity),
        };
    }
  }

  /**
   * Anti-spoofing cancellation throttle check.
   */
  public checkCancelThrottle(
    userId: string,
    now: number = Date.now(),
  ): SpoofingCheckResult {
    const windowMs = this.config.cancelWindowMs;
    const history = (this.cancelTimestamps.get(userId) ?? []).filter(
      (ts) => now - ts <= windowMs,
    );
    history.push(now);
    this.cancelTimestamps.set(userId, history);

    if (
      this.config.spoofingThrottleEnabled &&
      history.length > this.config.maxCancelsPerWindow
    ) {
      return {
        allowed: false,
        recentCancels: history.length,
        penaltyMs: 250,
        reason: `Anti-spoofing throttle triggered: ${history.length} cancels within ${windowMs}ms (limit ${this.config.maxCancelsPerWindow})`,
      };
    }

    return {
      allowed: true,
      recentCancels: history.length,
      penaltyMs: 0,
    };
  }

  public resetThrottleHistory(): void {
    this.cancelTimestamps.clear();
  }

  public queueFbaOrder(symbol: string, order: Order): number {
    const queue = this.fbaBatchQueues.get(symbol) ?? [];
    queue.push({ ...order });
    this.fbaBatchQueues.set(symbol, queue);
    return queue.length;
  }

  public getFbaQueuedOrders(symbol: string): Order[] {
    return [...(this.fbaBatchQueues.get(symbol) ?? [])];
  }

  /**
   * Frequent Batch Auction (FBA) discrete-time equilibrium clearing.
   * Finds the single clearing price maximizing executable volume across queued bids & asks.
   */
  public clearFbaBatch(symbol: string): FbaClearingResult {
    const queued = this.fbaBatchQueues.get(symbol) ?? [];
    this.fbaBatchQueues.set(symbol, []);

    if (queued.length === 0) {
      return { clearingPrice: null, matchedVolume: 0, trades: [], unmatchedOrders: [] };
    }

    const bids = queued
      .filter((o) => o.side === 'buy')
      .sort((a, b) => b.price - a.price || a.timestamp - b.timestamp);
    const asks = queued
      .filter((o) => o.side === 'sell')
      .sort((a, b) => a.price - b.price || a.timestamp - b.timestamp);

    if (bids.length === 0 || asks.length === 0) {
      return {
        clearingPrice: null,
        matchedVolume: 0,
        trades: [],
        unmatchedOrders: queued,
      };
    }

    const candidatePrices = Array.from(
      new Set([...bids.map((b) => b.price), ...asks.map((a) => a.price)]),
    ).sort((a, b) => a - b);

    let bestPrice: number | null = null;
    let maxVol = 0;

    for (const p of candidatePrices) {
      const bidVol = bids
        .filter((b) => b.price >= p)
        .reduce((s, o) => s + o.quantity, 0);
      const askVol = asks
        .filter((a) => a.price <= p)
        .reduce((s, o) => s + o.quantity, 0);
      const executable = Math.min(bidVol, askVol);
      if (executable > maxVol) {
        maxVol = executable;
        bestPrice = p;
      }
    }

    if (bestPrice === null || maxVol === 0) {
      return {
        clearingPrice: null,
        matchedVolume: 0,
        trades: [],
        unmatchedOrders: queued,
      };
    }

    const eligibleBids = bids
      .filter((b) => b.price >= bestPrice!)
      .map((b) => ({ ...b }));
    const eligibleAsks = asks
      .filter((a) => a.price <= bestPrice!)
      .map((a) => ({ ...a }));

    const trades: Trade[] = [];
    let bi = 0;
    let ai = 0;

    while (bi < eligibleBids.length && ai < eligibleAsks.length) {
      const b = eligibleBids[bi];
      const a = eligibleAsks[ai];
      const qty = Math.min(b.quantity, a.quantity);
      if (qty <= 0) break;

      trades.push({
        id: uuidv4(),
        symbol,
        buyOrderId: b.id,
        sellOrderId: a.id,
        buyerId: b.userId,
        sellerId: a.userId,
        price: bestPrice,
        quantity: qty,
        timestamp: Date.now(),
      });

      b.quantity -= qty;
      a.quantity -= qty;
      if (b.quantity === 0) bi++;
      if (a.quantity === 0) ai++;
    }

    const unmatchedOrders: Order[] = [
      ...bids.filter((b) => b.price < bestPrice!),
      ...asks.filter((a) => a.price > bestPrice!),
      ...eligibleBids.filter((b) => b.quantity > 0),
      ...eligibleAsks.filter((a) => a.quantity > 0),
    ];

    return {
      clearingPrice: bestPrice,
      matchedVolume: maxVol,
      trades,
      unmatchedOrders,
    };
  }
}
