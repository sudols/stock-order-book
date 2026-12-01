import { create } from 'zustand';
import { io, Socket } from 'socket.io-client';
import {
	DEFAULT_ENGINE_LAB_CONFIG,
	DEFAULT_MARKET_PARAMS,
	SUPPORTED_SYMBOLS,
	type EngineLabConfig,
	type ExecutionTrace,
	type ExecutionTelemetry,
	type MarketParams,
	type OBIMetrics,
	type Order,
	type OrderBookSnapshot,
	type OrderBookUpdate,
	type Portfolio,
	type PriceHistoryItem,
	type SupportedSymbol,
	type SymbolTicker,
	type Trade,
	type WalEventRecord,
} from '@orderbook/shared';
import type { User } from 'firebase/auth';
import { API_URL, trpc } from './trpc';
import { reconstructBookStateAtIndex } from './lib/wal-replay';

const DEFAULT_SYMBOL: SupportedSymbol = 'TCS';

interface SymbolCachedSnapshot {
	bids: Order[];
	asks: Order[];
	priceHistory: PriceHistoryItem[];
	obi: OBIMetrics | null;
	recentTrades: Trade[];
	lastUpdate: number;
}

function buildInitialTickers(
	paramsMap: Record<string, MarketParams> = DEFAULT_MARKET_PARAMS,
): Record<string, SymbolTicker> {
	const tickers: Record<string, SymbolTicker> = {};
	const now = Date.now();
	for (const sym of SUPPORTED_SYMBOLS) {
		const p = paramsMap[sym] ?? DEFAULT_MARKET_PARAMS[sym];
		const limitPct = p.circuitLimitPct ?? 10.0;
		tickers[sym] = {
			symbol: sym,
			ltp: null,
			basePrice: p.basePrice,
			change: 0,
			changePct: 0,
			lowerBand: Number((p.basePrice * (1 - limitPct / 100)).toFixed(2)),
			upperBand: Number((p.basePrice * (1 + limitPct / 100)).toFixed(2)),
			timestamp: now,
		};
	}
	return tickers;
}

function appendPriceHistoryItems(
	existing: PriceHistoryItem[],
	incoming: PriceHistoryItem[],
): PriceHistoryItem[] {
	if (incoming.length === 0) return existing;
	let lastSeq: number | undefined;
	for (let i = existing.length - 1; i >= 0; i--) {
		if (typeof existing[i].seq === 'number') {
			lastSeq = existing[i].seq;
			break;
		}
	}

	const filtered = incoming.filter((item) => {
		if (typeof item.seq === 'number' && lastSeq !== undefined) {
			if (item.seq <= lastSeq) return false;
			lastSeq = item.seq;
		}
		return true;
	});

	if (filtered.length === 0) return existing;
	return [...existing, ...filtered].slice(-400);
}

interface AppState {
	// ── Auth & PLG Auth Modal ──────────────
	user: User | null;
	isAdmin: boolean;
	authReady: boolean;
	setUser: (user: User | null, isAdmin?: boolean) => void;
	setAuthReady: (ready: boolean) => void;
	authModalOpen: boolean;
	authModalReason: string | null;
	authModalMode: 'signin' | 'signup';
	openAuthModal: (reason?: string, mode?: 'signin' | 'signup') => void;
	closeAuthModal: () => void;

	// ── Multi-Symbol State (FR-04 / S3-04) ─
	activeSymbol: SupportedSymbol;
	marketParams: Record<string, MarketParams>;
	tickers: Record<string, SymbolTicker>;
	symbolSnapshots: Record<string, SymbolCachedSnapshot>;
	setMarketParams: (params: Record<string, MarketParams>) => void;
	setTickers: (tickers: Record<string, SymbolTicker>) => void;
	switchSymbol: (symbol: SupportedSymbol) => void;

