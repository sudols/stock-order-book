import { Suspense, lazy, useEffect } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { Link, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
	DEFAULT_MARKET_PARAMS,
	LEARN_ARTICLES,
	SUPPORTED_SYMBOLS,
	type SupportedSymbol,
} from '@orderbook/shared';
import { auth } from './firebase';
import { useStore } from './store';
import { trpc } from './trpc';
import { resolveClientRouteSeo } from './lib/seo';
import { captureUtmFromLocation, trackGrowthEvent } from './lib/growth';
import { SeoHead } from './components/SeoHead';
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

const LearnHub = lazy(() => import('./components/learn/LearnHub'));
const LearnArticle = lazy(() => import('./components/learn/LearnArticle'));
const GrowthDashboard = lazy(() => import('./components/growth/GrowthDashboard'));

function isSupportedSymbol(sym: string): sym is SupportedSymbol {
	return (SUPPORTED_SYMBOLS as readonly string[]).includes(sym);
}

function MarketSimulatorPage() {
	const { symbol: routeSymbolParam } = useParams<{ symbol?: string }>();
	const navigate = useNavigate();

	const user = useStore((s) => s.user);
	const activeSymbol = useStore((s) => s.activeSymbol);
	const marketParams = useStore((s) => s.marketParams);
	const switchSymbol = useStore((s) => s.switchSymbol);
	const error = useStore((s) => s.error);
	const setError = useStore((s) => s.setError);
	const openAuthModal = useStore((s) => s.openAuthModal);

	const normalizedParam = routeSymbolParam?.toUpperCase();
	const isUnknownSymbol = Boolean(
		normalizedParam && !isSupportedSymbol(normalizedParam),
	);

	useEffect(() => {
		if (normalizedParam && isSupportedSymbol(normalizedParam)) {
			if (normalizedParam !== useStore.getState().activeSymbol) {
				switchSymbol(normalizedParam);
			}
		}
	}, [normalizedParam, switchSymbol]);

	if (isUnknownSymbol) {
		return (
			<div className="mx-auto max-w-3xl px-4 py-12 space-y-4">
				<h1 className="text-2xl font-bold">Instrument Not Found: {normalizedParam}</h1>
				<p className="text-sm text-muted-foreground">
					Select one of the active multi-symbol order books below or browse the Knowledge Hub.
				</p>
				<div className="flex flex-wrap gap-2">
					{SUPPORTED_SYMBOLS.map((sym) => (
						<Button key={sym} asChild variant="outline" size="sm" className="font-mono">
							<Link to={`/market/${sym}`}>{sym}</Link>
						</Button>
					))}
				</div>
			</div>
		);
	}

	const activeParams =
		marketParams[activeSymbol] ?? DEFAULT_MARKET_PARAMS[activeSymbol];
	const companyName = activeParams.companyName || activeSymbol;

	return (
		<>
			{/* Multi-Symbol Instrument Selector (FR-04 / S3-04) */}
			<SymbolSelector
				onSymbolSelect={(sym) => {
					navigate(`/market/${sym}`);
				}}
			/>

			<section
				aria-label="Instrument Overview"
				className="border-b bg-muted/20"
			>
				<div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
					<div className="space-y-0.5">
						<h1 className="text-lg font-bold tracking-tight sm:text-xl">
							{activeSymbol} Live Order Book — {companyName}
						</h1>
						<p className="text-xs text-muted-foreground">
							Real-time Price-Time Priority depth, Order Book Imbalance (OBI), and deterministic L3 WAL replay.
							{!user && (
								<>
									{' '}
									<button
										type="button"
										onClick={() => {
											trackGrowthEvent('activation_auth_open', {
												symbol: activeSymbol,
												meta: { trigger: 'hero_banner' },
											});
											openAuthModal(
												'Sign up free to place limit orders, inspect ACID settlement traces, and unlock the AI Tutor.',
											);
										}}
										className="font-medium text-foreground underline underline-offset-2 hover:opacity-80"
									>
										Sign in free to trade &amp; unlock AI Tutor
									</button>
									.
								</>
							)}
						</p>
					</div>
					<div className="flex items-center gap-2 text-xs">
						<Button asChild variant="ghost" size="sm">
							<Link to="/learn/order-book-imbalance">How OBI Works →</Link>
						</Button>
					</div>
				</div>
			</section>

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

			<div className="mx-auto grid max-w-6xl grid-cols-1 gap-5 px-4 py-6 pb-16 lg:grid-cols-3">
				<div className="lg:col-span-2">
					<OrderBookView />
				</div>
				<div className="space-y-5">
					<TradeForm />
					<LatencyCockpit />
				</div>
			</div>

			{/* Deterministic Time-Travel Replay ("Market Flight Recorder") (NR-03 / S4-02) */}
			<TimeTravelScrubber />
		</>
	);
}

