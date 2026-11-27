import { DEFAULT_MARKET_PARAMS, type Order } from '@orderbook/shared';
import { useStore } from '../store';
import { formatInstrumentPrice, getCurrencySymbol } from '../lib/format';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { PriceChart } from './PriceChart';
import { OBIGauge } from './OBIGauge';

export function OrderBookView() {
	const activeSymbol = useStore((s) => s.activeSymbol);
	const marketParams = useStore((s) => s.marketParams);
	const tickers = useStore((s) => s.tickers);
	const bids = useStore((s) => s.bids);
	const asks = useStore((s) => s.asks);
	const recentTrades = useStore((s) => s.recentTrades);
	const isPlaybackMode = useStore((s) => s.isPlaybackMode);
	const highlightedOrderIds = useStore((s) => s.highlightedOrderIds);

	const activeParams =
		marketParams[activeSymbol] ?? DEFAULT_MARKET_PARAMS[activeSymbol];
	const activeTicker = tickers[activeSymbol];
	const currency = getCurrencySymbol(activeSymbol);
	const tickSize = activeParams?.tickSize || 0.05;

	// Cluster active order book depth ladder into updated tick increments (S4-05)
	const clusterLevels = (orders: Order[], side: 'buy' | 'sell'): Order[] => {
		if (!tickSize || tickSize <= 0) return orders;
		const buckets = new Map<number, Order>();
		for (const o of orders) {
			const snapped =
				side === 'buy'
					? Number((Math.floor(o.price / tickSize + 1e-9) * tickSize).toFixed(2))
					: Number((Math.ceil(o.price / tickSize - 1e-9) * tickSize).toFixed(2));
			const existing = buckets.get(snapped);
			if (existing) {
				existing.quantity += o.quantity;
			} else {
				buckets.set(snapped, { ...o, price: snapped });
			}
		}
		return Array.from(buckets.values()).sort((a, b) =>
			side === 'buy' ? b.price - a.price : a.price - b.price,
		);
	};

	const clusteredBids = clusterLevels(bids, 'buy');
	const clusteredAsks = clusterLevels(asks, 'sell');

	const maxQty = Math.max(
		...clusteredBids.map((o) => o.quantity),
		...clusteredAsks.map((o) => o.quantity),
		1,
	);

	return (
		<Card>
			<CardHeader className="pb-3">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div className="flex items-center gap-2">
						<CardTitle className="text-lg">Order Book</CardTitle>
						<Badge variant="outline" className="font-mono text-xs">
							{activeSymbol} · {activeParams?.companyName || activeSymbol}
						</Badge>
						{isPlaybackMode && (
							<Badge variant="secondary" className="bg-amber-500/20 text-amber-800 dark:text-amber-200 font-mono text-[11px]">
								REPLAY
							</Badge>
						)}
					</div>
					<div className="flex items-center gap-2 font-mono text-xs">
						<span className="text-muted-foreground">LTP:</span>
						<span className="font-semibold text-foreground">
							{activeTicker?.ltp !== null && activeTicker?.ltp !== undefined
								? formatInstrumentPrice(activeTicker.ltp, activeSymbol)
								: '—'}
						</span>
					</div>
				</div>
			</CardHeader>
			<CardContent className="space-y-3">
				<PriceChart />
				<OBIGauge />

				<div className="grid grid-cols-3 gap-2 px-2 text-xs font-medium text-muted-foreground">
					<span>Price ({currency})</span>
					<span className="text-center">Qty</span>
					<span className="text-right">Total ({currency})</span>
				</div>

				<div className="space-y-1">
					{[...clusteredAsks].reverse().map((order) => (
						<OrderRow
							key={`${order.id}-${order.price}`}
							order={order}
							side="sell"
							maxQty={maxQty}
							highlighted={highlightedOrderIds.includes(order.id)}
						/>
					))}
					{clusteredAsks.length === 0 && (
						<div className="py-2 text-center text-sm text-muted-foreground">
							No asks for {activeSymbol}
						</div>
					)}
				</div>

				<Separator />

				<div className="flex items-center justify-between px-2 text-xs">
					<span className="text-muted-foreground">Spread (Tick ₹{tickSize.toFixed(2)})</span>
					<span className="font-mono font-medium">
						{clusteredBids.length > 0 && clusteredAsks.length > 0
							? `${currency}${(clusteredAsks[0].price - clusteredBids[0].price).toFixed(2)}`
							: '—'}
					</span>
				</div>

				<Separator />

				<div className="space-y-1">
					{clusteredBids.map((order) => (
						<OrderRow
							key={`${order.id}-${order.price}`}
							order={order}
							side="buy"
							maxQty={maxQty}
							highlighted={highlightedOrderIds.includes(order.id)}
						/>
					))}
					{clusteredBids.length === 0 && (
						<div className="py-2 text-center text-sm text-muted-foreground">
							No bids for {activeSymbol}
						</div>
					)}
				</div>

				<Separator />

				{/* Recent Trades Stream (FR-04 / S3-04) */}
				<section aria-label={`Recent trades for ${activeSymbol}`} className="space-y-2 pt-1">
					<div className="flex items-center justify-between px-1">
						<h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
							Recent Trades ({activeSymbol})
						</h2>
						<span className="font-mono text-[11px] text-muted-foreground">
							{recentTrades.length} {recentTrades.length === 1 ? 'fill' : 'fills'}
						</span>
					</div>

					{recentTrades.length === 0 ? (
						<div className="rounded-md border border-dashed py-3 text-center text-xs text-muted-foreground">
							No recent trades for {activeSymbol} yet
						</div>
					) : (
						<div className="max-h-44 overflow-y-auto rounded-md border bg-muted/15">
							<div className="grid grid-cols-3 gap-2 border-b bg-muted/30 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground">
								<span>Time</span>
								<span className="text-right">Price ({currency})</span>
								<span className="text-right">Qty</span>
							</div>
							<div className="divide-y divide-border/50">
								{recentTrades.map((trade) => (
									<div
										key={trade.id}
										className="grid grid-cols-3 gap-2 px-2.5 py-1.5 font-mono text-xs tabular-nums"
									>
										<span className="text-muted-foreground">
											{new Date(trade.timestamp).toLocaleTimeString([], {
												hour: '2-digit',
												minute: '2-digit',
												second: '2-digit',
											})}
										</span>
										<span className="text-right font-medium text-foreground">
											{formatInstrumentPrice(trade.price, activeSymbol)}
										</span>
										<span className="text-right text-muted-foreground">
											{trade.quantity}
										</span>
									</div>
								))}
							</div>
						</div>
					)}
				</section>
			</CardContent>
		</Card>
	);
}

