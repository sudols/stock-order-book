import type {
  OBIMetrics,
  Order,
  PriceHistoryItem,
  Trade,
  WalCancelPayload,
  WalEventRecord,
  WalMatchPayload,
  WalOrderPlacedPayload,
} from '@orderbook/shared';

export interface ReplayedBookState {
  bids: Order[];
  asks: Order[];
  obi: OBIMetrics;
  recentTrades: Trade[];
  priceHistory: PriceHistoryItem[];
  ltp: number | null;
  highlightedOrderIds: string[];
  activeEvent: WalEventRecord | null;
  eventSummary: string;
}

function sortBidsDesc(orders: Order[]): Order[] {
  return [...orders].sort((a, b) => {
    if (b.price !== a.price) return b.price - a.price;
    return a.timestamp - b.timestamp;
  });
}

function sortAsksAsc(orders: Order[]): Order[] {
  return [...orders].sort((a, b) => {
    if (a.price !== b.price) return a.price - b.price;
    return a.timestamp - b.timestamp;
  });
}

function computeTop5OBI(symbol: string, bids: Order[], asks: Order[]): OBIMetrics {
  const aggregateTop5 = (sorted: Order[]) => {
    const levels = new Map<number, number>();
    for (const o of sorted) {
      if (!levels.has(o.price) && levels.size >= 5) break;
      levels.set(o.price, (levels.get(o.price) ?? 0) + o.quantity);
    }
    let total = 0;
    for (const qty of levels.values()) total += qty;
    return total;
  };

  const bidVolumeTop5 = aggregateTop5(bids);
  const askVolumeTop5 = aggregateTop5(asks);
  const denom = bidVolumeTop5 + askVolumeTop5;
  const obi =
    denom === 0 ? 0 : Number(((bidVolumeTop5 - askVolumeTop5) / denom).toFixed(4));

  return {
    symbol,
    obi,
    bidVolumeTop5,
    askVolumeTop5,
    levelsUsed: 5,
    timestamp: Date.now(),
  };
}

/**
 * Deterministically reconstructs the exact order book, OBI, recent trades, and price history
 * at `targetIndex` (0-based) within a sequential WAL event stream.
 */
export function reconstructBookStateAtIndex(
  symbol: string,
  events: WalEventRecord[],
  targetIndex: number,
  initialOrders: Order[] = [],
): ReplayedBookState {
  const ordersMap = new Map<string, Order>();
  for (const o of initialOrders) {
    ordersMap.set(o.id, { ...o });
  }

  let recentTrades: Trade[] = [];
  const priceHistory: PriceHistoryItem[] = [];
  let ltp: number | null = null;
  let highlightedOrderIds: string[] = [];
  let activeEvent: WalEventRecord | null = null;
  let eventSummary = 'Start of replay stream';

  const clampedIndex = Math.min(targetIndex, events.length - 1);

  for (let i = 0; i <= clampedIndex; i++) {
    const ev = events[i];
    if (!ev) continue;
    const isCurrent = i === clampedIndex;
    if (isCurrent) {
      activeEvent = ev;
      highlightedOrderIds = [];
    }

    switch (ev.eventType) {
      case 'ORDER_PLACED': {
        const payload = ev.payload as WalOrderPlacedPayload;
        if (!payload?.order) break;
        const o = payload.order;
        if (payload.resting !== false) {
          ordersMap.set(o.id, { ...o });
        }
        if (isCurrent) {
          highlightedOrderIds = [o.id];
          eventSummary = `${o.side.toUpperCase()} ${o.orderType || 'LIMIT'} ${o.quantity} @ ${o.price.toFixed(2)} ${payload.resting !== false ? '(Resting)' : '(Crossing)'}`;
        }
        break;
      }

      case 'MATCH': {
        const payload = ev.payload as WalMatchPayload;
        if (!payload?.trade) break;

        const maker = ordersMap.get(payload.makerOrderId);
        if (maker) {
          if (payload.makerRemainingAfter <= 0) {
            ordersMap.delete(payload.makerOrderId);
          } else {
            ordersMap.set(payload.makerOrderId, {
              ...maker,
              quantity: payload.makerRemainingAfter,
            });
          }
        }

        if (payload.restRemainingTaker && payload.restRemainingTaker.quantity > 0) {
          ordersMap.set(payload.restRemainingTaker.id, {
            ...payload.restRemainingTaker,
          });
        }

        const trade = payload.trade;
        const tradeTs = trade.timestamp || Date.now();
        recentTrades = [trade, ...recentTrades].slice(0, 25);
        ltp = trade.price;
        priceHistory.push({
          time: new Date(tradeTs).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          price: trade.price,
          symbol,
          timestamp: tradeTs,
          seq: i + 1,
        });

        if (isCurrent) {
          highlightedOrderIds = [payload.makerOrderId, payload.takerOrderId];
          eventSummary = `MATCH ${trade.quantity} @ ${trade.price.toFixed(2)} (Maker rem: ${payload.makerRemainingAfter})`;
        }
        break;
      }

      case 'CANCEL': {
        const payload = ev.payload as WalCancelPayload;
        if (!payload?.orderId) break;
        ordersMap.delete(payload.orderId);
        if (isCurrent) {
          highlightedOrderIds = [payload.orderId];
          eventSummary = `CANCEL ${payload.side?.toUpperCase() || ''} ${payload.cancelledQuantity} @ ${Number(payload.price || 0).toFixed(2)}`;
        }
        break;
      }
    }
  }

  const allBids = sortBidsDesc(
    Array.from(ordersMap.values()).filter((o) => o.side === 'buy'),
  );
  const allAsks = sortAsksAsc(
    Array.from(ordersMap.values()).filter((o) => o.side === 'sell'),
  );

  return {
    bids: allBids.slice(0, 10),
    asks: allAsks.slice(0, 10),
    obi: computeTop5OBI(symbol, allBids, allAsks),
    recentTrades,
    priceHistory: priceHistory.slice(-400),
    ltp,
    highlightedOrderIds,
    activeEvent,
    eventSummary,
  };
}
