import type { Order, Trade } from '../types.js';

export type WalEventType = 'ORDER_PLACED' | 'MATCH' | 'CANCEL';

export interface WalOrderPlacedPayload {
  order: Order;
  resting: boolean;
}

export interface WalMatchPayload {
  trade: Trade;
  makerOrderId: string;
  takerOrderId: string;
  makerRemainingAfter: number;
  takerRemainingAfter: number;
  takerSide: 'buy' | 'sell';
  restRemainingTaker?: Order;
}

export interface WalCancelPayload {
  orderId: string;
  userId: string;
  symbol: string;
  price: number;
  side: 'buy' | 'sell';
  cancelledQuantity: number;
}

export type WalEventPayload =
  | WalOrderPlacedPayload
  | WalMatchPayload
  | WalCancelPayload;

export interface WalEventRecord {
  eventId?: number;
  symbolId: string;
  eventType: WalEventType;
  payload: WalEventPayload;
  sequenceNo: number;
  createdAt?: string;
}

export interface WalRecoveryReport {
  recoveredCount: number;
  previousSequenceNo: number;
  latestSequenceNo: number;
  durationMs: number;
  bookSizes: Record<string, number>;
}
