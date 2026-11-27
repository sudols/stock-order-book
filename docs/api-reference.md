# API Reference

The backend exposes a **tRPC** API for actions (Mutations) and state retrieval (Queries), and uses **Socket.io** for real-time updates.

## Shared Types (`@orderbook/shared`)

All data structures are shared between client and server to ensure type safety.

### `Order`

```typescript
interface Order {
	id: string;
	userId: string;
	side: 'buy' | 'sell';
	price: number;
	quantity: number;
	timestamp: number;
}
```

### `Trade`

```typescript
interface Trade {
	id: string;
	buyOrderId: string;
	sellOrderId: string;
	price: number;
	quantity: number;
	timestamp: number;
}
```

### `Portfolio`

```typescript
interface Portfolio {
	usd: number; // Cash balance
	stocks: number; // Stock holdings
}
```

---

## tRPC Endpoints

All endpoints require a Firebase ID token for authentication.

### Mutations (Actions)

#### `placeOrder`

Places a new limit order on the book.

- **Input**:
  - `token`: Firebase ID token
  - `side`: `'buy' | 'sell'`
  - `price`: `number` (Must be positive)
  - `quantity`: `number` (Must be positive)
- **Output**:
  - `success`: `{ trades: Trade[], remainingOrder: Order | null }`
  - `error`: `string` (e.g., "Insufficient funds")

#### `cancelOrder`

Cancels an existing open order.

- **Input**:
  - `token`: Firebase ID token
  - `orderId`: `string`
- **Output**:
  - `success`: `Order` (The cancelled order)
  - `error`: `string`

### Queries (Data Retrieval)

#### `getPortfolio`

Retrieves the authenticated user's balance.

- **Input**: `{ token: string }`
- **Output**: `Portfolio`

#### `getOrderBook`

Retrieves the current state of the order book (Top 10 bids/asks).

- **Input**: `void`
- **Output**: `OrderBookSnapshot`

---

## REST Endpoints

### `POST /api/verify-turnstile`

Verifies a Cloudflare Turnstile client token against `https://challenges.cloudflare.com/turnstile/v0/siteverify` using `TURNSTILE_SECRET_KEY` before Firebase sign-in/sign-up proceeds in [`AuthGate.tsx`](../packages/client/src/components/AuthGate.tsx).

- **Request Body**: `{ token: string }`
- **Response (`200`)**: `{ success: true }`
- **Error (`400` / `500`)**: `{ success: false, error: string }`

---

## Real-time Events (Socket.io)

### `orderbookSnapshot`

Sent on initial connection and when subscribing to a symbol (`subscribe`). Contains `bids`, `asks`, `priceHistory`, `obi`, `recentTrades`, `ltp`, and `timestamp`.

### `orderbookUpdate`

Broadcasted to `orderbook:<symbol>` at the configurable fixed market-feed conflation interval (`broadcastIntervalMs`, default `250ms`, range `50–5000ms` via `engineLab.updateMarketFeed`).

- **Payload**:
  ```typescript
  {
    symbol: string;
    bids: Order[]; // Top 10 bids
    asks: Order[]; // Top 10 asks
    obi?: OBIMetrics;
    timestamp: number;
  }
  ```

### `priceHistoryDelta` & `priceHistoryBatch`

Broadcasted to `priceHistory:<symbol>` on trade executions. Under the fixed-interval market feed broadcaster, intra-window fills are conflated to at most 40 representative points (preserving opening, min, max, and exact closing LTP) and flushed once per `broadcastIntervalMs` via `priceHistoryBatch` (`{ symbol: string; items: PriceHistoryItem[] }`).

### `tradeExecuted` & `tradeBatch`

Broadcasted to `trades:<symbol>`. During bursts, executed trades are conflated into up to 25 newest fills per window tick via `tradeBatch` (`{ symbol: string; trades: Trade[] }`), alongside a single `symbolTickerUpdate` on the `tickers` room.
