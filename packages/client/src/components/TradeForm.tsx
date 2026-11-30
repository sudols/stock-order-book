import { useEffect, useState } from 'react';
import { GitBranch, ShieldAlert } from 'lucide-react';
import { DEFAULT_MARKET_PARAMS, type ExecutionFlag } from '@orderbook/shared';
import { useStore } from '../store';
import { trpc } from '../trpc';
import { formatInstrumentPrice, getCurrencySymbol } from '../lib/format';
import { trackGrowthEvent } from '../lib/growth';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';

export function TradeForm() {
	const user = useStore((s) => s.user);
	const activeSymbol = useStore((s) => s.activeSymbol);
	const marketParams = useStore((s) => s.marketParams);
	const portfolio = useStore((s) => s.portfolio);
	const setPortfolio = useStore((s) => s.setPortfolio);
	const setError = useStore((s) => s.setError);
	const setActiveExecutionTrace = useStore((s) => s.setActiveExecutionTrace);
	const addExecutionTrace = useStore((s) => s.addExecutionTrace);
	const lastTrace = useStore((s) => s.executionTraceHistory[0] ?? null);

	const activeParams =
		marketParams[activeSymbol] ?? DEFAULT_MARKET_PARAMS[activeSymbol];
	const currency = getCurrencySymbol(activeSymbol);
	const limitPct = activeParams.circuitLimitPct ?? 10.0;
	const lowerBand = Number(
		(activeParams.basePrice * (1 - limitPct / 100)).toFixed(2),
	);
	const upperBand = Number(
		(activeParams.basePrice * (1 + limitPct / 100)).toFixed(2),
	);

	const [side, setSide] = useState<'buy' | 'sell'>('buy');
	const [price, setPrice] = useState('');
	const [quantity, setQuantity] = useState('');
	const [execFlag, setExecFlag] = useState<ExecutionFlag>('GTC');
	const [displayQuantity, setDisplayQuantity] = useState('');
	const [loading, setLoading] = useState(false);
	const [feedback, setFeedback] = useState<string | null>(null);
	const lastOrderReceiptMs = useStore((s) => s.lastOrderReceiptMs);
	const setLastOrderReceiptMs = useStore((s) => s.setLastOrderReceiptMs);

	useEffect(() => {
		setPrice('');
		setQuantity('');
		setFeedback(null);
	}, [activeSymbol]);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!user) {
			trackGrowthEvent('activation_auth_open', {
				symbol: activeSymbol,
				meta: { trigger: 'trade_form', side },
			});
			useStore
				.getState()
				.openAuthModal(
					`Create a free account or sign in to submit ${side.toUpperCase()} orders on ${activeSymbol} and inspect ACID settlement traces.`,
				);
			return;
		}

		setLoading(true);
		setFeedback(null);
		setError(null);

		try {
			const token = await user.getIdToken();
			const sendStart = performance.now();
			const result = await trpc.placeOrder.mutate({
				token,
				symbol: activeSymbol,
				side,
				price: parseFloat(price),
				quantity: parseInt(quantity, 10),
				execFlag,
				...(execFlag === 'ICEBERG' && parseInt(displayQuantity, 10) > 0
					? { displayQuantity: parseInt(displayQuantity, 10) }
					: {}),
			});
			const receiptMs = Number((performance.now() - sendStart).toFixed(1));
			setLastOrderReceiptMs(receiptMs);

			if ('error' in result && result.error) {
				setError(result.error);
			} else if ('success' in result && result.success) {
				trackGrowthEvent('activation_first_trade', {
					symbol: activeSymbol,
					meta: { side, execFlag },
				});
				const trades = result.success.trades;
				const trace = result.success.executionTrace;
				if (trades.length > 0) {
					const totalQty = trades.reduce(
						(s: number, t: { quantity: number }) => s + t.quantity,
						0,
					);
					const avgPrice = trace ? trace.vwap : trades[0].price;
					setFeedback(
						`${trades.length} trade(s) executed on ${activeSymbol} - ${totalQty} shares @ ${formatInstrumentPrice(avgPrice, activeSymbol)} VWAP`,
					);
					if (trace) {
						addExecutionTrace(trace);
						setActiveExecutionTrace(trace);
					}
				} else {
					setFeedback(`Order placed on the ${activeSymbol} book`);
				}
				setPrice('');
				setQuantity('');

				const p = await trpc.getPortfolio.query({ token, symbol: activeSymbol });
				setPortfolio(p);
			}
		} catch (err: any) {
			setError(err.message || 'Something went wrong');
		} finally {
			setLoading(false);
		}
	};

	const isBuy = side === 'buy';
	const symbolHolding =
		portfolio?.holdings?.[activeSymbol]?.quantity ?? portfolio?.stocks ?? 0;
	const lockedHolding = portfolio?.holdings?.[activeSymbol]?.lockedQuantity ?? 0;

	return (
		<Card>
			<CardHeader className="pb-3">
				<div className="flex items-center justify-between gap-2">
					<CardTitle className="text-lg">Place Order</CardTitle>
					<Badge variant="outline" className="font-mono text-xs">
						{activeSymbol}
					</Badge>
				</div>
			</CardHeader>
			<CardContent className="space-y-4">
				{/* Circuit Breaker & Market Constraints Banner (FR-04 / S3-04) */}
				<div
					aria-label={`Circuit breaker limits for ${activeSymbol}`}
					className="rounded-md border bg-muted/30 px-3 py-2 text-xs space-y-1"
				>
					<div className="flex items-center justify-between gap-2">
						<span className="flex items-center gap-1.5 font-medium text-foreground">
							<ShieldAlert className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
							Circuit Band (±{limitPct}%)
						</span>
						{activeParams.isHalted ? (
							<Badge variant="destructive" className="text-[10px] px-1.5 py-0">
								HALTED
							</Badge>
						) : (
							<span className="font-mono font-semibold text-foreground tabular-nums">
								[{formatInstrumentPrice(lowerBand, activeSymbol)} –{' '}
								{formatInstrumentPrice(upperBand, activeSymbol)}]
							</span>
						)}
					</div>
					<div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono">
						<span>Tick: {formatInstrumentPrice(activeParams.tickSize, activeSymbol)}</span>
						<span>Lot: {activeParams.lotSize}</span>
					</div>
				</div>

				<div className="grid grid-cols-2 gap-2">
					<Button
						type="button"
						variant={isBuy ? 'default' : 'outline'}
						onClick={() => setSide('buy')}
					>
						Buy
					</Button>
					<Button
						type="button"
						variant={!isBuy ? 'destructive' : 'outline'}
						onClick={() => setSide('sell')}
					>
						Sell
					</Button>
				</div>

				<form onSubmit={handleSubmit} className="space-y-3">
					<div className="space-y-1.5">
						<Label htmlFor="price">Price ({currency})</Label>
						<Input
							id="price"
							type="number"
							step={activeParams.tickSize}
							min={activeParams.tickSize}
							required
							value={price}
							onChange={(e) => setPrice(e.target.value)}
							placeholder={activeParams.basePrice.toFixed(2)}
							className="font-mono"
						/>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor="quantity">Quantity</Label>
						<Input
							id="quantity"
							type="number"
							step={activeParams.lotSize}
							min={activeParams.lotSize}
							required
							value={quantity}
							onChange={(e) => setQuantity(e.target.value)}
							placeholder="0"
							className="font-mono"
						/>
					</div>

					<div className="grid grid-cols-2 gap-2">
						<div className="space-y-1">
							<Label htmlFor="exec-flag" className="text-xs">Execution Flag</Label>
							<select
								id="exec-flag"
								value={execFlag}
								onChange={(e) => setExecFlag(e.target.value as ExecutionFlag)}
								className="h-9 w-full rounded-md border bg-background px-2 text-xs font-mono"
							>
								<option value="GTC">GTC (Standard)</option>
								<option value="IOC">IOC (Immediate/Cancel)</option>
								<option value="FOK">FOK (Fill-or-Kill)</option>
								<option value="POST_ONLY">POST_ONLY (Maker)</option>
								<option value="ICEBERG">ICEBERG (Hidden)</option>
							</select>
						</div>
						{execFlag === 'ICEBERG' && (
							<div className="space-y-1">
								<Label htmlFor="display-qty" className="text-xs">Display Qty</Label>
								<Input
									id="display-qty"
									type="number"
									min={1}
									value={displayQuantity}
									onChange={(e) => setDisplayQuantity(e.target.value)}
									placeholder="10"
									className="h-9 font-mono text-xs"
								/>
							</div>
						)}
					</div>

					{price && quantity && (
						<p className="px-1 text-xs text-muted-foreground">
							Total:{' '}
							<span className="font-mono text-foreground">
								{formatInstrumentPrice(
									parseFloat(price) * parseInt(quantity, 10) || 0,
									activeSymbol,
								)}
							</span>
						</p>
					)}

					{!user ? (
						<Button
							type="button"
							onClick={() => {
								trackGrowthEvent('activation_auth_open', {
									symbol: activeSymbol,
									meta: { trigger: 'trade_form', side },
								});
								useStore
									.getState()
									.openAuthModal(
										`Create a free account or sign in to submit ${side.toUpperCase()} orders on ${activeSymbol} and inspect ACID settlement traces.`,
									);
							}}
							disabled={loading || !!activeParams.isHalted}
							variant={isBuy ? 'default' : 'destructive'}
							className="w-full"
						>
							{`Sign In to ${isBuy ? 'Buy' : 'Sell'} ${activeSymbol}`}
						</Button>
					) : (
						<Button
							type="submit"
							disabled={loading || !!activeParams.isHalted}
							variant={isBuy ? 'default' : 'destructive'}
							className="w-full"
						>
							{loading
								? 'Placing...'
								: `${isBuy ? 'Buy' : 'Sell'} ${activeSymbol}`}
						</Button>
					)}
				</form>

				{lastOrderReceiptMs !== null && (
					<div className="flex items-center justify-between rounded border bg-muted/20 px-2.5 py-1 text-[11px] font-mono text-muted-foreground">
						<span>Last Order Receipt Latency</span>
						<span className="font-semibold text-foreground">{lastOrderReceiptMs} ms</span>
					</div>
				)}

				{feedback && (
					<Alert>
						<AlertDescription className="flex flex-col gap-2">
							<span>{feedback}</span>
							{lastTrace && (
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => setActiveExecutionTrace(lastTrace)}
									className="w-fit gap-1.5"
								>
									<GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
									Inspect Execution Trace
								</Button>
							)}
						</AlertDescription>
					</Alert>
				)}

				{!feedback && lastTrace && (
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => setActiveExecutionTrace(lastTrace)}
						className="w-full gap-1.5"
					>
						<GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
						Inspect Last Execution Trace ({lastTrace.filledQuantity} {lastTrace.symbol})
					</Button>
				)}

				{portfolio && (
					<>
						<Separator />
						<div className="space-y-2">
							<p className="text-sm font-medium">Portfolio</p>
							<div className="grid grid-cols-2 gap-3">
								<div className="rounded-md border bg-muted/30 p-3">
									<p className="text-xs text-muted-foreground">Cash</p>
									<p className="mt-1 font-mono text-sm font-medium">
										${portfolio.usd.toFixed(2)}
									</p>
								</div>
								<div className="rounded-md border bg-muted/30 p-3">
									<p className="text-xs text-muted-foreground">
										{activeSymbol} Holdings
									</p>
									<p className="mt-1 font-mono text-sm font-medium">
										{symbolHolding}
										{lockedHolding > 0 && (
											<span className="ml-1 text-[11px] text-muted-foreground">
												({lockedHolding} locked)
											</span>
										)}
									</p>
								</div>
							</div>
						</div>
					</>
				)}
			</CardContent>
		</Card>
	);
}
