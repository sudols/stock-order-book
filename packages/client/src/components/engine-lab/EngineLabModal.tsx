import { useEffect, useId, useRef, useState } from 'react';
import {
	Activity,
	Cpu,
	FlaskConical,
	Gauge,
	Play,
	Settings2,
	ShieldCheck,
	Sliders,
	X,
	Zap,
} from 'lucide-react';
import {
	DEFAULT_ENGINE_LAB_CONFIG,
	DEFAULT_MARKET_PARAMS,
	type AuctionMode,
	type CircuitHaltMode,
	type EngineBenchmarkResult,
	type HotSwapReport,
	type IntraPriceQueueType,
	type JitterDistribution,
	type LabScenarioResult,
	type LabScenarioType,
	type PriceIndexType,
	type SelfTradePreventionPolicy,
} from '@orderbook/shared';
import { useStore } from '../../store';
import { trpc } from '../../trpc';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { DataStructureVisualizer } from './DataStructureVisualizer';

const PRICE_INDICES: Array<{ value: PriceIndexType; label: string }> = [
	{ value: 'RED_BLACK_TREE', label: 'Red-Black Tree' },
	{ value: 'BINARY_SEARCH_ARRAY', label: 'Binary Search Array' },
	{ value: 'BINARY_HEAP', label: 'Min/Max Binary Heap' },
	{ value: 'NAIVE_ARRAY', label: 'Naive Array (Sorted)' },
];

const QUEUE_CONTAINERS: Array<{ value: IntraPriceQueueType; label: string }> = [
	{ value: 'DOUBLY_LINKED_LIST', label: 'Doubly-Linked List' },
	{ value: 'RING_BUFFER', label: 'Circular Ring Buffer' },
	{ value: 'ARRAY_SLICE', label: 'Array Slice' },
];

const STP_POLICIES: Array<{ value: SelfTradePreventionPolicy; label: string }> = [
	{ value: 'ALLOW', label: 'Allow (Disabled)' },
	{ value: 'CANCEL_NEWEST', label: 'Cancel Newest (Taker)' },
	{ value: 'CANCEL_OLDEST', label: 'Cancel Oldest (Maker)' },
	{ value: 'DECREMENT_AND_CANCEL', label: 'Decrement & Cancel' },
];

type LabTab = 'structures' | 'latency' | 'microstructure' | 'feed' | 'scenarios';

/**
 * Engine Modifiability, Latency Injection & Microstructure Sandbox UI (NR-08 / S4-05)
 *
 * Uses native <dialog> opened via showModal() with closedby="any" and a pointer
 * bounds-check fallback per modern-web-guidance (`dialog`, `light-dismiss-a-dialog`).
 */