	// ── Order Book ─────────────────────────
	bids: Order[];
	asks: Order[];
	priceHistory: PriceHistoryItem[];
	obi: OBIMetrics | null;
	recentTrades: Trade[];
	lastUpdate: number;

	// ── Portfolio ──────────────────────────
	portfolio: Portfolio | null;
	setPortfolio: (p: Portfolio | null) => void;

	// ── Socket.io ──────────────────────────
	socket: Socket | null;
	connectSocket: () => void;
	disconnectSocket: () => void;

	// ── UI ─────────────────────────────────
	error: string | null;
	setError: (e: string | null) => void;

	// ── Execution Trace (NR-01 / S3-02) ────
	activeExecutionTrace: ExecutionTrace | null;
	executionTraceHistory: ExecutionTrace[];
	setActiveExecutionTrace: (trace: ExecutionTrace | null) => void;
	addExecutionTrace: (trace: ExecutionTrace) => void;

	// ── Dual-Engine Latency Telemetry (NR-04 / S4-03) ──
	telemetrySamples: ExecutionTelemetry[];
	latestSocketRttMs: number | null;
	recordTelemetrySample: (sample: ExecutionTelemetry) => void;
	clearTelemetry: () => void;

	// ── Engine Modifiability & Microstructure Lab (NR-08 / S4-05) ──
	engineLabOpen: boolean;
	engineLabTab: 'structures' | 'latency' | 'microstructure' | 'feed' | 'scenarios';
	engineLabConfig: EngineLabConfig;
	lastOrderReceiptMs: number | null;
	setEngineLabOpen: (open: boolean) => void;
	setEngineLabTab: (tab: 'structures' | 'latency' | 'microstructure' | 'feed' | 'scenarios') => void;
	openEngineLab: (tab?: 'structures' | 'latency' | 'microstructure' | 'feed' | 'scenarios') => void;
	setEngineLabConfig: (config: EngineLabConfig) => void;
	setLastOrderReceiptMs: (ms: number | null) => void;

	// ── Multi-Agent Bot Simulator Panel ──
	botPanelOpen: boolean;
	setBotPanelOpen: (open: boolean) => void;

	// ── Time-Travel Replay ("Flight Recorder") (NR-03 / S4-02) ──
	isPlaybackMode: boolean;
	isPlaying: boolean;
	playbackSpeed: 0.25 | 0.5 | 1 | 2;
	replayEvents: WalEventRecord[];
	replayInitialOrders: Order[];
	replayIndex: number;
	replaySummary: string;
	highlightedOrderIds: string[];
	liveSnapshotBackup: SymbolCachedSnapshot | null;
	enterPlaybackMode: (events: WalEventRecord[], initialOrders?: Order[]) => void;
	exitPlaybackMode: () => void;
	seekReplayIndex: (index: number) => void;
	stepReplay: (delta: number) => void;
	setIsPlaying: (playing: boolean) => void;
	setPlaybackSpeed: (speed: 0.25 | 0.5 | 1 | 2) => void;
}

