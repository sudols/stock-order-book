import { useId } from 'react';
import type { OBIMetrics, Order } from '@orderbook/shared';
import { Gauge } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useStore } from '../store';

/**
 * Compute top-N price-level Order Book Imbalance from an array of resting orders.
 * Mirrors backend OrderBook.getOrderBookImbalance(maxLevels) so client fallback
 * matches the mathematical formula: OBI = (V_bid - V_ask) / (V_bid + V_ask) in [-1.0, +1.0].
 */
export function computeClientOBI(
	bids: Order[],
	asks: Order[],
	symbol: string = 'TSLA',
	maxLevels: number = 5,
): OBIMetrics {
	const sumTopNLevels = (orders: Order[], side: 'buy' | 'sell'): number => {
		const byPrice = new Map<number, number>();
		for (const order of orders) {
			byPrice.set(order.price, (byPrice.get(order.price) ?? 0) + order.quantity);
		}
		const sortedPrices = Array.from(byPrice.keys()).sort((a, b) =>
			side === 'buy' ? b - a : a - b,
		);
		let total = 0;
		const limit = Math.min(sortedPrices.length, maxLevels);
		for (let i = 0; i < limit; i++) {
			total += byPrice.get(sortedPrices[i]) ?? 0;
		}
		return total;
	};

	const bidVolumeTop5 = sumTopNLevels(bids, 'buy');
	const askVolumeTop5 = sumTopNLevels(asks, 'sell');
	const denom = bidVolumeTop5 + askVolumeTop5;
	const obi = denom === 0 ? 0 : Number(((bidVolumeTop5 - askVolumeTop5) / denom).toFixed(4));

	return {
		symbol,
		obi,
		bidVolumeTop5,
		askVolumeTop5,
		levelsUsed: maxLevels,
		timestamp: Date.now(),
	};
}

interface OBIZoneInfo {
	label: string;
	badgeClass: string;
	valueClass: string;
	barClass: string;
	needleColor: string;
}

function getOBIZone(obi: number): OBIZoneInfo {
	if (obi > 0.5) {
		return {
			label: 'Strong Buying Pressure',
			badgeClass:
				'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
			valueClass: 'text-emerald-700 dark:text-emerald-400',
			barClass: 'bg-emerald-500',
			needleColor: '#10b981',
		};
	}
	if (obi < -0.5) {
		return {
			label: 'Strong Selling Pressure',
			badgeClass: 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300',
			valueClass: 'text-rose-700 dark:text-rose-400',
			barClass: 'bg-rose-500',
			needleColor: '#f43f5e',
		};
	}
	return {
		label: 'Balanced Liquidity',
		badgeClass: 'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
		valueClass: 'text-slate-700 dark:text-slate-200',
		barClass: 'bg-sky-500',
		needleColor: '#3b82f6',
	};
}

