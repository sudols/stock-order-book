import { create } from 'zustand';
import { io, Socket } from 'socket.io-client';
import {
	DEFAULT_MARKET_PARAMS,
	SUPPORTED_SYMBOLS,
	type ExecutionTrace,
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
} from '@orderbook/shared';
import type { User } from 'firebase/auth';
import { API_URL, trpc } from './trpc';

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

interface AppState {
	// ── Auth ───────────────────────────────
	user: User | null;
	setUser: (user: User | null) => void;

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
}

export const useStore = create<AppState>((set, get) => ({
	// Auth
	user: null,
	setUser: (user) => set({ user }),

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
			if (update.symbol && update.symbol !== get().activeSymbol) return;
			set((state) => ({
				bids: update.bids,
				asks: update.asks,
				obi: update.obi ?? state.obi,
				lastUpdate: update.timestamp,
			}));
		});

		socket.on('priceHistoryDelta', (item: PriceHistoryItem) => {
			if (item.symbol && item.symbol !== get().activeSymbol) return;
			set((state) => ({
				priceHistory: [...state.priceHistory, item].slice(-400),
			}));
		});

		socket.on(
			'priceHistorySnapshotSync',
			(
				payload:
					| PriceHistoryItem[]
					| { symbol: string; history: PriceHistoryItem[] },
			) => {
				const isArray = Array.isArray(payload);
				const history = isArray ? payload : payload.history;
				const sym = isArray ? history[0]?.symbol : payload.symbol;
				if (sym && sym !== get().activeSymbol) return;
				set({ priceHistory: history });
			},
		);

		socket.on('tradeExecuted', (trade: Trade) => {
			if (trade.symbol && trade.symbol !== get().activeSymbol) return;
			set((state) => {
				if (state.recentTrades.some((t) => t.id === trade.id)) return state;
				return {
					recentTrades: [trade, ...state.recentTrades].slice(0, 25),
				};
			});
		});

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

		socket.on('connect', () => {
			console.log('[ws] connected');
			const active = get().activeSymbol;
			if (active !== DEFAULT_SYMBOL) {
				socket.emit('subscribe', active);
			}
		});

		socket.on('disconnect', () => {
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
}));
