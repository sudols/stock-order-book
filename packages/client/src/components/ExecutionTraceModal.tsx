import { useEffect, useRef, useState } from 'react';
import {
	ArrowDownRight,
	ArrowUpRight,
	Calculator,
	CheckCircle2,
	ChevronDown,
	ChevronRight,
	Clock,
	GitBranch,
	Hash,
	Layers,
	TrendingUp,
	X,
} from 'lucide-react';
import type { ExecutionTrace } from '@orderbook/shared';
import { useStore } from '../store';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';

function formatCurrency(value: number, decimals = 2): string {
	return `$${value.toLocaleString('en-US', {
		minimumFractionDigits: decimals,
		maximumFractionDigits: decimals,
	})}`;
}

function formatShortId(id: string): string {
	if (id.length <= 12) return id;
	return `${id.slice(0, 8)}...${id.slice(-4)}`;
}

/**
 * "Glass-Box" Execution Trace Modal / Collision Tree (NR-01 / S3-02)
 *
 * Uses native HTML <dialog> opened via .showModal() with closedby="any" and a
 * pointerdown/pointerup bounds-check fallback for browsers without closedBy.
 */
export function ExecutionTraceModal() {
	const trace = useStore((s) => s.activeExecutionTrace);
	const setActiveExecutionTrace = useStore((s) => s.setActiveExecutionTrace);
	const executionTraceHistory = useStore((s) => s.executionTraceHistory);

	const dialogRef = useRef<HTMLDialogElement>(null);
	const [collapsedTiers, setCollapsedTiers] = useState<Record<number, boolean>>({});

	// Reset collapsed tier state whenever a new trace is inspected
	useEffect(() => {
		setCollapsedTiers({});
	}, [trace?.traceId]);

	// Open/close native modal via showModal() / close()
	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;

		if (trace) {
			if (!dialog.open) {
				dialog.showModal();
			}
		} else if (dialog.open) {
			dialog.close();
		}
	}, [trace]);

	// Light-dismiss fallback when browser lacks HTMLDialogElement.prototype.closedBy
	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

		const isOutside = (e: PointerEvent) => {
			const r = dialog.getBoundingClientRect();
			return (
				e.clientX < r.left ||
				e.clientX > r.right ||
				e.clientY < r.top ||
				e.clientY > r.bottom
			);
		};

		let pressedOutside = false;
		const onPointerDown = (e: PointerEvent) => {
			pressedOutside = isOutside(e);
		};
		const onPointerUp = (e: PointerEvent) => {
			if (pressedOutside && isOutside(e)) {
				dialog.close();
			}
		};

		dialog.addEventListener('pointerdown', onPointerDown);
		dialog.addEventListener('pointerup', onPointerUp);
		return () => {
			dialog.removeEventListener('pointerdown', onPointerDown);
			dialog.removeEventListener('pointerup', onPointerUp);
		};
	}, []);

	const handleClose = () => {
		const dialog = dialogRef.current;
		if (dialog?.open) {
			dialog.close();
		} else {
			setActiveExecutionTrace(null);
		}
	};

	const handleNativeClose = () => {
		const dialog = dialogRef.current;
		if (dialog) {
			dialog.returnValue = '';
		}
		setActiveExecutionTrace(null);
	};

	const toggleTier = (tierIndex: number) => {
		setCollapsedTiers((prev) => ({
			...prev,
			[tierIndex]: !prev[tierIndex],
		}));
	};

	const isBuy = trace?.takerSide === 'buy';
	const accentBorder = isBuy
		? 'border-emerald-500/40'
		: 'border-rose-500/40';
	const accentHeaderBg = isBuy
		? 'bg-emerald-500/10 border-b border-emerald-500/20'
		: 'bg-rose-500/10 border-b border-rose-500/20';
	const accentText = isBuy
		? 'text-emerald-700 dark:text-emerald-400'
		: 'text-rose-700 dark:text-rose-400';
	const accentBadgeClass = isBuy
		? 'bg-emerald-600 text-white hover:bg-emerald-600 border-transparent'
		: 'bg-rose-600 text-white hover:bg-rose-600 border-transparent';
	const treeLineClass = isBuy
		? 'border-emerald-500/40'
		: 'border-rose-500/40';

	return (
		<dialog
			ref={dialogRef}
			id="execution-trace-dialog"
			aria-labelledby="execution-trace-title"
			onClose={handleNativeClose}
			onCancel={() => {
				/* Allow native Esc close; onClose syncs store state */
			}}
			className={`m-auto w-[calc(100vw-2rem)] max-w-4xl max-h-[90dvh] rounded-xl border ${accentBorder} bg-background p-0 text-foreground shadow-2xl`}
			{...({ closedby: 'any' } as Record<string, string>)}
		>
			{trace && (
				<div className="flex max-h-[90dvh] flex-col">
					{/* ── Header ───────────────────────────────────────── */}
					<header className={`flex items-start justify-between gap-4 px-6 py-4 ${accentHeaderBg}`}>
						<div className="space-y-1.5">
							<div className="flex flex-wrap items-center gap-2">
								<Badge className={accentBadgeClass}>
									{isBuy ? (
										<ArrowUpRight className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
									) : (
										<ArrowDownRight className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
									)}
									{trace.takerSide.toUpperCase()} SWEEP
								</Badge>
								<Badge variant="outline" className="font-mono">
									{trace.symbol}
								</Badge>
								<Badge variant="secondary" className="font-mono">
									{trace.takerOrderType}
								</Badge>
								<span className="text-xs font-medium text-muted-foreground">
									Glass-Box Execution Trace
								</span>
							</div>
							<h1
								id="execution-trace-title"
								className="text-lg font-semibold tracking-tight text-foreground"
							>
								Collision Tree: {trace.filledQuantity} {trace.symbol} @{' '}
								<span className={`font-mono ${accentText}`}>
									{formatCurrency(trace.vwap, 4)}
								</span>{' '}
								VWAP
							</h1>
						</div>

						<Button
							type="button"
							variant="ghost"
							size="icon"
							onClick={handleClose}
							aria-label="Close execution trace modal"
							className="shrink-0"
						>
							<X className="h-4 w-4" aria-hidden="true" />
						</Button>
					</header>

					{/* ── Scrollable Body ──────────────────────────────── */}
					<div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
						{/* Recent trace switcher when multiple traces exist */}
						{executionTraceHistory.length > 1 && (
							<div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs">
								<span className="font-medium text-muted-foreground">
									Recent Traces:
								</span>
								{executionTraceHistory.slice(0, 5).map((item: ExecutionTrace) => {
									const isSelected = item.traceId === trace.traceId;
									return (
										<Button
											key={item.traceId}
											type="button"
											size="sm"
											variant={isSelected ? 'default' : 'outline'}
											className="h-7 px-2.5 font-mono text-xs"
											onClick={() => setActiveExecutionTrace(item)}
										>
											{item.takerSide.toUpperCase()} {item.filledQuantity} {item.symbol} @{' '}
											{formatCurrency(item.vwap, 2)}
										</Button>
									);
								})}
							</div>
						)}

						{/* ── 1. Taker Order Summary ───────────────────── */}
						<section aria-labelledby="taker-summary-heading" className="space-y-3">
							<div className="flex items-center gap-2">
								<Clock className={`h-4 w-4 ${accentText}`} aria-hidden="true" />
								<h2
									id="taker-summary-heading"
									className="text-sm font-semibold uppercase tracking-wider text-muted-foreground"
								>
									1. Taker Order Summary
								</h2>
							</div>

							<div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-4 sm:grid-cols-4">
								<div>
									<p className="text-xs text-muted-foreground">Taker User</p>
									<p className="mt-0.5 truncate font-mono text-xs font-semibold" title={trace.takerUserId}>
										{trace.takerUserId}
									</p>
								</div>
								<div>
									<p className="text-xs text-muted-foreground">Side / Type</p>
									<p className={`mt-0.5 font-mono text-xs font-semibold ${accentText}`}>
										{trace.takerSide.toUpperCase()} · {trace.takerOrderType}
									</p>
								</div>
								<div>
									<p className="text-xs text-muted-foreground">Requested / Filled</p>
									<p className="mt-0.5 font-mono text-xs font-semibold">
										{trace.filledQuantity} / {trace.requestedQuantity} shares
										{trace.remainingQuantity > 0 && (
											<span className="ml-1 text-amber-600 dark:text-amber-400">
												({trace.remainingQuantity} rem)
											</span>
										)}
									</p>
								</div>
								<div>
									<p className="text-xs text-muted-foreground">Executed At</p>
									<p className="mt-0.5 font-mono text-xs font-semibold">
										{new Date(trace.timestamp).toLocaleTimeString([], {
											hour: '2-digit',
											minute: '2-digit',
											second: '2-digit',
										})}
									</p>
								</div>
								<div className="col-span-2">
									<p className="text-xs text-muted-foreground">Taker Order ID</p>
									<p className="mt-0.5 truncate font-mono text-xs" title={trace.takerOrderId}>
										{trace.takerOrderId}
									</p>
								</div>
								<div className="col-span-2">
									<p className="text-xs text-muted-foreground">Settlement Transaction ID (ACID)</p>
									<p className="mt-0.5 truncate font-mono text-xs" title={trace.transactionId ?? 'In-memory match'}>
										{trace.transactionId ?? 'In-memory matching engine'}
									</p>
								</div>
							</div>
						</section>

						<Separator />

						{/* ── 2. Hierarchical Collision Tree ───────────── */}
						<section aria-labelledby="collision-tree-heading" className="space-y-3">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<div className="flex items-center gap-2">
									<GitBranch className={`h-4 w-4 ${accentText}`} aria-hidden="true" />
									<h2
										id="collision-tree-heading"
										className="text-sm font-semibold uppercase tracking-wider text-muted-foreground"
									>
										2. Hierarchical Collision Tree (Price-Time FIFO)
									</h2>
								</div>
								<span className="font-mono text-xs text-muted-foreground">
									{trace.tiers.length} price tier{trace.tiers.length === 1 ? '' : 's'} ·{' '}
									{trace.nodes.length} maker fill{trace.nodes.length === 1 ? '' : 's'}
								</span>
							</div>

							{/* Root Taker Node */}
							<div className={`rounded-lg border ${accentBorder} bg-card p-3.5`}>
								<div className="flex flex-wrap items-center justify-between gap-2">
									<div className="flex items-center gap-2">
										<Badge className={accentBadgeClass}>TAKER ROOT</Badge>
										<span className="font-mono text-sm font-semibold">
											{trace.takerSide.toUpperCase()} {trace.requestedQuantity} {trace.symbol}
										</span>
									</div>
									<span className="font-mono text-xs text-muted-foreground">
										Order {formatShortId(trace.takerOrderId)}
									</span>
								</div>

								{/* Price Tiers Branch List */}
								<ol className={`mt-3 space-y-3 border-l-2 pl-4 ${treeLineClass}`}>
									{trace.tiers.map((tier) => {
										const isCollapsed = !!collapsedTiers[tier.tierIndex];
										const isBestTier = tier.tierIndex === 1;

										return (
											<li key={tier.tierIndex} className="relative">
												{/* Horizontal branch tick */}
												<span
													aria-hidden="true"
													className={`absolute -left-4 top-4 h-0.5 w-3 ${
														isBuy ? 'bg-emerald-500/40' : 'bg-rose-500/40'
													}`}
												/>

												<div className="rounded-lg border bg-muted/20">
													<button
														type="button"
														aria-expanded={!isCollapsed}
														onClick={() => toggleTier(tier.tierIndex)}
														className="flex w-full items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
													>
														<div className="flex flex-wrap items-center gap-2">
															{isCollapsed ? (
																<ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
															) : (
																<ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
															)}
															<Layers className={`h-4 w-4 ${accentText}`} aria-hidden="true" />
															<span className="font-mono text-sm font-semibold">
																Tier {tier.tierIndex}: {formatCurrency(tier.price)}
															</span>
															{isBestTier && (
																<Badge variant="secondary" className="text-[11px]">
																	P_best (Top of Book)
																</Badge>
															)}
															<span className="text-xs text-muted-foreground">
																({tier.makers.length} maker{tier.makers.length === 1 ? '' : 's'})
															</span>
														</div>

														<div className="flex items-center gap-3 font-mono text-xs">
															<span>{tier.totalQuantity} sh</span>
															<span className="font-semibold text-foreground">
																{formatCurrency(tier.tierSubtotal)}
															</span>
														</div>
													</button>

													{!isCollapsed && (
														<div className="border-t px-3.5 pb-3 pt-2.5">
															<ol className={`space-y-2 border-l-2 pl-4 ${treeLineClass}`}>
																{tier.makers.map((node) => {
																	const isFullFill = node.makerRemainingAfter === 0;
																	return (
																		<li
																			key={node.tradeId}
																			className="relative rounded-md border bg-background p-2.5 text-xs"
																		>
																			<span
																				aria-hidden="true"
																				className={`absolute -left-4 top-4 h-0.5 w-3 ${
																					isBuy ? 'bg-emerald-500/40' : 'bg-rose-500/40'
																				}`}
																			/>
																			<div className="flex flex-wrap items-center justify-between gap-2">
																				<div className="flex flex-wrap items-center gap-2">
																					<Badge variant="outline" className="font-mono text-[11px]">
																						<Hash className="mr-0.5 h-3 w-3" aria-hidden="true" />
																						Queue #{node.queueRank}
																					</Badge>
																					<span className="font-semibold text-foreground">
																						{node.makerAlias}
																					</span>
																					<span
																						className="font-mono text-[11px] text-muted-foreground"
																						title={node.makerUserId}
																					>
																						({formatShortId(node.makerUserId)})
																					</span>
																				</div>

																				<div className="flex flex-wrap items-center gap-2">
																					<Badge
																						variant={isFullFill ? 'secondary' : 'outline'}
																						className={
																							isFullFill
																								? 'font-mono text-[11px]'
																								: 'border-amber-500/40 bg-amber-500/10 font-mono text-[11px] text-amber-700 dark:text-amber-400'
																						}
																					>
																						{isFullFill
																							? 'FULL FILL'
																							: `PARTIAL (${node.makerRemainingAfter} left)`}
																					</Badge>
																					<span className="font-mono font-semibold text-foreground">
																						{node.filledQuantity} × {formatCurrency(node.price)} ={' '}
																						{formatCurrency(node.subtotal)}
																					</span>
																				</div>
																			</div>
																			<div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground">
																				<span title={node.makerOrderId}>
																					Maker Order: {node.makerOrderId}
																				</span>
																				<span title={node.tradeId}>
																					Trade ID: {formatShortId(node.tradeId)}
																				</span>
																			</div>
																		</li>
																	);
																})}
															</ol>
														</div>
													)}
												</div>
											</li>
										);
									})}
								</ol>
							</div>
						</section>

						<Separator />

						{/* ── 3. Mathematical VWAP Calculation Breakdown ──── */}
						<section aria-labelledby="vwap-heading" className="space-y-3">
							<div className="flex items-center gap-2">
								<Calculator className={`h-4 w-4 ${accentText}`} aria-hidden="true" />
								<h2
									id="vwap-heading"
									className="text-sm font-semibold uppercase tracking-wider text-muted-foreground"
								>
									3. VWAP Mathematical Breakdown
								</h2>
							</div>

							<div className="space-y-3 rounded-lg border bg-muted/20 p-4 font-mono text-xs">
								<div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
									<span className="font-sans text-xs font-medium text-muted-foreground">
										Volume-Weighted Average Price Formula
									</span>
									<span className="rounded bg-background px-2 py-1 font-semibold">
										VWAP = Σ (Pᵢ × Qᵢ) / Σ Qᵢ
									</span>
								</div>

								<div className="space-y-1.5">
									<p className="font-sans text-[11px] uppercase tracking-wide text-muted-foreground">
										Step 1 — Weighted Trade Value Sum Σ (Pᵢ × Qᵢ)
									</p>
									<p className="break-words leading-relaxed text-foreground">
										{trace.nodes
											.map(
												(n) =>
													`(${formatCurrency(n.price)} × ${n.filledQuantity})`,
											)
											.join(' + ')}{' '}
										={' '}
										<span className="font-semibold">
											{formatCurrency(trace.totalValue)}
										</span>
									</p>
								</div>

								<div className="space-y-1.5">
									<p className="font-sans text-[11px] uppercase tracking-wide text-muted-foreground">
										Step 2 — Total Executed Quantity Σ Qᵢ
									</p>
									<p className="leading-relaxed text-foreground">
										{trace.nodes.map((n) => n.filledQuantity).join(' + ')} ={' '}
										<span className="font-semibold">{trace.filledQuantity} shares</span>
									</p>
								</div>

								<div className={`flex flex-wrap items-center justify-between gap-2 rounded-md border ${accentBorder} bg-background px-3 py-2.5`}>
									<span className="text-muted-foreground">
										Step 3 — {formatCurrency(trace.totalValue)} ÷ {trace.filledQuantity}
									</span>
									<span className={`text-sm font-bold ${accentText}`}>
										VWAP = {formatCurrency(trace.vwap, 4)}
									</span>
								</div>
							</div>
						</section>

						<Separator />

						{/* ── 4. Slippage Cost Metric ───────────────────── */}
						<section aria-labelledby="slippage-heading" className="space-y-3">
							<div className="flex items-center gap-2">
								<TrendingUp className={`h-4 w-4 ${accentText}`} aria-hidden="true" />
								<h2
									id="slippage-heading"
									className="text-sm font-semibold uppercase tracking-wider text-muted-foreground"
								>
									4. Slippage Cost Metric
								</h2>
							</div>

							<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
								<div className="rounded-lg border bg-muted/20 p-3">
									<p className="text-xs text-muted-foreground">Best Price (P_best)</p>
									<p className="mt-1 font-mono text-sm font-semibold">
										{formatCurrency(trace.bestPrice)}
									</p>
								</div>
								<div className="rounded-lg border bg-muted/20 p-3">
									<p className="text-xs text-muted-foreground">Effective VWAP</p>
									<p className={`mt-1 font-mono text-sm font-semibold ${accentText}`}>
										{formatCurrency(trace.vwap, 4)}
									</p>
								</div>
								<div className="rounded-lg border bg-muted/20 p-3">
									<p className="text-xs text-muted-foreground">Slippage |VWAP − P_best|</p>
									<p className="mt-1 font-mono text-sm font-semibold">
										{formatCurrency(trace.slippage, 4)}
									</p>
								</div>
								<div className="rounded-lg border bg-muted/20 p-3">
									<p className="text-xs text-muted-foreground">Slippage Impact (%)</p>
									<p className="mt-1 font-mono text-sm font-semibold">
										{trace.slippagePct.toFixed(4)}%
									</p>
								</div>
							</div>

							<div className="flex items-center gap-2 rounded-lg border bg-muted/15 px-3.5 py-2.5 text-xs text-muted-foreground">
								<CheckCircle2 className={`h-4 w-4 shrink-0 ${accentText}`} aria-hidden="true" />
								<span>
									{trace.slippage === 0
										? `Zero slippage — entire ${trace.filledQuantity}-share fill executed at top-of-book price (${formatCurrency(trace.bestPrice)}).`
										: `Multi-tier sweep across ${trace.tiers.length} price levels shifted average fill by ${formatCurrency(trace.slippage, 4)} (${trace.slippagePct.toFixed(4)}%) from top-of-book ${formatCurrency(trace.bestPrice)} · Total notional: ${formatCurrency(trace.totalValue)}.`}
								</span>
							</div>
						</section>
					</div>

					{/* ── Footer ───────────────────────────────────────── */}
					<footer className="flex items-center justify-between gap-3 border-t bg-muted/20 px-6 py-3">
						<span className="font-mono text-xs text-muted-foreground">
							Trace ID: {formatShortId(trace.traceId)}
						</span>
						<Button type="button" variant="outline" onClick={handleClose} autoFocus>
							Close
						</Button>
					</footer>
				</div>
			)}
		</dialog>
	);
}