export default function App() {
	const location = useLocation();
	const user = useStore((s) => s.user);
	const setUser = useStore((s) => s.setUser);
	const setPortfolio = useStore((s) => s.setPortfolio);
	const setMarketParams = useStore((s) => s.setMarketParams);
	const setTickers = useStore((s) => s.setTickers);
	const marketParams = useStore((s) => s.marketParams);
	const connectSocket = useStore((s) => s.connectSocket);
	const isPlaybackMode = useStore((s) => s.isPlaybackMode);
	const setEngineLabOpen = useStore((s) => s.setEngineLabOpen);
	const setBotPanelOpen = useStore((s) => s.setBotPanelOpen);
	const openAuthModal = useStore((s) => s.openAuthModal);

	const seo = resolveClientRouteSeo(location.pathname, marketParams);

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

	// Capture UTM params & record AARRR acquisition page view on navigation
	useEffect(() => {
		captureUtmFromLocation(location.search);
		const marketMatch = /^\/market\/([a-zA-Z0-9_-]+)$/.exec(location.pathname);
		const symbol = marketMatch ? marketMatch[1].toUpperCase() : undefined;
		trackGrowthEvent('acquisition_view', {
			path: location.pathname,
			...(symbol ? { symbol } : {}),
		});
	}, [location.pathname, location.search]);

	const isMarketRoute =
		location.pathname === '/' || location.pathname.startsWith('/market/');
	const isLearnRoute = location.pathname.startsWith('/learn');
	const isGrowthRoute = location.pathname === '/growth';

	return (
		<div className="flex min-h-screen flex-col bg-background">
			<SeoHead seo={seo} />

			<header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
				<div className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2">
					<div className="flex items-center gap-4">
						<Link
							to="/"
							className="text-base font-semibold tracking-tight hover:opacity-80"
						>
							Glass-Box Order Book
						</Link>
						<Badge variant={isPlaybackMode ? 'outline' : 'secondary'} className="gap-1">
							<span
								className={`h-2 w-2 rounded-full ${
									isPlaybackMode ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse'
								}`}
							/>
							{isPlaybackMode ? 'REPLAY' : 'LIVE'}
						</Badge>

						<nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
							<Button asChild variant={isMarketRoute ? 'secondary' : 'ghost'} size="sm">
								<Link to="/">Live Market</Link>
							</Button>
							<Button asChild variant={isLearnRoute ? 'secondary' : 'ghost'} size="sm">
								<Link to="/learn">Learn</Link>
							</Button>
							<Button asChild variant={isGrowthRoute ? 'secondary' : 'ghost'} size="sm">
								<Link to="/growth">Growth &amp; SEO</Link>
							</Button>
						</nav>
					</div>

					<div className="flex flex-wrap items-center gap-2">
						{user ? (
							<span className="hidden text-sm text-muted-foreground sm:inline">
								{user.email ?? user.uid}
							</span>
						) : (
							<Badge variant="outline" className="hidden text-[11px] sm:inline-flex">
								Guest Preview
							</Badge>
						)}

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

						{user ? (
							<>
								<Button
									variant="secondary"
									size="sm"
									onClick={async () => {
										try {
											const token = await user.getIdToken();
											await trpc.extendMarketMaker.mutate({
												token,
												durationMs: 90 * 1000,
											});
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
							</>
						) : (
							<Button
								variant="default"
								size="sm"
								onClick={() => {
									trackGrowthEvent('activation_auth_open', {
										meta: { trigger: 'header_cta' },
									});
									openAuthModal(
										'Create a free account or sign in to trade, customize bots, and unlock the AI Microstructure Tutor.',
									);
								}}
							>
								Sign In / Sign Up
							</Button>
						)}
					</div>
				</div>

				<nav
					aria-label="Mobile primary navigation"
					className="flex items-center gap-1 border-t px-4 py-1.5 md:hidden"
				>
					<Button asChild variant={isMarketRoute ? 'secondary' : 'ghost'} size="sm">
						<Link to="/">Live Market</Link>
					</Button>
					<Button asChild variant={isLearnRoute ? 'secondary' : 'ghost'} size="sm">
						<Link to="/learn">Learn</Link>
					</Button>
					<Button asChild variant={isGrowthRoute ? 'secondary' : 'ghost'} size="sm">
						<Link to="/growth">Growth &amp; SEO</Link>
					</Button>
				</nav>
			</header>

			<main className="flex-1">
				<Suspense
					fallback={
						<div className="mx-auto max-w-6xl px-4 py-10 text-sm text-muted-foreground">
							Loading view...
						</div>
					}
				>
					<Routes>
						<Route path="/" element={<MarketSimulatorPage />} />
						<Route path="/market/:symbol" element={<MarketSimulatorPage />} />
						<Route path="/learn" element={<LearnHub />} />
						<Route path="/learn/:slug" element={<LearnArticle />} />
						<Route path="/growth" element={<GrowthDashboard />} />
						<Route
							path="*"
							element={
								<div className="mx-auto max-w-3xl px-4 py-12 space-y-4">
									<h1 className="text-2xl font-bold">Page Not Found</h1>
									<p className="text-sm text-muted-foreground">
										The requested route does not exist. Jump back into a live order book or explore
										our market microstructure guides.
									</p>
									<div className="flex flex-wrap gap-3">
										<Button asChild variant="default">
											<Link to="/">Open Live Simulator</Link>
										</Button>
										<Button asChild variant="outline">
											<Link to="/learn">Knowledge Hub</Link>
										</Button>
									</div>
								</div>
							}
						/>
					</Routes>
				</Suspense>
			</main>

			<footer className="border-t bg-muted/20">
				<div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 py-8 text-xs text-muted-foreground sm:grid-cols-3">
					<div className="space-y-2">
						<p className="font-semibold text-foreground">Glass-Box Order Book Simulator</p>
						<p className="leading-relaxed">
							Interactive multi-symbol limit order book with ACID row locks, double-entry ledgers,
							OBI telemetry, and Level 3 deterministic replay.
						</p>
					</div>

					<div className="space-y-2">
						<p className="font-semibold text-foreground">Live Market Books</p>
						<ul className="flex flex-wrap gap-x-3 gap-y-1">
							{SUPPORTED_SYMBOLS.map((sym) => (
								<li key={sym}>
									<Link to={`/market/${sym}`} className="font-mono hover:text-foreground hover:underline">
										{sym}
									</Link>
								</li>
							))}
						</ul>
					</div>

					<div className="space-y-2">
						<p className="font-semibold text-foreground">Knowledge Hub &amp; SEO</p>
						<ul className="space-y-1">
							{LEARN_ARTICLES.slice(0, 3).map((article) => (
								<li key={article.slug}>
									<Link to={`/learn/${article.slug}`} className="hover:text-foreground hover:underline">
										{article.shortTitle}
									</Link>
								</li>
							))}
							<li className="pt-1 flex items-center gap-3">
								<Link to="/learn" className="font-medium text-foreground hover:underline">
									All Guides
								</Link>
								<a
									href="/sitemap.xml"
									target="_blank"
									rel="noreferrer"
									className="hover:text-foreground hover:underline"
								>
									sitemap.xml
								</a>
								<a
									href="/robots.txt"
									target="_blank"
									rel="noreferrer"
									className="hover:text-foreground hover:underline"
								>
									robots.txt
								</a>
							</li>
						</ul>
					</div>
				</div>
			</footer>

			{/* PLG Modal Sign-In / Sign-Up Gate */}
			<AuthGate mode="modal" />

			{/* Agentic AI Market Microstructure Tutor (NR-02) — Strictly gated behind login */}
			{user && <AITutorDrawer />}

			{/* "Glass-Box" Execution Trace Collision Tree Modal (NR-01 / S3-02) */}
			<ExecutionTraceModal />

			{/* Engine Modifiability & Microstructure Sandbox Modal (NR-08 / S4-05) */}
			<EngineLabModal />

			{/* Multi-Agent Bot Simulator & Pricing Controls */}
			<BotControlPanel />
		</div>
	);
}