export const useStore = create<AppState>((set, get) => ({
	// Auth & PLG Auth Modal
	user: null,
	isAdmin: false,
	authReady: false,
	setUser: (user, isAdmin = false) =>
		set((state) => ({
			user,
			isAdmin: user ? Boolean(isAdmin) : false,
			authModalOpen: user ? false : state.authModalOpen,
			authModalReason: user ? null : state.authModalReason,
		})),
	setAuthReady: (authReady) => set({ authReady }),
	authModalOpen: false,
	authModalReason: null,
	authModalMode: 'signup',
	openAuthModal: (reason, mode = 'signup') =>
		set({
			authModalOpen: true,
			authModalReason: reason ?? null,
			authModalMode: mode,
		}),
	closeAuthModal: () =>
		set({
			authModalOpen: false,
			authModalReason: null,
		}),

	// Multi-Symbol
	activeSymbol: DEFAULT_SYMBOL,
	marketParams: { ...DEFAULT_MARKET_PARAMS },
	tickers: buildInitialTickers(DEFAULT_MARKET_PARAMS),
	symbolSnapshots: {},
	setMarketParams: (params) =>
		set((state) => {
			const nextTickers = { ...state.tickers };
			for (const [sym, p] of Object.entries(params)) {
				const existing = nextTickers[sym];
				const limitPct = p.circuitLimitPct ?? 10.0;
				const lowerBand = Number((p.basePrice * (1 - limitPct / 100)).toFixed(2));
				const upperBand = Number((p.basePrice * (1 + limitPct / 100)).toFixed(2));
				const ltp = existing?.ltp ?? null;
				const change =
					ltp !== null && p.basePrice > 0
						? Number((ltp - p.basePrice).toFixed(2))
						: 0;
				const changePct =
					ltp !== null && p.basePrice > 0
						? Number((((ltp - p.basePrice) / p.basePrice) * 100).toFixed(2))
						: 0;
				nextTickers[sym] = {
					symbol: sym,
					ltp,
					basePrice: p.basePrice,
					change,
					changePct,
					lowerBand,
					upperBand,
					timestamp: existing?.timestamp ?? Date.now(),
				};
			}
			return { marketParams: params, tickers: nextTickers };
		}),
	setTickers: (tickers) =>
		set((state) => ({
			tickers: { ...state.tickers, ...tickers },
		})),
	switchSymbol: (symbol) => {
		const state = get();
		const prevSymbol = state.activeSymbol;
		if (symbol === prevSymbol) return;

		const prevSnapshot: SymbolCachedSnapshot = {
			bids: state.bids,
			asks: state.asks,
			priceHistory: state.priceHistory,
			obi: state.obi,
			recentTrades: state.recentTrades,
			lastUpdate: state.lastUpdate,
		};

		const cached = state.symbolSnapshots[symbol];

		set({
			activeSymbol: symbol,
			isPlaybackMode: false,
			isPlaying: false,
			replayEvents: [],
			replayInitialOrders: [],
			replayIndex: 0,
			replaySummary: '',
			highlightedOrderIds: [],
			liveSnapshotBackup: null,
			bids: cached?.bids ?? [],
			asks: cached?.asks ?? [],
			priceHistory: cached?.priceHistory ?? [],
			obi: cached?.obi ?? null,
			recentTrades: cached?.recentTrades ?? [],
			lastUpdate: cached?.lastUpdate ?? 0,
			error: null,
			symbolSnapshots: {
				...state.symbolSnapshots,
				[prevSymbol]: prevSnapshot,
			},
		});

		const { socket, user } = get();
		if (socket) {
			socket.emit('unsubscribe', prevSymbol);
			socket.emit('subscribe', symbol);
		}

		if (user) {
			user
				.getIdToken()
				.then((token) => trpc.getPortfolio.query({ token, symbol }))
				.then((p) => {
					// Guard against stale async response if user switched tabs again
					if (get().activeSymbol === symbol) {
						set({ portfolio: p });
					}
				})
				.catch(() => {
					// ignore transient portfolio sync errors
				});
		}
	},

	// Order Book
	bids: [],
	asks: [],
	priceHistory: [],
	obi: null,
	recentTrades: [],
	lastUpdate: 0,

	// Portfolio
	portfolio: null,
	setPortfolio: (portfolio) => set({ portfolio }),

	// Socket
	socket: null,
	connectSocket: () => {
		if (get().socket) return; // already connected

		const socket = io(API_URL, {
			transports: ['websocket'],
		});

		socket.on('orderbookSnapshot', (snapshot: OrderBookSnapshot) => {
			if (get().isPlaybackMode) return;
			if (snapshot.symbol && snapshot.symbol !== get().activeSymbol) return;
			const sym = snapshot.symbol || get().activeSymbol;
			set((state) => {
				const nextTickers = { ...state.tickers };
				if (snapshot.ltp !== undefined && nextTickers[sym]) {
					const base = nextTickers[sym].basePrice;
					const ltp = snapshot.ltp;
					nextTickers[sym] = {
						...nextTickers[sym],
						ltp,
						change: ltp !== null && base > 0 ? Number((ltp - base).toFixed(2)) : 0,
						changePct:
							ltp !== null && base > 0
								? Number((((ltp - base) / base) * 100).toFixed(2))
								: 0,
						timestamp: snapshot.timestamp,
					};
				}
				return {
					bids: snapshot.bids,
					asks: snapshot.asks,
					priceHistory: snapshot.priceHistory || [],
					obi: snapshot.obi ?? null,
					recentTrades: snapshot.recentTrades ?? [],
					lastUpdate: snapshot.timestamp,
					tickers: nextTickers,
				};
			});
		});

		socket.on('orderbookUpdate', (update: OrderBookUpdate) => {
			if (get().isPlaybackMode) return;
			if (update.symbol && update.symbol !== get().activeSymbol) return;
			set((state) => ({
				bids: update.bids,
				asks: update.asks,
				obi: update.obi ?? state.obi,
				lastUpdate: update.timestamp,
			}));
		});

		socket.on('priceHistoryDelta', (item: PriceHistoryItem) => {
			if (get().isPlaybackMode) return;
			if (item.symbol && item.symbol !== get().activeSymbol) return;
			set((state) => ({
				priceHistory: appendPriceHistoryItems(state.priceHistory, [item]),
			}));
		});

		socket.on(
			'priceHistoryBatch',
			(payload: { symbol?: string; items: PriceHistoryItem[] }) => {
				if (get().isPlaybackMode) return;
				if (!payload?.items?.length) return;
				if (payload.symbol && payload.symbol !== get().activeSymbol) return;
				set((state) => ({
					priceHistory: appendPriceHistoryItems(state.priceHistory, payload.items),
				}));
			},
		);

		socket.on(
			'priceHistorySnapshotSync',
			(
				payload:
					| PriceHistoryItem[]
					| { symbol: string; history: PriceHistoryItem[] },
			) => {
				if (get().isPlaybackMode) return;
				const isArray = Array.isArray(payload);
				const history = isArray ? payload : payload.history;
				const sym = isArray ? history[0]?.symbol : payload.symbol;
				if (sym && sym !== get().activeSymbol) return;
				set({ priceHistory: history });
			},
		);

		socket.on('tradeExecuted', (trade: Trade) => {
			if (get().isPlaybackMode) return;
			if (trade.symbol && trade.symbol !== get().activeSymbol) return;
			set((state) => {
				if (state.recentTrades.some((t) => t.id === trade.id)) return state;
				return {
					recentTrades: [trade, ...state.recentTrades].slice(0, 25),
				};
			});
		});

		socket.on(
			'tradeBatch',
			(payload: { symbol?: string; trades: Trade[] }) => {
				if (get().isPlaybackMode) return;
				if (!payload?.trades?.length) return;
				if (payload.symbol && payload.symbol !== get().activeSymbol) return;
				set((state) => {
					const seen = new Set(state.recentTrades.map((t) => t.id));
					const fresh = payload.trades.filter((t) => {
						if (seen.has(t.id)) return false;
						seen.add(t.id);
						return true;
					});
					if (fresh.length === 0) return state;
					return {
						recentTrades: [...fresh, ...state.recentTrades].slice(0, 25),
					};
				});
			},
		);

		socket.on('symbolTickers', (tickers: Record<string, SymbolTicker>) => {
			if (!tickers) return;
			set((state) => ({
				tickers: { ...state.tickers, ...tickers },
			}));
		});

		socket.on('symbolTickerUpdate', (ticker: SymbolTicker) => {
			if (!ticker?.symbol) return;
			set((state) => ({
				tickers: {
					...state.tickers,
					[ticker.symbol]: ticker,
				},
			}));
		});

		socket.on('engineLabConfigUpdate', (config: EngineLabConfig) => {
			if (!config) return;
			set({
				engineLabConfig: {
					...DEFAULT_ENGINE_LAB_CONFIG,
					...config,
					feed: {
						...DEFAULT_ENGINE_LAB_CONFIG.feed,
						...(config.feed ?? {}),
					},
				},
			});
		});

		socket.on('marketParamsUpdate', (params: Record<string, MarketParams>) => {
			if (!params) return;
			get().setMarketParams(params);
		});

		socket.on('executionTelemetry', (sample: ExecutionTelemetry) => {
			if (!sample) return;
			const now = Date.now();
			const rawTransit = now - sample.serverBroadcastTimestamp;
			const fallbackRtt = get().latestSocketRttMs;
			const networkLatencyMs =
				rawTransit > 0.1
					? Number(rawTransit.toFixed(2))
					: fallbackRtt !== null
						? Number((fallbackRtt / 2).toFixed(2))
						: 0.4;
			get().recordTelemetrySample({
				...sample,
				networkLatencyMs,
			});
		});

		socket.on('connect', () => {
			console.log('[ws] connected');
			const active = get().activeSymbol;
			if (active !== DEFAULT_SYMBOL) {
				socket.emit('subscribe', active);
			}
			const sendTs = performance.now();
			socket.emit('telemetry:ping', Date.now(), () => {
				const rtt = Number((performance.now() - sendTs).toFixed(2));
				set({ latestSocketRttMs: rtt });
			});
		});

		const pingInterval = setInterval(() => {
			if (!socket.connected) return;
			const sendTs = performance.now();
			socket.emit('telemetry:ping', Date.now(), () => {
				const rtt = Number((performance.now() - sendTs).toFixed(2));
				set({ latestSocketRttMs: rtt });
			});
		}, 5000);

		socket.on('disconnect', () => {
			clearInterval(pingInterval);
			console.log('[ws] disconnected');
		});

		set({ socket });
	},
	disconnectSocket: () => {
		const { socket } = get();
		if (socket) {
			socket.removeAllListeners();
			socket.disconnect();
			set({ socket: null });
		}
	},

	// UI
	error: null,
	setError: (error) => set({ error }),

	// Execution Trace
	activeExecutionTrace: null,
	executionTraceHistory: [],
	setActiveExecutionTrace: (activeExecutionTrace) => set({ activeExecutionTrace }),
	addExecutionTrace: (trace) =>
		set((state) => ({
			executionTraceHistory: [trace, ...state.executionTraceHistory].slice(0, 20),
		})),

	// Dual-Engine Latency Telemetry (NR-04 / S4-03)
	telemetrySamples: [],
	latestSocketRttMs: null,
	recordTelemetrySample: (sample) =>
		set((state) => ({
			telemetrySamples: [sample, ...state.telemetrySamples].slice(0, 60),
		})),
	clearTelemetry: () => set({ telemetrySamples: [] }),

	// Time-Travel Replay (NR-03 / S4-02)
	isPlaybackMode: false,
	isPlaying: false,
	playbackSpeed: 1,
	replayEvents: [],
	replayInitialOrders: [],
	replayIndex: 0,
	replaySummary: '',
	highlightedOrderIds: [],
	liveSnapshotBackup: null,
	enterPlaybackMode: (events, initialOrders = []) => {
		const state = get();
		const backup: SymbolCachedSnapshot =
			state.liveSnapshotBackup ?? {
				bids: state.bids,
				asks: state.asks,
				priceHistory: state.priceHistory,
				obi: state.obi,
				recentTrades: state.recentTrades,
				lastUpdate: state.lastUpdate,
			};

		const initialIndex = events.length > 0 ? events.length - 1 : 0;
		const replayed = reconstructBookStateAtIndex(
			state.activeSymbol,
			events,
			initialIndex,
			initialOrders,
		);

		set({
			isPlaybackMode: true,
			isPlaying: false,
			replayEvents: events,
			replayInitialOrders: initialOrders,
			replayIndex: initialIndex,
			liveSnapshotBackup: backup,
			bids: replayed.bids,
			asks: replayed.asks,
			obi: replayed.obi,
			recentTrades: replayed.recentTrades,
			priceHistory: replayed.priceHistory,
			highlightedOrderIds: replayed.highlightedOrderIds,
			replaySummary: replayed.eventSummary,
			lastUpdate: Date.now(),
		});
	},
	exitPlaybackMode: () => {
		const state = get();
		const backup = state.liveSnapshotBackup;
		set({
			isPlaybackMode: false,
			isPlaying: false,
			highlightedOrderIds: [],
			replaySummary: '',
			liveSnapshotBackup: null,
			...(backup
				? {
						bids: backup.bids,
						asks: backup.asks,
						priceHistory: backup.priceHistory,
						obi: backup.obi,
						recentTrades: backup.recentTrades,
						lastUpdate: backup.lastUpdate,
					}
				: {}),
		});
		// Re-subscribe to refresh live socket state immediately
		if (state.socket) {
			state.socket.emit('subscribe', state.activeSymbol);
		}
	},
	seekReplayIndex: (index) => {
		const state = get();
		if (state.replayEvents.length === 0) return;
		const clamped = Math.max(0, Math.min(index, state.replayEvents.length - 1));
		const replayed = reconstructBookStateAtIndex(
			state.activeSymbol,
			state.replayEvents,
			clamped,
			state.replayInitialOrders,
		);
		set({
			replayIndex: clamped,
			bids: replayed.bids,
			asks: replayed.asks,
			obi: replayed.obi,
			recentTrades: replayed.recentTrades,
			priceHistory: replayed.priceHistory,
			highlightedOrderIds: replayed.highlightedOrderIds,
			replaySummary: replayed.eventSummary,
			lastUpdate: Date.now(),
		});
	},
	stepReplay: (delta) => {
		const state = get();
		if (!state.isPlaybackMode || state.replayEvents.length === 0) return;
		const next = Math.max(
			0,
			Math.min(state.replayIndex + delta, state.replayEvents.length - 1),
		);
		if (next === state.replayIndex && state.isPlaying && delta > 0) {
			set({ isPlaying: false });
			return;
		}
		state.seekReplayIndex(next);
	},
	setIsPlaying: (isPlaying) => set({ isPlaying }),
	setPlaybackSpeed: (playbackSpeed) => set({ playbackSpeed }),

	// Engine Modifiability & Microstructure Lab (NR-08 / S4-05)
	engineLabOpen: false,
	engineLabTab: 'structures',
	engineLabConfig: DEFAULT_ENGINE_LAB_CONFIG,
	lastOrderReceiptMs: null,
	setEngineLabOpen: (engineLabOpen) => set({ engineLabOpen }),
	setEngineLabTab: (engineLabTab) => set({ engineLabTab }),
	openEngineLab: (tab) =>
		set((state) => ({
			engineLabOpen: true,
			engineLabTab: tab ?? state.engineLabTab,
		})),
	setEngineLabConfig: (engineLabConfig) =>
		set({
			engineLabConfig: {
				...DEFAULT_ENGINE_LAB_CONFIG,
				...engineLabConfig,
				feed: {
					...DEFAULT_ENGINE_LAB_CONFIG.feed,
					...(engineLabConfig.feed ?? {}),
				},
			},
		}),
	setLastOrderReceiptMs: (lastOrderReceiptMs) => set({ lastOrderReceiptMs }),

	// Multi-Agent Bot Simulator Panel
	botPanelOpen: false,
	setBotPanelOpen: (botPanelOpen) => set({ botPanelOpen }),
}));
