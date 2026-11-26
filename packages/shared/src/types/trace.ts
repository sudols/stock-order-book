/**
 * "Glass-Box" Execution Trace & Collision Tree Types (NR-01 / S3-02)
 */

export interface CollisionNode {
  tradeId: string;
  makerOrderId: string;
  makerUserId: string;
  makerAlias: string;
  price: number;
  filledQuantity: number;
  makerRemainingAfter: number;
  queueRank: number;
  tierIndex: number;
  subtotal: number;
}

export interface CollisionTier {
  tierIndex: number;
  price: number;
  totalQuantity: number;
  tierSubtotal: number;
  makers: CollisionNode[];
}

export interface ExecutionTrace {
  traceId: string;
  symbol: string;
  takerOrderId: string;
  takerUserId: string;
  takerSide: 'buy' | 'sell';
  takerOrderType: 'LIMIT' | 'MARKET';
  requestedQuantity: number;
  filledQuantity: number;
  remainingQuantity: number;
  bestPrice: number;
  vwap: number;
  slippage: number;
  slippagePct: number;
  totalValue: number;
  tiers: CollisionTier[];
  nodes: CollisionNode[];
  timestamp: number;
  transactionId?: string;
}