export function EngineLabModal() {
	const open = useStore((s) => s.engineLabOpen);
	const setOpen = useStore((s) => s.setEngineLabOpen);
	const activeTab = useStore((s) => s.engineLabTab);
	const setActiveTab = useStore((s) => s.setEngineLabTab);
	const activeSymbol = useStore((s) => s.activeSymbol);
	const marketParams = useStore((s) => s.marketParams);
	const setMarketParams = useStore((s) => s.setMarketParams);
	const labConfig = useStore((s) => s.engineLabConfig);
	const setLabConfig = useStore((s) => s.setEngineLabConfig);

	const dialogRef = useRef<HTMLDialogElement>(null);
	const titleId = useId();

	const [busy, setBusy] = useState(false);
	const [statusMsg, setStatusMsg] = useState<string | null>(null);
	const [hotSwapReports, setHotSwapReports] = useState<HotSwapReport[]>([]);
	const [benchmarkResult, setBenchmarkResult] = useState<EngineBenchmarkResult | null>(null);
	const [scenarioResult, setScenarioResult] = useState<LabScenarioResult | null>(null);

	const activeMarket =
		marketParams[activeSymbol] ?? DEFAULT_MARKET_PARAMS[activeSymbol];

	// Local drafts synchronized with server store
	const [priceIndex, setPriceIndex] = useState<PriceIndexType>(
		labConfig.dataStructures.priceIndex,
	);
	const [intraQueue, setIntraQueue] = useState<IntraPriceQueueType>(
		labConfig.dataStructures.intraPriceQueue,
	);
	const [wireDelayMs, setWireDelayMs] = useState(labConfig.latency.wireDelayMs);
	const [jitterMs, setJitterMs] = useState(labConfig.latency.jitterMs);
	const [jitterDist, setJitterDist] = useState<JitterDistribution>(
		labConfig.latency.jitterDistribution,
	);
	const [speedBumpEnabled, setSpeedBumpEnabled] = useState(
		labConfig.latency.speedBumpEnabled,
	);
	const [speedBumpMs, setSpeedBumpMs] = useState(labConfig.latency.speedBumpMs);
	const [diskStallMs, setDiskStallMs] = useState(labConfig.latency.diskStallMs);

	const [stpPolicy, setStpPolicy] = useState<SelfTradePreventionPolicy>(
		labConfig.microstructure.stpPolicy,
	);
	const [auctionMode, setAuctionMode] = useState<AuctionMode>(
		labConfig.microstructure.auctionMode,
	);
	const [spoofThrottle, setSpoofThrottle] = useState(
		labConfig.microstructure.spoofingThrottleEnabled,
	);
	const [autoHaltOnCircuitHit, setAutoHaltOnCircuitHit] = useState(
		labConfig.microstructure.autoHaltOnCircuitHit ?? false,
	);
	const [circuitHaltMode, setCircuitHaltMode] = useState<CircuitHaltMode>(
		labConfig.microstructure.circuitHaltMode ?? 'TIMED_COOLDOWN',
	);
	const [circuitHaltCooldownSec, setCircuitHaltCooldownSec] = useState(
		labConfig.microstructure.circuitHaltCooldownSec ?? 15,
	);
	const [tickSize, setTickSize] = useState(activeMarket.tickSize);
	const [lotSize, setLotSize] = useState(activeMarket.lotSize);
	const [circuitPct, setCircuitPct] = useState(activeMarket.circuitLimitPct);

	const feedDefaults = labConfig.feed ?? DEFAULT_ENGINE_LAB_CONFIG.feed;
	const [broadcastIntervalMs, setBroadcastIntervalMs] = useState(
		feedDefaults.broadcastIntervalMs,
	);
	const [chartWindowSize, setChartWindowSize] = useState(
		feedDefaults.chartWindowSize,
	);

	useEffect(() => {
		setPriceIndex(labConfig.dataStructures.priceIndex);
		setIntraQueue(labConfig.dataStructures.intraPriceQueue);
		setWireDelayMs(labConfig.latency.wireDelayMs);
		setJitterMs(labConfig.latency.jitterMs);
		setJitterDist(labConfig.latency.jitterDistribution);
		setSpeedBumpEnabled(labConfig.latency.speedBumpEnabled);
		setSpeedBumpMs(labConfig.latency.speedBumpMs);
		setDiskStallMs(labConfig.latency.diskStallMs);
		setStpPolicy(labConfig.microstructure.stpPolicy);
		setAuctionMode(labConfig.microstructure.auctionMode);
		setSpoofThrottle(labConfig.microstructure.spoofingThrottleEnabled);
		setAutoHaltOnCircuitHit(labConfig.microstructure.autoHaltOnCircuitHit ?? false);
		setCircuitHaltMode(labConfig.microstructure.circuitHaltMode ?? 'TIMED_COOLDOWN');
		setCircuitHaltCooldownSec(labConfig.microstructure.circuitHaltCooldownSec ?? 15);
		const nextFeed = labConfig.feed ?? DEFAULT_ENGINE_LAB_CONFIG.feed;
		setBroadcastIntervalMs(nextFeed.broadcastIntervalMs);
		setChartWindowSize(nextFeed.chartWindowSize);
	}, [labConfig]);

	useEffect(() => {
		setTickSize(activeMarket.tickSize);
		setLotSize(activeMarket.lotSize);
		setCircuitPct(activeMarket.circuitLimitPct);
	}, [activeMarket]);

	useEffect(() => {
		if (!open) return;
		trpc.engineLab.getConfig
			.query()
			.then((res) => {
				if (res?.config) setLabConfig(res.config);
				if (res?.marketParams) setMarketParams(res.marketParams);
			})
			.catch(() => {});
	}, [open, setLabConfig, setMarketParams]);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;
		if (open) {
			if (!dialog.open) dialog.showModal();
		} else if (dialog.open) {
			dialog.close();
		}
	}, [open]);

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
		const onDown = (e: PointerEvent) => {
			pressedOutside = isOutside(e);
		};
		const onUp = (e: PointerEvent) => {
			if (pressedOutside && isOutside(e)) dialog.close();
		};
		dialog.addEventListener('pointerdown', onDown);
		dialog.addEventListener('pointerup', onUp);
		return () => {
			dialog.removeEventListener('pointerdown', onDown);
			dialog.removeEventListener('pointerup', onUp);
		};
	}, []);

	const handleHotSwap = async () => {
		setBusy(true);
		setStatusMsg(null);
		try {
			const res = await trpc.engineLab.hotSwapDataStructures.mutate({
				priceIndex,
				intraPriceQueue: intraQueue,
			});
			setLabConfig(res.config);
			setHotSwapReports(res.reports);
			const totalMigrated = res.reports.reduce((s, r) => s + r.migratedOrders, 0);
			setStatusMsg(
				`Hot-swapped all books to ${priceIndex} + ${intraQueue} (${totalMigrated} orders migrated, 0 dropped).`,
			);
		} catch (e: any) {
			setStatusMsg(e?.message || 'Hot-swap failed');
		} finally {
			setBusy(false);
		}
	};

	const handleRunBenchmark = async () => {
		setBusy(true);
		try {
			const res = await trpc.engineLab.runBenchmark.mutate({
				orderCount: 5000,
				priceIndex,
				intraPriceQueue: intraQueue,
			});
			setBenchmarkResult(res);
		} catch (e: any) {
			setStatusMsg(e?.message || 'Benchmark failed');
		} finally {
			setBusy(false);
		}
	};

	const handleSaveLatency = async () => {
		setBusy(true);
		try {
			const updated = await trpc.engineLab.updateLatency.mutate({
				wireDelayMs,
				jitterMs,
				jitterDistribution: jitterDist,
				speedBumpEnabled,
				speedBumpMs,
				diskStallMs,
			});
			setLabConfig(updated);
			setStatusMsg(
				`Latency middleware updated: ${wireDelayMs}ms wire delay, ${diskStallMs}ms disk stall, IEX Speed Bump ${speedBumpEnabled ? 'ON' : 'OFF'}.`,
			);
		} catch (e: any) {
			setStatusMsg(e?.message || 'Failed to update latency config');
		} finally {
			setBusy(false);
		}
	};

	const handleSaveMicrostructure = async () => {
		const clampedCooldown = Math.min(
			120,
			Math.max(5, Math.round(circuitHaltCooldownSec || 15)),
		);
		setCircuitHaltCooldownSec(clampedCooldown);
		setBusy(true);
		try {
			const updated = await trpc.engineLab.updateMicrostructure.mutate({
				stpPolicy,
				auctionMode,
				spoofingThrottleEnabled: spoofThrottle,
				autoHaltOnCircuitHit,
				circuitHaltMode,
				circuitHaltCooldownSec: clampedCooldown,
			});
			await trpc.engineLab.updateMarketParams.mutate({
				symbol: activeSymbol,
				tickSize,
				lotSize,
				circuitLimitPct: circuitPct,
			});
			setLabConfig(updated);
			setStatusMsg(
				`Microstructure & ${activeSymbol} rules updated (Auto-Halt: ${autoHaltOnCircuitHit ? (circuitHaltMode === 'TIMED_COOLDOWN' ? `${clampedCooldown}s cooldown` : 'Manual Resume') : 'OFF'}, Circuit: ±${circuitPct}%).`,
			);
		} catch (e: any) {
			setStatusMsg(e?.message || 'Failed to update microstructure rules');
		} finally {
			setBusy(false);
		}
	};

	const handleToggleSymbolHalt = async (nextHalted: boolean) => {
		setBusy(true);
		try {
			await trpc.engineLab.updateMarketParams.mutate({
				symbol: activeSymbol,
				isHalted: nextHalted,
			});
			setStatusMsg(
				nextHalted
					? `${activeSymbol} trading halted manually.`
					: `${activeSymbol} trading resumed within existing circuit band.`,
			);
		} catch (e: any) {
			setStatusMsg(e?.message || 'Failed to toggle trading halt');
		} finally {
			setBusy(false);
		}
	};

	const handleSaveMarketFeed = async () => {
		const clampedInterval = Math.min(5000, Math.max(50, Math.round(broadcastIntervalMs || 250)));
		const clampedWindow = Math.min(400, Math.max(20, Math.round(chartWindowSize || 100)));
		setBroadcastIntervalMs(clampedInterval);
		setChartWindowSize(clampedWindow);
		setBusy(true);
		try {
			const updated = await trpc.engineLab.updateMarketFeed.mutate({
				broadcastIntervalMs: clampedInterval,
				chartWindowSize: clampedWindow,
			});
			setLabConfig(updated);
			setStatusMsg(
				`Market feed & chart window updated: ${clampedInterval}ms WebSocket conflation, ${clampedWindow}-point fixed chart window.`,
			);
		} catch (e: any) {
			setStatusMsg(e?.message || 'Failed to update market feed settings');
		} finally {
			setBusy(false);
		}
	};

	const handleClearFba = async () => {
		setBusy(true);
		try {
			const res = await trpc.engineLab.clearFbaBatch.mutate({
				symbol: activeSymbol,
			});
			setStatusMsg(
				`FBA Batch Cleared (${activeSymbol}): ${res.tradesCount} fills (${res.matchedVolume} shares) @ ${res.clearingPrice ?? 'N/A'}`,
			);
		} catch (e: any) {
			setStatusMsg(e?.message || 'Failed to clear FBA batch');
		} finally {
			setBusy(false);
		}
	};

	const handleRunScenario = async (scenario: LabScenarioType) => {
		setBusy(true);
		try {
			const res = await trpc.engineLab.runScenario.mutate({
				scenario,
				symbol: activeSymbol,
			});
			setScenarioResult(res);
		} catch (e: any) {
			setStatusMsg(e?.message || 'Scenario execution failed');
		} finally {
			setBusy(false);
		}
	};

	return (
		<dialog
			ref={dialogRef}
			{...({ closedby: 'any' } as any)}
			aria-labelledby={titleId}
			onClose={() => {
				if (dialogRef.current) dialogRef.current.returnValue = '';
				setOpen(false);
			}}
			className="m-auto w-[min(96vw,56rem)] max-h-[90vh] overflow-y-auto rounded-xl border bg-background p-0 text-foreground shadow-2xl"
		>
			<div className="sticky top-0 z-10 flex items-center justify-between border-b bg-background px-5 py-3.5">
				<div className="flex items-center gap-2.5">
					<FlaskConical className="h-5 w-5 text-primary" />
					<div>
						<h1 id={titleId} className="text-base font-semibold tracking-tight">
							Engine Modifiability & Microstructure Sandbox
						</h1>
						<p className="text-xs text-muted-foreground">
							Hot-swap matching containers, inject synthetic wire/disk latency, and test market rules on {activeSymbol}
						</p>
					</div>
				</div>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onClick={() => dialogRef.current?.close()}
					aria-label="Close Engine Lab modal"
					className="h-8 w-8 p-0"
				>
					<X className="h-4 w-4" />
				</Button>
			</div>

			{/* Tab Switcher */}
			<div className="flex flex-wrap gap-1 border-b bg-muted/30 px-5 py-2">
				{(
					[
						{ id: 'structures', label: 'Data Structures', icon: Cpu },
						{ id: 'latency', label: 'Latency & Speed Bump', icon: Gauge },
						{ id: 'microstructure', label: 'Microstructure & Tick', icon: Sliders },
						{ id: 'feed', label: 'Feed & Window', icon: Activity },
						{ id: 'scenarios', label: 'Lab Scenarios', icon: Zap },
					] as const
				).map(({ id, label, icon: Icon }) => (
					<Button
						key={id}
						type="button"
						size="sm"
						variant={activeTab === id ? 'default' : 'ghost'}
						onClick={() => setActiveTab(id)}
						className="h-8 gap-1.5 text-xs"
					>
						<Icon className="h-3.5 w-3.5" />
						{label}
					</Button>
				))}
			</div>

			<div className="space-y-4 p-5">
				{statusMsg && (
					<div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
						{statusMsg}
					</div>
				)}

				{activeTab === 'structures' && (
					<div className="space-y-4">
						<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
							<div className="space-y-1.5">
								<label className="text-xs font-medium" htmlFor="lab-price-index">
									Price Level Index Container
								</label>
								<select
									id="lab-price-index"
									value={priceIndex}
									onChange={(e) => setPriceIndex(e.target.value as PriceIndexType)}
									className="w-full rounded-md border bg-background px-3 py-2 text-sm"
								>
									{PRICE_INDICES.map((opt) => (
										<option key={opt.value} value={opt.value}>
											{opt.label}
										</option>
									))}
								</select>
							</div>
							<div className="space-y-1.5">
								<label className="text-xs font-medium" htmlFor="lab-intra-queue">
									Intra-Price Queue Container
								</label>
								<select
									id="lab-intra-queue"
									value={intraQueue}
									onChange={(e) =>
										setIntraQueue(e.target.value as IntraPriceQueueType)
									}
									className="w-full rounded-md border bg-background px-3 py-2 text-sm"
								>
									{QUEUE_CONTAINERS.map((opt) => (
										<option key={opt.value} value={opt.value}>
											{opt.label}
										</option>
									))}
								</select>
							</div>
						</div>

						<div className="flex flex-wrap gap-2">
							<Button type="button" onClick={handleHotSwap} disabled={busy} size="sm">
								<Settings2 className="mr-1.5 h-3.5 w-3.5" />
								Hot-Swap Live (Zero Drop)
							</Button>
							<Button
								type="button"
								variant="secondary"
								onClick={handleRunBenchmark}
								disabled={busy}
								size="sm"
							>
								<Play className="mr-1.5 h-3.5 w-3.5" />
								Benchmark 5,000 Orders
							</Button>
						</div>

						<DataStructureVisualizer
							config={{ priceIndex, intraPriceQueue: intraQueue }}
						/>

						{hotSwapReports.length > 0 && (
							<div className="rounded-md border bg-muted/20 p-3 text-xs">
								<div className="font-semibold">Latest Live State Migration</div>
								<div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-5">
									{hotSwapReports.map((r) => (
										<div key={r.symbol} className="rounded border bg-background p-2 font-mono">
											<div className="font-semibold">{r.symbol}</div>
											<div className="text-[11px] text-muted-foreground">
												{r.migratedOrders} orders · {r.droppedOrders} dropped
											</div>
											<div className="text-[11px] text-emerald-600">
												{r.durationUs} µs
											</div>
										</div>
									))}
								</div>
							</div>
						)}

						{benchmarkResult && (
							<div className="rounded-md border bg-muted/20 p-3 text-xs">
								<div className="flex items-center justify-between">
									<span className="font-semibold">
										Benchmark Result ({benchmarkResult.orderCount.toLocaleString()} orders)
									</span>
									<Badge variant="outline" className="font-mono">
										{benchmarkResult.ordersPerSec.toLocaleString()} orders/sec
									</Badge>
								</div>
								<div className="mt-2 grid grid-cols-3 gap-2 font-mono">
									<div className="rounded border bg-background p-2">
										<div className="text-[10px] text-muted-foreground">Total Time</div>
										<div className="font-semibold">{benchmarkResult.totalDurationMs} ms</div>
									</div>
									<div className="rounded border bg-background p-2">
										<div className="text-[10px] text-muted-foreground">Avg / P99 Latency</div>
										<div className="font-semibold">
											{benchmarkResult.avgLatencyUs} / {benchmarkResult.p99LatencyUs} µs
										</div>
									</div>
									<div className="rounded border bg-background p-2">
										<div className="text-[10px] text-muted-foreground">Heap Delta</div>
										<div className="font-semibold">{benchmarkResult.memoryDeltaKb} KB</div>
									</div>
								</div>
							</div>
						)}
					</div>
				)}

				{activeTab === 'latency' && (
					<div className="space-y-4">
						<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
							<div className="space-y-1.5 rounded-md border p-3">
								<div className="flex items-center justify-between text-xs font-medium">
									<label htmlFor="lab-wire-delay">Synthetic Wire Delay</label>
									<span className="font-mono">{wireDelayMs} ms</span>
								</div>
								<input
									id="lab-wire-delay"
									type="range"
									min={0}
									max={250}
									step={5}
									value={wireDelayMs}
									onChange={(e) => setWireDelayMs(Number(e.target.value))}
									className="w-full accent-primary"
								/>
								<p className="text-[11px] text-muted-foreground">
									Delays incoming order pipeline receipt by {wireDelayMs}ms (0–250ms).
								</p>
							</div>

							<div className="space-y-1.5 rounded-md border p-3">
								<div className="flex items-center justify-between text-xs font-medium">
									<label htmlFor="lab-disk-stall">Simulated Disk I/O Commit Stall</label>
									<span className="font-mono">{diskStallMs} ms</span>
								</div>
								<input
									id="lab-disk-stall"
									type="range"
									min={0}
									max={50}
									step={1}
									value={diskStallMs}
									onChange={(e) => setDiskStallMs(Number(e.target.value))}
									className="w-full accent-primary"
								/>
								<p className="text-[11px] text-muted-foreground">
									Simulates PostgreSQL fsync / WAL commit stall (0–50ms).
								</p>
							</div>
						</div>

						<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
							<div className="space-y-2 rounded-md border p-3">
								<div className="flex items-center justify-between text-xs font-medium">
									<label htmlFor="lab-jitter">Stochastic Jitter</label>
									<span className="font-mono">{jitterMs} ms ({jitterDist})</span>
								</div>
								<input
									id="lab-jitter"
									type="range"
									min={0}
									max={100}
									step={5}
									value={jitterMs}
									onChange={(e) => setJitterMs(Number(e.target.value))}
									className="w-full accent-primary"
								/>
								<select
									aria-label="Jitter distribution"
									value={jitterDist}
									onChange={(e) =>
										setJitterDist(e.target.value as JitterDistribution)
									}
									className="w-full rounded border bg-background px-2 py-1 text-xs"
								>
									<option value="NONE">None (Deterministic)</option>
									<option value="UNIFORM">Uniform Jitter</option>
									<option value="GAUSSIAN">Gaussian (Box-Muller)</option>
								</select>
							</div>

							<div className="space-y-2 rounded-md border p-3">
								<div className="flex items-center justify-between">
									<label className="flex items-center gap-2 text-xs font-medium">
										<input
											type="checkbox"
											checked={speedBumpEnabled}
											onChange={(e) => setSpeedBumpEnabled(e.target.checked)}
										/>
										IEX-Style Asymmetric Speed Bump
									</label>
									<Badge variant={speedBumpEnabled ? 'default' : 'outline'}>
										{speedBumpEnabled ? `${speedBumpMs}ms` : 'OFF'}
									</Badge>
								</div>
								<input
									aria-label="Speed bump milliseconds"
									type="range"
									min={1}
									max={100}
									step={1}
									value={speedBumpMs}
									onChange={(e) => setSpeedBumpMs(Number(e.target.value))}
									className="w-full accent-primary"
								/>
								<p className="text-[11px] text-muted-foreground">
									Delays aggressive crossing/market orders while passive resting quotes bypass.
								</p>
							</div>
						</div>

						<Button type="button" onClick={handleSaveLatency} disabled={busy} size="sm">
							Apply Latency Configuration
						</Button>
					</div>
				)}

				{activeTab === 'microstructure' && (
					<div className="space-y-4">
						<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
							<div className="space-y-1.5">
								<label className="text-xs font-medium" htmlFor="lab-stp-policy">
									Self-Trade Prevention (STP) Policy
								</label>
								<select
									id="lab-stp-policy"
									value={stpPolicy}
									onChange={(e) =>
										setStpPolicy(e.target.value as SelfTradePreventionPolicy)
									}
									className="w-full rounded-md border bg-background px-3 py-2 text-sm"
								>
									{STP_POLICIES.map((p) => (
										<option key={p.value} value={p.value}>
											{p.label}
										</option>
									))}
								</select>
							</div>

							<div className="space-y-1.5">
								<label className="text-xs font-medium" htmlFor="lab-auction-mode">
									Auction Clearing Mode
								</label>
								<div className="flex gap-2">
									<select
										id="lab-auction-mode"
										value={auctionMode}
										onChange={(e) =>
											setAuctionMode(e.target.value as AuctionMode)
										}
										className="flex-1 rounded-md border bg-background px-3 py-2 text-sm"
									>
										<option value="CDA">Continuous Double Auction (CDA)</option>
										<option value="FBA">Frequent Batch Auction (FBA)</option>
									</select>
									{auctionMode === 'FBA' && (
										<Button
											type="button"
											variant="secondary"
											size="sm"
											onClick={handleClearFba}
											disabled={busy}
										>
											Clear Batch
										</Button>
									)}
								</div>
							</div>
						</div>

						<label className="flex items-center gap-2 rounded-md border p-3 text-xs font-medium">
							<input
								type="checkbox"
								checked={spoofThrottle}
								onChange={(e) => setSpoofThrottle(e.target.checked)}
							/>
							Enable Cancellation Throttling & Anti-Spoofing Penalty (max {labConfig.microstructure.maxCancelsPerWindow} cancels / {labConfig.microstructure.cancelWindowMs}ms)
						</label>

						<div className="space-y-3 rounded-md border bg-muted/15 p-3">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<label className="flex items-center gap-2 text-xs font-semibold">
									<input
										type="checkbox"
										checked={autoHaltOnCircuitHit}
										onChange={(e) => setAutoHaltOnCircuitHit(e.target.checked)}
									/>
									Auto-Halt Trading When Circuit Band Is Hit
								</label>
								<div className="flex items-center gap-2">
									<Badge
										variant={activeMarket.isHalted ? 'destructive' : 'outline'}
										className="font-mono text-[10px]"
									>
										{activeSymbol}: {activeMarket.isHalted ? 'HALTED' : 'TRADING'}
									</Badge>
									<Button
										type="button"
										size="sm"
										variant={activeMarket.isHalted ? 'default' : 'destructive'}
										onClick={() => handleToggleSymbolHalt(!activeMarket.isHalted)}
										disabled={busy}
										className="h-7 px-2.5 text-xs"
									>
										{activeMarket.isHalted ? `Resume ${activeSymbol}` : `Halt ${activeSymbol}`}
									</Button>
								</div>
							</div>

							{activeMarket.isHalted && activeMarket.haltReason && (
								<div className="rounded border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
									{activeMarket.haltReason}
									{activeMarket.haltResumeAt
										? ` · Auto-resumes at ${new Date(activeMarket.haltResumeAt).toLocaleTimeString()}`
										: ' · Manual resume required'}
								</div>
							)}

							<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
								<div className="space-y-1">
									<label className="text-xs font-medium" htmlFor="lab-circuit-halt-mode">
										Circuit Halt Recovery Mode
									</label>
									<select
										id="lab-circuit-halt-mode"
										value={circuitHaltMode}
										onChange={(e) =>
											setCircuitHaltMode(e.target.value as CircuitHaltMode)
										}
										disabled={!autoHaltOnCircuitHit}
										className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs disabled:opacity-50"
									>
										<option value="TIMED_COOLDOWN">Timed Cooldown (Auto-Resume)</option>
										<option value="MANUAL_RESUME">Manual Resume Only</option>
									</select>
								</div>

								<div className="space-y-1">
									<div className="flex items-center justify-between text-xs font-medium">
										<label htmlFor="lab-circuit-cooldown-input">
											Halt Cooldown (seconds)
										</label>
										<span className="font-mono text-muted-foreground">
											{circuitHaltCooldownSec}s
										</span>
									</div>
									<div className="flex items-center gap-2">
										<input
											aria-label="Circuit halt cooldown slider"
											type="range"
											min={5}
											max={120}
											step={5}
											value={Math.min(120, Math.max(5, circuitHaltCooldownSec))}
											onChange={(e) =>
												setCircuitHaltCooldownSec(Number(e.target.value))
											}
											disabled={!autoHaltOnCircuitHit || circuitHaltMode !== 'TIMED_COOLDOWN'}
											className="w-full accent-primary disabled:opacity-50"
										/>
										<Input
											id="lab-circuit-cooldown-input"
											type="number"
											min={5}
											max={120}
											step={5}
											value={circuitHaltCooldownSec}
											onChange={(e) => {
												const v = parseInt(e.target.value, 10);
												setCircuitHaltCooldownSec(Number.isNaN(v) ? 5 : v);
											}}
											disabled={!autoHaltOnCircuitHit || circuitHaltMode !== 'TIMED_COOLDOWN'}
											className="h-7 w-20 shrink-0 font-mono text-xs tabular-nums"
										/>
									</div>
								</div>
							</div>
							<p className="text-[11px] text-muted-foreground">
								When enabled, hitting the upper or lower circuit band immediately halts {activeSymbol} and resumes inside the same basePrice band.
							</p>
						</div>

						<Separator />

						<div className="space-y-3">
							<div className="text-xs font-semibold">
								{activeSymbol} Market Parameters (Instant Depth Ladder Clustering)
							</div>
							<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
								<div className="space-y-1 rounded-md border p-2.5">
									<div className="flex justify-between text-xs">
										<label htmlFor="lab-tick-size">Tick Size</label>
										<span className="font-mono">₹{tickSize.toFixed(2)}</span>
									</div>
									<input
										id="lab-tick-size"
										type="range"
										min={0.05}
										max={5.0}
										step={0.05}
										value={tickSize}
										onChange={(e) => setTickSize(Number(e.target.value))}
										className="w-full accent-primary"
									/>
								</div>
								<div className="space-y-1 rounded-md border p-2.5">
									<div className="flex justify-between text-xs">
										<label htmlFor="lab-lot-size">Lot Size</label>
										<span className="font-mono">{lotSize}</span>
									</div>
									<input
										id="lab-lot-size"
										type="range"
										min={1}
										max={25}
										step={1}
										value={lotSize}
										onChange={(e) => setLotSize(Number(e.target.value))}
										className="w-full accent-primary"
									/>
								</div>
								<div className="space-y-1 rounded-md border p-2.5">
									<div className="flex justify-between text-xs">
										<label htmlFor="lab-circuit-pct">Circuit Band</label>
										<span className="font-mono">±{circuitPct}%</span>
									</div>
									<input
										id="lab-circuit-pct"
										type="range"
										min={5}
										max={50}
										step={1}
										value={circuitPct}
										onChange={(e) => setCircuitPct(Number(e.target.value))}
										className="w-full accent-primary"
									/>
								</div>
							</div>
						</div>

						<Button
							type="button"
							onClick={handleSaveMicrostructure}
							disabled={busy}
							size="sm"
						>
							<ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
							Apply Microstructure & Market Rules
						</Button>
					</div>
				)}

				{activeTab === 'feed' && (
					<div className="space-y-4">
						<p className="text-xs text-muted-foreground">
							Control the server WebSocket conflation window and the fixed trading chart window. During high-speed bursts (thousands of orders/sec), the server merges updates into one bounded frame per interval instead of flooding the socket.
						</p>

						<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
							<div className="space-y-2.5 rounded-md border p-3.5">
								<div className="flex items-center justify-between gap-2 text-xs font-medium">
									<label htmlFor="lab-feed-interval-input">
										Socket Broadcast Window (ms)
									</label>
									<Badge variant="outline" className="font-mono text-[11px] tabular-nums">
										{(1000 / Math.max(50, broadcastIntervalMs)).toFixed(1)} updates/sec max
									</Badge>
								</div>

								<div className="flex items-center gap-3">
									<input
										aria-label="Socket broadcast window slider"
										type="range"
										min={50}
										max={5000}
										step={50}
										value={Math.min(5000, Math.max(50, broadcastIntervalMs))}
										onChange={(e) => setBroadcastIntervalMs(Number(e.target.value))}
										className="w-full accent-primary"
									/>
									<Input
										id="lab-feed-interval-input"
										type="number"
										min={50}
										max={5000}
										step={50}
										value={broadcastIntervalMs}
										onChange={(e) => {
											const v = parseInt(e.target.value, 10);
											setBroadcastIntervalMs(Number.isNaN(v) ? 50 : v);
										}}
										className="h-8 w-24 shrink-0 font-mono text-xs tabular-nums"
									/>
								</div>

								<div className="flex flex-wrap gap-1.5">
									{[100, 250, 500, 1000, 2000].map((preset) => (
										<Button
											key={preset}
											type="button"
											size="sm"
											variant={broadcastIntervalMs === preset ? 'default' : 'outline'}
											onClick={() => setBroadcastIntervalMs(preset)}
											className="h-6 px-2 font-mono text-[11px]"
										>
											{preset}ms
										</Button>
									))}
								</div>
								<p className="text-[11px] text-muted-foreground">
									Range: 50–5000ms. Higher values reduce socket &amp; React CPU load under heavy bot/L3 bursts.
								</p>
							</div>

							<div className="space-y-2.5 rounded-md border p-3.5">
								<div className="flex items-center justify-between gap-2 text-xs font-medium">
									<label htmlFor="lab-chart-window-input">
										Fixed Chart Window (points)
									</label>
									<Badge variant="outline" className="font-mono text-[11px] tabular-nums">
										{chartWindowSize} pts
									</Badge>
								</div>

								<div className="flex items-center gap-3">
									<input
										aria-label="Fixed chart window slider"
										type="range"
										min={20}
										max={400}
										step={5}
										value={Math.min(400, Math.max(20, chartWindowSize))}
										onChange={(e) => setChartWindowSize(Number(e.target.value))}
										className="w-full accent-primary"
									/>
									<Input
										id="lab-chart-window-input"
										type="number"
										min={20}
										max={400}
										step={5}
										value={chartWindowSize}
										onChange={(e) => {
											const v = parseInt(e.target.value, 10);
											setChartWindowSize(Number.isNaN(v) ? 20 : v);
										}}
										className="h-8 w-24 shrink-0 font-mono text-xs tabular-nums"
									/>
								</div>

								<div className="flex flex-wrap gap-1.5">
									{[50, 100, 200, 400].map((preset) => (
										<Button
											key={preset}
											type="button"
											size="sm"
											variant={chartWindowSize === preset ? 'default' : 'outline'}
											onClick={() => setChartWindowSize(preset)}
											className="h-6 px-2 font-mono text-[11px]"
										>
											{preset} pts
										</Button>
									))}
								</div>
								<p className="text-[11px] text-muted-foreground">
									Fixed sliding viewport (20–400 points) on the live price graph.
								</p>
							</div>
						</div>

						<Button
							type="button"
							onClick={handleSaveMarketFeed}
							disabled={busy}
							size="sm"
						>
							<Activity className="mr-1.5 h-3.5 w-3.5" />
							Apply Feed &amp; Chart Window Settings
						</Button>
					</div>
				)}

				{activeTab === 'scenarios' && (
					<div className="space-y-4">
						<div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
							<Button
								type="button"
								variant="outline"
								onClick={() => handleRunScenario('LATENCY_ARBITRAGE')}
								disabled={busy}
								className="h-auto flex-col items-start gap-1 p-3 text-left"
							>
								<span className="font-semibold text-xs">1. Latency Arbitrage Race</span>
								<span className="text-[11px] text-muted-foreground font-normal">
									Fast Bot vs Slow Trader ({speedBumpEnabled ? 'IEX Speed Bump ON' : 'Speed Bump OFF'})
								</span>
							</Button>
							<Button
								type="button"
								variant="outline"
								onClick={() => handleRunScenario('SPOOFING_FLOOD')}
								disabled={busy}
								className="h-auto flex-col items-start gap-1 p-3 text-left"
							>
								<span className="font-semibold text-xs">2. Spoofing / Cancel Flood</span>
								<span className="text-[11px] text-muted-foreground font-normal">
									Test rapid layering cancellation throttling
								</span>
							</Button>
							<Button
								type="button"
								variant="outline"
								onClick={() => handleRunScenario('FLASH_CRASH')}
								disabled={busy}
								className="h-auto flex-col items-start gap-1 p-3 text-left"
							>
								<span className="font-semibold text-xs">3. Flash Crash Sweep</span>
								<span className="text-[11px] text-muted-foreground font-normal">
									Simulate multi-tier liquidity vacuum drawdown
								</span>
							</Button>
						</div>

						{scenarioResult && (
							<div className="space-y-3 rounded-lg border bg-muted/20 p-3 text-xs">
								<div className="flex flex-wrap items-center justify-between gap-2">
									<span className="font-semibold">{scenarioResult.scenario}</span>
									<Badge variant="outline" className="font-mono">
										{scenarioResult.symbol}
									</Badge>
								</div>
								<p className="text-foreground">{scenarioResult.summary}</p>
								<div className="flex flex-wrap gap-2">
									{Object.entries(scenarioResult.metrics).map(([k, v]) => (
										<Badge key={k} variant="secondary" className="font-mono text-[11px]">
											{k}: {String(v)}
										</Badge>
									))}
								</div>
								<div className="max-h-44 space-y-1 overflow-y-auto rounded border bg-background p-2 font-mono text-[11px]">
									{scenarioResult.timeline.map((ev) => (
										<div key={ev.step} className="flex items-start justify-between gap-2 border-b py-1 last:border-0">
											<span>
												#{ev.step} [{ev.actor}] {ev.action}: {ev.detail}
											</span>
											<span className="shrink-0 text-muted-foreground">
												{ev.latencyMs}ms
											</span>
										</div>
									))}
								</div>
							</div>
						)}
					</div>
				)}
			</div>
		</dialog>
	);
}
