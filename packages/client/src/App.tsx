import { useEffect } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './firebase';
import { useStore } from './store';
import { trpc } from './trpc';
import { AuthGate } from './components/AuthGate';
import { SymbolSelector } from './components/SymbolSelector';
import { OrderBookView } from './components/OrderBook';
import { TradeForm } from './components/TradeForm';
import { AITutorDrawer } from './components/AITutorDrawer';
import { ExecutionTraceModal } from './components/ExecutionTraceModal';
import { TimeTravelScrubber } from './components/TimeTravelScrubber';
import { LatencyCockpit } from './components/LatencyCockpit';
import { EngineLabModal } from './components/engine-lab/EngineLabModal';
import { BotControlPanel } from './components/BotControlPanel';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export default function App() {
	const user = useStore((s) => s.user);
	const setUser = useStore((s) => s.setUser);
	const setPortfolio = useStore((s) => s.setPortfolio);
	const setMarketParams = useStore((s) => s.setMarketParams);
	const setTickers = useStore((s) => s.setTickers);
	const connectSocket = useStore((s) => s.connectSocket);
	const error = useStore((s) => s.error);
	const setError = useStore((s) => s.setError);
	const isPlaybackMode = useStore((s) => s.isPlaybackMode);
	const setEngineLabOpen = useStore((s) => s.setEngineLabOpen);
	const setBotPanelOpen = useStore((s) => s.setBotPanelOpen);

	useEffect(() => {
		if (!auth) return;
		const unsub = onAuthStateChanged(auth, (fbUser) => {
			setUser(fbUser);
		});
		return unsub;
	}, [setUser]);

	useEffect(() => {
		connectSocket();
	}, [connectSocket]);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const [symbols, tickers] = await Promise.all([
					trpc.getSymbols.query(),
					trpc.getSymbolTickers.query(),
				]);
				if (cancelled) return;
				if (symbols) setMarketParams(symbols);
				if (tickers) setTickers(tickers);
			} catch {
				// Fallback to DEFAULT_MARKET_PARAMS already seeded in store
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [setMarketParams, setTickers]);

	useEffect(() => {
		if (!user) {
			setPortfolio(null);
			return;
		}
		(async () => {
			try {
				const token = await user.getIdToken();
				const activeSymbol = useStore.getState().activeSymbol;
				const p = await trpc.getPortfolio.query({ token, symbol: activeSymbol });
				setPortfolio(p);

				// Automatically trigger MarketMaker for 3 minutes on login
				await trpc.extendMarketMaker.mutate({ token, durationMs: 3 * 60 * 1000 });
			} catch {
				// ignore transient fetch failures
			}
		})();
	}, [user, setPortfolio]);

	if (!user) return <AuthGate />;

	return (
		<div className="min-h-screen bg-background">
			<header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
				<div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
					<div className="flex items-center gap-3">
						<h1 className="text-base font-semibold tracking-tight">
							Order Book
						</h1>
						<Badge variant={isPlaybackMode ? 'outline' : 'secondary'} className="gap-1">
							<span
								className={`h-2 w-2 rounded-full ${
									isPlaybackMode ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse'
								}`}
							/>
							{isPlaybackMode ? 'REPLAY' : 'LIVE'}
						</Badge>
					</div>
					<div className="flex items-center gap-2">
						<span className="hidden text-sm text-muted-foreground sm:inline">
							{user.email ?? user.uid}
						</span>
						<Button
							variant="outline"
							size="sm"
							onClick={() => setEngineLabOpen(true)}
						>
							Engine Lab
						</Button>
						<Button
							variant="outline"
							size="sm"
							onClick={() => setBotPanelOpen(true)}
						>
							Bot Controls
						</Button>
						<Button
							variant="secondary"
							size="sm"
							onClick={async () => {
								if (!user) return;
								try {
									const token = await user.getIdToken();
									await trpc.extendMarketMaker.mutate({ token, durationMs: 90 * 1000 });
								} catch (e) {
									console.error('Failed to trigger market maker', e);
								}
							}}
						>
							Trigger MarketMaker
						</Button>
						<Button
							variant="outline"
							size="sm"
							onClick={() => {
								if (!auth) return;
								signOut(auth).then(() => setUser(null));
							}}
						>
							Sign out
						</Button>
					</div>
				</div>
			</header>

			{/* Multi-Symbol Instrument Selector (FR-04 / S3-04) */}
			<SymbolSelector />

			{error && (
				<div className="mx-auto mt-4 max-w-6xl px-4">
					<Alert variant="destructive">
						<AlertDescription className="flex items-center justify-between gap-4">
							<span>{error}</span>
							<Button
								variant="ghost"
								size="sm"
								onClick={() => setError(null)}
								className="h-auto p-1 text-destructive hover:bg-destructive/10 hover:text-destructive"
							>
								Dismiss
							</Button>
						</AlertDescription>
					</Alert>
				</div>
			)}

			<main className="mx-auto grid max-w-6xl grid-cols-1 gap-5 px-4 py-6 pb-24 lg:grid-cols-3">
				<div className="lg:col-span-2">
					<OrderBookView />
				</div>
				<div className="space-y-5">
					<TradeForm />
					<LatencyCockpit />
				</div>
			</main>

			{/* Deterministic Time-Travel Replay ("Market Flight Recorder") (NR-03 / S4-02) */}
			<TimeTravelScrubber />

			{/* Agentic AI Market Microstructure Tutor (NR-02) */}
			<AITutorDrawer />

			{/* "Glass-Box" Execution Trace Collision Tree Modal (NR-01 / S3-02) */}
			<ExecutionTraceModal />

			{/* Engine Modifiability & Microstructure Sandbox Modal (NR-08 / S4-05) */}
			<EngineLabModal />

			{/* Multi-Agent Bot Simulator & Pricing Controls */}
			<BotControlPanel />
		</div>
	);
}