function OrderRow({
	order,
	side,
	maxQty,
	highlighted = false,
}: {
	order: Order;
	side: 'buy' | 'sell';
	maxQty: number;
	highlighted?: boolean;
}) {
	const depthPct = (order.quantity / maxQty) * 100;
	const isBid = side === 'buy';

	return (
		<div
			className={`relative overflow-hidden rounded-md border transition-colors ${
				highlighted
					? 'border-amber-500/80 bg-amber-500/10 ring-1 ring-amber-500/40'
					: 'border-transparent hover:bg-accent/30'
			}`}
		>
			<div
				className={isBid ? 'absolute inset-y-0 left-0 bg-emerald-500/10' : 'absolute inset-y-0 right-0 bg-rose-500/10'}
				style={{ width: `${depthPct}%` }}
			/>
			<div className="relative grid grid-cols-3 gap-2 px-2 py-1.5 text-sm font-mono">
				<span className={isBid ? 'font-medium text-emerald-600' : 'font-medium text-rose-600'}>
					{order.price.toFixed(2)}
				</span>
				<span className="text-center text-muted-foreground">{order.quantity}</span>
				<span className="text-right text-muted-foreground">
					{(order.price * order.quantity).toFixed(2)}
				</span>
			</div>
		</div>
	);
}