export function OBIGauge() {
	const activeSymbol = useStore((s) => s.activeSymbol);
	const storeObi = useStore((s) => s.obi);
	const bids = useStore((s) => s.bids);
	const asks = useStore((s) => s.asks);
	const titleId = useId();

	const metrics = storeObi ?? computeClientOBI(bids, asks, activeSymbol);
	const clampedObi = Math.max(-1, Math.min(1, metrics.obi));
	const zone = getOBIZone(clampedObi);

	// -1.0 -> -90deg (left), 0.0 -> 0deg (top), +1.0 -> +90deg (right)
	const needleDeg = clampedObi * 90;
	const formattedObi = `${clampedObi > 0 ? '+' : ''}${clampedObi.toFixed(2)}`;
	const isPositive = clampedObi >= 0;

	return (
		<section
			aria-label="Order Book Imbalance Gauge"
			className="rounded-lg border bg-muted/20 p-3 space-y-2.5"
		>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex items-center gap-1.5">
					<Gauge className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
					<span className="text-xs font-semibold tracking-tight">
						Order Book Imbalance (Top {metrics.levelsUsed})
					</span>
				</div>
				<Badge variant="outline" className={`text-[11px] font-medium ${zone.badgeClass}`}>
					{zone.label}
				</Badge>
			</div>

			<div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] items-center gap-3">
				{/* Semi-circular SVG Speedometer Gauge */}
				<div className="flex flex-col items-center">
					<svg
						role="img"
						aria-labelledby={titleId}
						viewBox="0 0 220 124"
						className="w-44 h-24 overflow-visible"
					>
						<title id={titleId}>
							{`Order Book Imbalance Gauge for ${metrics.symbol}: ${formattedObi}, ${zone.label}. Top ${metrics.levelsUsed} bid volume ${metrics.bidVolumeTop5}, ask volume ${metrics.askVolumeTop5}.`}
						</title>

						{/* Background subtle track */}
						<path
							d="M 34 102 A 76 76 0 0 1 186 102"
							fill="none"
							stroke="currentColor"
							strokeOpacity={0.12}
							strokeWidth={14}
							strokeLinecap="butt"
						/>

						{/* Red zone: -1.0 to -0.5 (180deg to 135deg) */}
						<path
							d="M 34 102 A 76 76 0 0 1 56.26 48.26"
							fill="none"
							stroke="#f43f5e"
							strokeOpacity={clampedObi < -0.5 ? 0.95 : 0.45}
							strokeWidth={12}
							strokeLinecap="round"
						/>

						{/* Neutral zone: -0.5 to +0.5 (135deg to 45deg) */}
						<path
							d="M 56.26 48.26 A 76 76 0 0 1 163.74 48.26"
							fill="none"
							stroke="#64748b"
							strokeOpacity={clampedObi >= -0.5 && clampedObi <= 0.5 ? 0.85 : 0.4}
							strokeWidth={12}
						/>

						{/* Green zone: +0.5 to +1.0 (45deg to 0deg) */}
						<path
							d="M 163.74 48.26 A 76 76 0 0 1 186 102"
							fill="none"
							stroke="#10b981"
							strokeOpacity={clampedObi > 0.5 ? 0.95 : 0.45}
							strokeWidth={12}
							strokeLinecap="round"
						/>

						{/* Zone divider ticks at -0.5, 0.0, +0.5 */}
						<line x1="56.26" y1="48.26" x2="62.6" y2="54.6" stroke="currentColor" strokeOpacity={0.45} strokeWidth={1.5} />
						<line x1="110" y1="26" x2="110" y2="35" stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.5} />
						<line x1="163.74" y1="48.26" x2="157.4" y2="54.6" stroke="currentColor" strokeOpacity={0.45} strokeWidth={1.5} />

						{/* Scale labels */}
						<text x="20" y="118" textAnchor="middle" className="fill-rose-600 dark:fill-rose-400 text-[10px] font-mono">
							-1.0
						</text>
						<text x="41" y="42" textAnchor="middle" className="fill-muted-foreground text-[9px] font-mono">
							-0.5
						</text>
						<text x="110" y="17" textAnchor="middle" className="fill-muted-foreground text-[9px] font-mono">
							0.0
						</text>
						<text x="179" y="42" textAnchor="middle" className="fill-muted-foreground text-[9px] font-mono">
							+0.5
						</text>
						<text x="200" y="118" textAnchor="middle" className="fill-emerald-600 dark:fill-emerald-400 text-[10px] font-mono">
							+1.0
						</text>

						{/* Animated Needle (compositor transform only; opted-in under prefers-reduced-motion: no-preference) */}
						<g
							style={{
								transform: `rotate(${needleDeg}deg)`,
								transformOrigin: '110px 102px',
							}}
							className="motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out"
						>
							<polygon
								points="107,102 110,36 113,102"
								fill={zone.needleColor}
							/>
							<circle
								cx="110"
								cy="102"
								r="6"
								fill={zone.needleColor}
							/>
							<circle cx="110" cy="102" r="2.5" className="fill-background" />
						</g>
					</svg>
				</div>

				{/* Numeric Telemetry & Complementary Bi-Directional Pressure Bar */}
				<div className="space-y-2.5">
					<div className="flex items-baseline justify-between gap-2">
						<div>
							<div className="text-[11px] uppercase tracking-wider text-muted-foreground">
								OBI Ratio
							</div>
							<div className={`text-2xl font-bold font-mono tabular-nums ${zone.valueClass}`}>
								{formattedObi}
							</div>
						</div>

						<div className="grid grid-cols-2 gap-3 text-right font-mono text-xs tabular-nums">
							<div>
								<div className="text-[10px] uppercase text-muted-foreground">V_bid (Top 5)</div>
								<div className="font-semibold text-emerald-700 dark:text-emerald-400">
									{metrics.bidVolumeTop5.toLocaleString()}
								</div>
							</div>
							<div>
								<div className="text-[10px] uppercase text-muted-foreground">V_ask (Top 5)</div>
								<div className="font-semibold text-rose-700 dark:text-rose-400">
									{metrics.askVolumeTop5.toLocaleString()}
								</div>
							</div>
						</div>
					</div>

					{/* Bi-directional pressure bar centered at 0 */}
					<div className="space-y-1">
						<div
							className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted border border-border/60"
							aria-hidden="true"
						>
							{/* Negative pressure bar extending left from center */}
							<div
								className={`absolute inset-y-0 left-0 right-1/2 origin-right ${
									clampedObi < -0.5 ? 'bg-rose-500' : 'bg-sky-500'
								} motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out`}
								style={{
									transform: `scaleX(${!isPositive ? Math.abs(clampedObi) : 0})`,
								}}
							/>
							{/* Positive pressure bar extending right from center */}
							<div
								className={`absolute inset-y-0 left-1/2 right-0 origin-left ${
									clampedObi > 0.5 ? 'bg-emerald-500' : 'bg-sky-500'
								} motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out`}
								style={{
									transform: `scaleX(${isPositive ? clampedObi : 0})`,
								}}
							/>
							{/* Center zero marker */}
							<div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-foreground/50" />
						</div>
						<div className="flex justify-between text-[10px] font-mono text-muted-foreground">
							<span>-1.0 Ask Heavy</span>
							<span>0.0</span>
							<span>Bid Heavy +1.0</span>
						</div>
					</div>
				</div>
			</div>
		</section>
	);
}
