import { useEffect, useRef } from 'react';
import { DEFAULT_MARKET_PARAMS, type SupportedSymbol } from '@orderbook/shared';
import { useStore } from '../store';
import { formatInstrumentPrice } from '../lib/format';
import { trackGrowthEvent } from '../lib/growth';

const DISPLAY_SYMBOLS: SupportedSymbol[] = [
	'TCS',
	'INFY',
	'RELIANCE',
	'HDFCBANK',
	'TSLA',
];

const SHORT_COMPANY_LABELS: Record<SupportedSymbol, string> = {
	TCS: 'Tata Consultancy',
	INFY: 'Infosys',
	RELIANCE: 'Reliance Ind.',
	HDFCBANK: 'HDFC Bank',
	TSLA: 'Tesla Inc',
};

export function SymbolSelector({
	onSymbolSelect,
}: {
	onSymbolSelect?: (symbol: SupportedSymbol) => void;
}) {
	const activeSymbol = useStore((s) => s.activeSymbol);
	const marketParams = useStore((s) => s.marketParams);
	const tickers = useStore((s) => s.tickers);
	const switchSymbol = useStore((s) => s.switchSymbol);

	const selectSymbol = (sym: SupportedSymbol) => {
		switchSymbol(sym);
		trackGrowthEvent('activation_interact', {
			symbol: sym,
			meta: { action: 'switch_symbol' },
		});
		onSymbolSelect?.(sym);
	};

	const tabRefs = useRef<Partial<Record<SupportedSymbol, HTMLButtonElement | null>>>({});

	useEffect(() => {
		const activeEl = tabRefs.current[activeSymbol];
		if (activeEl && typeof activeEl.scrollIntoView === 'function') {
			activeEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		}
	}, [activeSymbol]);

	const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
		const currentIdx = DISPLAY_SYMBOLS.indexOf(activeSymbol);
		let nextIdx: number | null = null;

		if (e.key === 'ArrowRight') {
			nextIdx = (currentIdx + 1) % DISPLAY_SYMBOLS.length;
		} else if (e.key === 'ArrowLeft') {
			nextIdx = (currentIdx - 1 + DISPLAY_SYMBOLS.length) % DISPLAY_SYMBOLS.length;
		} else if (e.key === 'Home') {
			nextIdx = 0;
		} else if (e.key === 'End') {
			nextIdx = DISPLAY_SYMBOLS.length - 1;
		}

		if (nextIdx !== null) {
			e.preventDefault();
			const nextSymbol = DISPLAY_SYMBOLS[nextIdx];
			selectSymbol(nextSymbol);
			tabRefs.current[nextSymbol]?.focus();
		}
	};

	return (
		<section
			aria-label="Market Instrument Switcher"
			className="border-b bg-card/60 backdrop-blur"
		>
			<div className="mx-auto max-w-6xl px-4">
				<div
					role="tablist"
					aria-label="Trading instruments"
					onKeyDown={handleKeyDown}
					className="symbol-tablist flex flex-nowrap items-stretch gap-2 overflow-x-auto py-2"
				>
					{DISPLAY_SYMBOLS.map((sym) => {
						const isSelected = activeSymbol === sym;
						const params = marketParams[sym] ?? DEFAULT_MARKET_PARAMS[sym];
						const ticker = tickers[sym];

						const basePrice = ticker?.basePrice ?? params.basePrice;
						const ltp = ticker?.ltp ?? null;
						const displayPrice = ltp ?? basePrice;
						const changePct = ticker?.changePct ?? 0;
						const lowerBand =
							ticker?.lowerBand ??
							Number((basePrice * (1 - params.circuitLimitPct / 100)).toFixed(2));
						const upperBand =
							ticker?.upperBand ??
							Number((basePrice * (1 + params.circuitLimitPct / 100)).toFixed(2));

						const isUp = changePct > 0;
						const isDown = changePct < 0;
						const changeBadgeClass = isUp
							? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
							: isDown
								? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
								: 'bg-muted text-muted-foreground border-border/60';

						return (
							<button
								key={sym}
								ref={(el) => {
									tabRefs.current[sym] = el;
								}}
								id={`symbol-tab-${sym}`}
								type="button"
								role="tab"
								aria-selected={isSelected}
								tabIndex={isSelected ? 0 : -1}
								onClick={() => selectSymbol(sym)}
								className="symbol-tab relative flex-none snap-start rounded-t-md border border-border/60 bg-background/80 px-3 py-2 text-left hover:bg-accent/50"
							>
								<div className="flex items-center justify-between gap-3">
									<div className="flex items-baseline gap-1.5">
										<span className="font-mono text-sm font-semibold tracking-tight text-foreground">
											{sym}
										</span>
										<span className="text-[11px] text-muted-foreground whitespace-nowrap">
											{SHORT_COMPANY_LABELS[sym]}
										</span>
									</div>
									<span
										className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums ${changeBadgeClass}`}
									>
										{isUp ? '+' : ''}
										{changePct.toFixed(2)}%
									</span>
								</div>

								<div className="mt-1 flex items-center justify-between gap-3 font-mono text-xs tabular-nums">
									<span className="font-semibold text-foreground">
										{formatInstrumentPrice(displayPrice, sym)}
										<span className="ml-1 text-[10px] font-normal text-muted-foreground">
											{ltp !== null ? 'LTP' : 'BASE'}
										</span>
									</span>
									<span
										className="text-[10px] text-muted-foreground whitespace-nowrap"
										title={`Circuit breaker band (±${params.circuitLimitPct}%)`}
									>
										[{formatInstrumentPrice(lowerBand, sym)} – {formatInstrumentPrice(upperBand, sym)}]
									</span>
								</div>
							</button>
						);
					})}
				</div>
			</div>
		</section>
	);
}
