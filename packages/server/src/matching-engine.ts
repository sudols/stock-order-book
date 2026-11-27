import { v4 as uuidv4 } from 'uuid';
import {
	type Order,
	type Trade,
	type Result,
	type PriceHistoryItem,
	type MarketParams,
	type SymbolTicker,
	type CollisionNode,
	type CollisionTier,
	type ExecutionTrace,
	type ExecutionTelemetry,
	type DataStructureConfig,
	type EngineLabConfig,
	type HotSwapReport,
	type MarketFeedConfig,
	type SupportedSymbol,
	type WalMatchPayload,
	DEFAULT_ENGINE_LAB_CONFIG,
	DEFAULT_MARKET_PARAMS,
	SUPPORTED_SYMBOLS,
} from '@orderbook/shared';
import { OrderBook } from './orderbook.js';
import type { PortfolioManager, SettlementResult } from './portfolio-manager.js';
import type { WalEventInput, WalRecoveryService } from './services/wal-recovery.js';
import { LatencyMiddleware } from './services/latency-middleware.js';
import { MicrostructurePolicyEngine } from './services/microstructure-policy.js';
import { ModularOrderBook } from './services/modular-orderbook.js';

function formatMakerAlias(userId: string): string {
	if (userId === 'sim-bot-mm') return 'MM Bot';
	if (userId === 'sim-bot-whale') return 'Whale Bot';
	if (userId === 'sim-bot-retail') return 'Retail Bot';
	if (userId === 'sim-bot-medium') return 'Medium Bot';
	if (userId === 'sim-bot-momentum') return 'Momentum Bot';
	if (userId === 'sim-bot-mean-rev') return 'Mean-Rev Bot';
	if (userId === 'sim-bot-noise') return 'Noise Bot';
	if (userId === 'mock-market-maker-bot' || userId.startsWith('sim-')) {
		return 'Market Maker';
	}
	return `User ${userId.slice(0, 8)}`;
}

/**
 * Incrementally records maker-taker collisions across price tiers and FIFO queues
 * to produce an exact "Glass-Box" ExecutionTrace (NR-01 / S3-02).
 */
class ExecutionTraceRecorder {
	private tiersMap = new Map<number, CollisionTier>();
	private nodes: CollisionNode[] = [];
	private filledQuantity = 0;
	private totalValue = 0;

	record(trade: Trade, makerOrder: Order, makerRemainingAfter: number): void {
		let tier = this.tiersMap.get(trade.price);
		if (!tier) {
			tier = {
				tierIndex: this.tiersMap.size + 1,
				price: trade.price,
				totalQuantity: 0,
				tierSubtotal: 0,
				makers: [],
			};
			this.tiersMap.set(trade.price, tier);
		}

		const queueRank = tier.makers.length + 1;
		const subtotal = Number((trade.price * trade.quantity).toFixed(4));

		const node: CollisionNode = {
			tradeId: trade.id,
			makerOrderId: makerOrder.id,
			makerUserId: makerOrder.userId,
			makerAlias: formatMakerAlias(makerOrder.userId),
			price: trade.price,
			filledQuantity: trade.quantity,
			makerRemainingAfter,
			queueRank,
			tierIndex: tier.tierIndex,
			subtotal,
		};

		tier.makers.push(node);
		tier.totalQuantity += trade.quantity;
		tier.tierSubtotal = Number((tier.tierSubtotal + subtotal).toFixed(4));

		this.nodes.push(node);
		this.filledQuantity += trade.quantity;
		this.totalValue += trade.price * trade.quantity;
	}

	build(
		order: Order,
		symbol: string,
		remainingQuantity: number,
		transactionId?: string,
	): ExecutionTrace | undefined {
		if (this.nodes.length === 0 || this.filledQuantity === 0) {
			return undefined;
		}

		const bestPrice = this.nodes[0].price;
		const totalValue = Number(this.totalValue.toFixed(4));
		const vwap = Number((totalValue / this.filledQuantity).toFixed(4));
		const slippage = Number(Math.abs(vwap - bestPrice).toFixed(4));
		const slippagePct =
			bestPrice > 0 ? Number(((slippage / bestPrice) * 100).toFixed(4)) : 0;

		return {
			traceId: uuidv4(),
			symbol,
			takerOrderId: order.id,
			takerUserId: order.userId,
			takerSide: order.side,
			takerOrderType: order.orderType || 'LIMIT',
			requestedQuantity: order.quantity,
			filledQuantity: this.filledQuantity,
			remainingQuantity,
			bestPrice,
			vwap,
			slippage,
			slippagePct,
			totalValue,
			tiers: Array.from(this.tiersMap.values()),
			nodes: this.nodes,
			timestamp: Date.now(),
			...(transactionId ? { transactionId } : {}),
		};
	}
}

/**
 * MatchingEngine (Multi-Symbol Architecture — FR-04)
 *
 * Maintains independent, concurrent order books for multiple symbols (TCS, INFY, RELIANCE, HDFCBANK).
 * Enforces market parameters:
 *   - Minimum Tick Size (e.g. ₹0.05)
 *   - Standard Lot Size (e.g. 1 share)
 *   - Dynamic Daily Circuit Breakers (±10% band around basePrice)
 *   - Trading Halt status
 *
 * Runs price-time priority matching per symbol and delegates balance updates to PortfolioManager.
 */
const MAX_RECENT_TRADES_PER_SYMBOL = 50;
const MAX_PRICE_HISTORY_POINTS = 400;
const DEFAULT_PRICE_HISTORY_COALESCE_MS = 32;

export class MatchingEngine {
	private orderBooks: Map<string, OrderBook> = new Map();
	private marketParams: Map<string, MarketParams> = new Map();
	private priceHistories: Map<string, PriceHistoryItem[]> = new Map();
	private priceHistorySeqs: Map<string, number> = new Map();
	private recentTrades: Map<string, Trade[]> = new Map();
	private lastTradedPrices: Map<string, number> = new Map();
	private lastPushTimestamps: Map<string, number> = new Map();
	private pendingPriceHistoryBatches: Map<string, PriceHistoryItem[]> = new Map();
	private priceHistoryFlushTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();
	private haltResumeTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();
	private priceHistoryCoalesceMs = DEFAULT_PRICE_HISTORY_COALESCE_MS;
	private recentTelemetry: Map<string, ExecutionTelemetry[]> = new Map();
	private dataStructureConfig: DataStructureConfig = {
		...DEFAULT_ENGINE_LAB_CONFIG.dataStructures,
	};
	private feedConfig: MarketFeedConfig = {
		...DEFAULT_ENGINE_LAB_CONFIG.feed,
	};
	public readonly latencyMiddleware = new LatencyMiddleware();
	public readonly microstructurePolicy = new MicrostructurePolicyEngine();
	public defaultSymbol: string = 'DEFAULT';

	public onPriceHistoryPush?: (item: PriceHistoryItem, symbol: string) => void;
	public onPriceHistoryBatch?: (items: PriceHistoryItem[], symbol: string) => void;
	public onPriceHistorySnapshot?: (history: PriceHistoryItem[], symbol: string) => void;
	public onTradeExecuted?: (trade: Trade, symbol: string) => void;
	public onExecutionTelemetry?: (telemetry: ExecutionTelemetry, symbol: string) => void;
	public onMarketParamsChanged?: (allParams: Record<string, MarketParams>, symbol: string) => void;

	constructor(
		booksOrBook?: OrderBook | Map<string, OrderBook> | Record<string, OrderBook>,
		private portfolioManager?: PortfolioManager,
		params?: Map<string, MarketParams> | Record<string, MarketParams>,
		private walService?: WalRecoveryService,
	) {
		// 1. Initialize Market Parameters
		if (params) {
			if (params instanceof Map) {
				this.marketParams = new Map(params);
			} else {
				this.marketParams = new Map(Object.entries(params));
			}
		} else {
			for (const [sym, config] of Object.entries(DEFAULT_MARKET_PARAMS)) {
				this.marketParams.set(sym, { ...config });
			}
		}

		// 2. Initialize Order Books
		if (booksOrBook instanceof Map) {
			this.orderBooks = new Map(booksOrBook);
			const firstKey = booksOrBook.keys().next().value;
			if (firstKey) this.defaultSymbol = firstKey;
		} else if (
			booksOrBook &&
			typeof booksOrBook === 'object' &&
			!('addOrder' in booksOrBook)
		) {
			this.orderBooks = new Map(Object.entries(booksOrBook));
			const firstKey = Object.keys(booksOrBook)[0];
			if (firstKey) this.defaultSymbol = firstKey;
		} else if (booksOrBook && 'addOrder' in booksOrBook) {
			const sym = (booksOrBook as OrderBook).symbol || 'DEFAULT';
			this.orderBooks.set(sym, booksOrBook as OrderBook);
			this.defaultSymbol = sym;
		} else {
			// Default initialization for core symbols
			for (const sym of SUPPORTED_SYMBOLS) {
				this.orderBooks.set(sym, new OrderBook(sym));
			}
			this.defaultSymbol = 'TCS';
		}
	}

	/**
	 * Attach or replace the Write-Ahead Log recovery service (NR-06 / S4-01).
	 */
	public setWalService(walService: WalRecoveryService | undefined): void {
		this.walService = walService;
	}

	/**
	 * Returns the current Engine Lab configuration across data structures, latency, policies, and feed (NR-08 / S4-05).
	 */
	public getEngineLabConfig(): EngineLabConfig {
		return {
			dataStructures: { ...this.dataStructureConfig },
			latency: this.latencyMiddleware.getConfig(),
			microstructure: this.microstructurePolicy.getConfig(),
			feed: { ...this.feedConfig },
		};
	}

	/**
	 * Updates market-feed conflation & frontend chart window settings.
	 */
	public updateMarketFeedConfig(patch: Partial<MarketFeedConfig>): MarketFeedConfig {
		if (patch.broadcastIntervalMs !== undefined && Number.isFinite(patch.broadcastIntervalMs)) {
			this.feedConfig.broadcastIntervalMs = Math.min(
				5000,
				Math.max(50, Math.round(patch.broadcastIntervalMs)),
			);
		}
		if (patch.chartWindowSize !== undefined && Number.isFinite(patch.chartWindowSize)) {
			this.feedConfig.chartWindowSize = Math.min(
				400,
				Math.max(20, Math.round(patch.chartWindowSize)),
			);
		}
		return { ...this.feedConfig };
	}

	/**
	 * Sets the internal price-history coalescing delay (set to 0 when an external
	 * fixed-interval MarketFeedBroadcaster manages the broadcast window).
	 */
	public setPriceHistoryCoalesceMs(ms: number): void {
		this.priceHistoryCoalesceMs = Math.max(0, Math.round(ms));
	}

	/**
	 * Hot-swaps Price Level Index & Intra-Price Queue containers across all symbol books
	 * without dropping any resting orders and preserving strict FIFO queue rank.
	 */
	public hotSwapOrderBooks(nextConfig: DataStructureConfig): HotSwapReport[] {
		this.dataStructureConfig = { ...nextConfig };
		const reports: HotSwapReport[] = [];

		for (const [sym, existingBook] of this.orderBooks.entries()) {
			if (existingBook instanceof ModularOrderBook) {
				reports.push(existingBook.hotSwap(nextConfig));
			} else {
				const startNs = process.hrtime.bigint();
				const beforeSize = existingBook.size;
				const upgraded = ModularOrderBook.fromOrderBook(existingBook, nextConfig);
				this.orderBooks.set(sym, upgraded);
				reports.push({
					symbol: sym,
					previous: {
						priceIndex: 'BINARY_SEARCH_ARRAY',
						intraPriceQueue: 'ARRAY_SLICE',
					},
					current: { ...nextConfig },
					migratedOrders: upgraded.size,
					droppedOrders: Math.max(0, beforeSize - upgraded.size),
					durationUs: Number(
						(Number(process.hrtime.bigint() - startNs) / 1000).toFixed(2),
					),
				});
			}
		}

		return reports;
	}

	private wouldCrossOpposite(book: OrderBook, order: Order): boolean {
		const opposite =
			order.side === 'buy' ? book.getBestAsk() : book.getBestBid();
		if (!opposite) return false;
		if (order.orderType === 'MARKET') return true;
		return order.side === 'buy'
			? order.price >= opposite.price
			: order.price <= opposite.price;
	}

	private canFillEntireOrder(book: OrderBook, order: Order): boolean {
		const isMarket = order.orderType === 'MARKET';
		const levels = book.getDepthLevels(
			order.side === 'buy' ? 'sell' : 'buy',
			1000,
		);
		let available = 0;
		for (const lvl of levels) {
			const acceptable =
				isMarket ||
				(order.side === 'buy'
					? order.price >= lvl.price
					: order.price <= lvl.price);
			if (!acceptable) break;
			available += lvl.quantity;
			if (available >= order.quantity) return true;
		}
		return false;
	}

	private prepareRestingSlice(order: Order, remainingQty: number): Order {
		if (
			order.execFlag === 'ICEBERG' &&
			order.displayQuantity &&
			order.displayQuantity > 0 &&
			remainingQty > order.displayQuantity
		) {
			return {
				...order,
				quantity: order.displayQuantity,
				icebergReserve: remainingQty - order.displayQuantity,
			};
		}
		return { ...order, quantity: remainingQty };
	}

	private replenishIcebergIfNeeded(book: OrderBook, maker: Order): void {
		if (
			maker.execFlag === 'ICEBERG' &&
			maker.icebergReserve &&
			maker.icebergReserve > 0
		) {
			const nextSlice = Math.min(
				maker.displayQuantity || maker.icebergReserve,
				maker.icebergReserve,
			);
			const nextReserve = maker.icebergReserve - nextSlice;
			book.addOrder({
				...maker,
				quantity: nextSlice,
				icebergReserve: nextReserve,
				timestamp: Date.now(),
			});
		}
	}

	/**
	 * Replay a historical/WAL trade record into recentTrades, LTP, and priceHistory
	 * without triggering external trade broadcasts or WAL re-writes.
	 */
	public replayTradeRecord(symbol: string, trade: Trade, emit: boolean = false): void {
		const existing = this.recentTrades.get(symbol) ?? [];
		const updated = [trade, ...existing].slice(0, MAX_RECENT_TRADES_PER_SYMBOL);
		this.recentTrades.set(symbol, updated);
		this.lastTradedPrices.set(symbol, trade.price);
		this.recordTradePrice(symbol, trade.price, trade.timestamp, emit);
		if (emit) {
			this.onTradeExecuted?.(trade, symbol);
		}
	}

	/**
	 * Retrieve the order book for a given symbol, or default.
	 */
	public getOrderBook(symbol: string = this.defaultSymbol): OrderBook | undefined {
		return this.orderBooks.get(symbol);
	}

	/**
	 * Retrieve or create an order book for a symbol.
	 */
	public getOrCreateOrderBook(symbol: string = this.defaultSymbol): OrderBook {
		let book = this.orderBooks.get(symbol);
		if (!book) {
			book = new OrderBook(symbol);
			this.orderBooks.set(symbol, book);
		}
		return book;
	}

	/**
	 * Get all managed order books.
	 */
	public getAllOrderBooks(): Map<string, OrderBook> {
		return this.orderBooks;
	}

	/**
	 * Get market parameters for a symbol.
	 */
	public getMarketParams(symbol: string): MarketParams | undefined {
		return this.marketParams.get(symbol);
	}

	/**
	 * Set or update market parameters for a symbol.
	 */
	public setMarketParams(symbol: string, params: MarketParams): void {
		this.marketParams.set(symbol, { ...params });
	}

	/**
	 * Halts or resumes trading for a symbol (with optional auto-resume cooldown),
	 * preserving the symbol's existing basePrice and circuit band.
	 */
	public setSymbolHalted(
		symbol: string,
		isHalted: boolean,
		options?: { reason?: string; resumeAfterMs?: number },
	): MarketParams | undefined {
		const existing = this.marketParams.get(symbol);
		if (!existing) return undefined;

		const existingTimer = this.haltResumeTimers.get(symbol);
		if (existingTimer) {
			clearTimeout(existingTimer);
			this.haltResumeTimers.delete(symbol);
		}

		const resumeAfterMs =
			isHalted && options?.resumeAfterMs && options.resumeAfterMs > 0
				? Math.round(options.resumeAfterMs)
				: undefined;

		const updated: MarketParams = {
			...existing,
			isHalted,
			haltReason: isHalted ? options?.reason : undefined,
			haltResumeAt: isHalted && resumeAfterMs ? Date.now() + resumeAfterMs : null,
		};
		this.marketParams.set(symbol, updated);

		if (isHalted && resumeAfterMs) {
			const timer = setTimeout(() => {
				this.haltResumeTimers.delete(symbol);
				this.setSymbolHalted(symbol, false);
			}, resumeAfterMs);
			timer.unref?.();
			this.haltResumeTimers.set(symbol, timer);
		}

		this.onMarketParamsChanged?.(this.getAllMarketParams(), symbol);
		return { ...updated };
	}

	/**
	 * Get all registered market parameters.
	 */
	public getAllMarketParams(): Record<string, MarketParams> {
		const result: Record<string, MarketParams> = {};
		for (const [sym, p] of this.marketParams.entries()) {
			result[sym] = { ...p };
		}
		return result;
	}

	/**
	 * Backward compatibility: returns price history for default symbol.
	 */
	get priceHistory(): PriceHistoryItem[] {
		return this.getPriceHistory(this.defaultSymbol);
	}

	/**
	 * Get price history for a specific symbol.
	 */
	public getPriceHistory(symbol: string = this.defaultSymbol): PriceHistoryItem[] {
		return this.priceHistories.get(symbol) ?? [];
	}

	/**
	 * Get recent trades for a specific symbol (newest first, up to `limit`).
	 */
	public getRecentTrades(symbol: string = this.defaultSymbol, limit: number = 25): Trade[] {
		const trades = this.recentTrades.get(symbol) ?? [];
		return trades.slice(0, Math.max(0, limit));
	}

	/**
	 * Get the last traded price for a specific symbol, or null if no trades have executed yet.
	 */
	public getLastTradedPrice(symbol: string = this.defaultSymbol): number | null {
		return this.lastTradedPrices.get(symbol) ?? null;
	}

	/**
	 * Compute real-time ticker summary (LTP, 24h/session change, circuit bands) for a symbol.
	 */
	public getSymbolTicker(symbol: string): SymbolTicker {
		const params =
			this.marketParams.get(symbol) ??
			DEFAULT_MARKET_PARAMS[symbol as SupportedSymbol];
		const basePrice = params?.basePrice ?? 0;
		const limitPct = params?.circuitLimitPct ?? 10.0;
		const lowerBand = Number((basePrice * (1 - limitPct / 100)).toFixed(2));
		const upperBand = Number((basePrice * (1 + limitPct / 100)).toFixed(2));
		const ltp = this.getLastTradedPrice(symbol);
		const change =
			ltp !== null && basePrice > 0 ? Number((ltp - basePrice).toFixed(2)) : 0;
		const changePct =
			ltp !== null && basePrice > 0
				? Number((((ltp - basePrice) / basePrice) * 100).toFixed(2))
				: 0;

		return {
			symbol,
			ltp,
			basePrice,
			change,
			changePct,
			lowerBand,
			upperBand,
			timestamp: Date.now(),
		};
	}

	/**
	 * Compute real-time ticker summaries for all registered symbols.
	 */
	public getAllSymbolTickers(): Record<string, SymbolTicker> {
		const tickers: Record<string, SymbolTicker> = {};
		for (const sym of this.marketParams.keys()) {
			tickers[sym] = this.getSymbolTicker(sym);
		}
		for (const sym of this.orderBooks.keys()) {
			if (!tickers[sym] && sym !== 'DEFAULT') {
				tickers[sym] = this.getSymbolTicker(sym);
			}
		}
		return tickers;
	}

	/**
	 * Get recent latency telemetry samples for a symbol (newest first).
	 */
	public getRecentTelemetry(symbol: string = this.defaultSymbol, limit: number = 30): ExecutionTelemetry[] {
		const list = this.recentTelemetry.get(symbol) ?? [];
		return list.slice(0, Math.max(0, limit));
	}

	private recordTelemetry(symbol: string, telemetry: ExecutionTelemetry): void {
		const existing = this.recentTelemetry.get(symbol) ?? [];
		this.recentTelemetry.set(symbol, [telemetry, ...existing].slice(0, 50));
		this.onExecutionTelemetry?.(telemetry, symbol);
	}

	private recordTradeExecution(symbol: string, trade: Trade): void {
		const existing = this.recentTrades.get(symbol) ?? [];
		const updated = [trade, ...existing].slice(0, MAX_RECENT_TRADES_PER_SYMBOL);
		this.recentTrades.set(symbol, updated);
		this.lastTradedPrices.set(symbol, trade.price);
		this.recordTradePrice(symbol, trade.price, trade.timestamp, true);
		this.onTradeExecuted?.(trade, symbol);
		this.checkCircuitBreakerHalt(symbol, trade.price);
	}

	private checkCircuitBreakerHalt(symbol: string, tradePrice: number): void {
		const policy = this.microstructurePolicy.getConfig();
		if (!policy.autoHaltOnCircuitHit) return;

		const params = this.marketParams.get(symbol);
		if (!params || params.isHalted || params.basePrice <= 0) return;

		const limitPct = params.circuitLimitPct ?? 10.0;
		const lowerBand = Number((params.basePrice * (1 - limitPct / 100)).toFixed(2));
		const upperBand = Number((params.basePrice * (1 + limitPct / 100)).toFixed(2));

		const hitLower = tradePrice <= lowerBand + 1e-5;
		const hitUpper = tradePrice >= upperBand - 1e-5;
		if (!hitLower && !hitUpper) return;

		const sideLabel = hitUpper ? 'upper' : 'lower';
		const bandPrice = hitUpper ? upperBand : lowerBand;
		const reason = `Circuit breaker triggered at ${sideLabel} band (₹${bandPrice.toFixed(2)})`;

		if (policy.circuitHaltMode === 'TIMED_COOLDOWN') {
			const cooldownSec = Math.min(120, Math.max(5, Math.round(policy.circuitHaltCooldownSec || 15)));
			this.setSymbolHalted(symbol, true, {
				reason,
				resumeAfterMs: cooldownSec * 1000,
			});
		} else {
			this.setSymbolHalted(symbol, true, { reason });
		}
	}

	private flushPriceHistoryBatch(symbol: string): void {
		const timer = this.priceHistoryFlushTimers.get(symbol);
		if (timer) {
			clearTimeout(timer);
			this.priceHistoryFlushTimers.delete(symbol);
		}

		const pending = this.pendingPriceHistoryBatches.get(symbol);
		if (!pending || pending.length === 0) return;
		this.pendingPriceHistoryBatches.delete(symbol);
		this.lastPushTimestamps.set(symbol, Date.now());

		if (this.onPriceHistoryBatch) {
			this.onPriceHistoryBatch(pending, symbol);
			return;
		}
		if (this.onPriceHistoryPush) {
			for (const item of pending) {
				this.onPriceHistoryPush(item, symbol);
			}
		}
	}

	private recordTradePrice(
		symbol: string,
		price: number,
		tradeTimestamp?: number,
		emit: boolean = true,
	) {
		const now = Date.now();
		const ts = tradeTimestamp && tradeTimestamp > 0 ? tradeTimestamp : now;
		const timeStr = new Date(ts).toLocaleTimeString([], {
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
		});

		let history = this.priceHistories.get(symbol);
		if (!history) {
			history = [];
			this.priceHistories.set(symbol, history);
		}

		const seq = (this.priceHistorySeqs.get(symbol) ?? 0) + 1;
		this.priceHistorySeqs.set(symbol, seq);

		const newItem: PriceHistoryItem = {
			time: timeStr,
			price,
			symbol,
			timestamp: ts,
			seq,
		};
		history.push(newItem);

		// Keep a consistent sliding window matching client store and WAL replay (never dropping the latest point)
		if (history.length > MAX_PRICE_HISTORY_POINTS) {
			history.splice(0, history.length - MAX_PRICE_HISTORY_POINTS);
		}

		if (!emit || (!this.onPriceHistoryPush && !this.onPriceHistoryBatch)) {
			return;
		}

		if (this.priceHistoryCoalesceMs <= 0) {
			this.lastPushTimestamps.set(symbol, now);
			if (this.onPriceHistoryPush) {
				this.onPriceHistoryPush(newItem, symbol);
			} else if (this.onPriceHistoryBatch) {
				this.onPriceHistoryBatch([newItem], symbol);
			}
			return;
		}

		const pending = this.pendingPriceHistoryBatches.get(symbol);
		const lastPush = this.lastPushTimestamps.get(symbol) ?? 0;

		if ((!pending || pending.length === 0) && now - lastPush >= this.priceHistoryCoalesceMs) {
			this.lastPushTimestamps.set(symbol, now);
			if (this.onPriceHistoryPush) {
				this.onPriceHistoryPush(newItem, symbol);
			} else if (this.onPriceHistoryBatch) {
				this.onPriceHistoryBatch([newItem], symbol);
			}
			return;
		}

		const queue = pending ?? [];
		queue.push(newItem);
		if (queue.length > MAX_PRICE_HISTORY_POINTS) {
			queue.splice(0, queue.length - MAX_PRICE_HISTORY_POINTS);
		}
		this.pendingPriceHistoryBatches.set(symbol, queue);

		if (!this.priceHistoryFlushTimers.has(symbol)) {
			const delay = Math.max(1, this.priceHistoryCoalesceMs - (now - lastPush));
			const timer = setTimeout(() => {
				this.flushPriceHistoryBatch(symbol);
			}, delay);
			timer.unref?.();
			this.priceHistoryFlushTimers.set(symbol, timer);
		}
	}

	/**
	 * Validate & match an incoming order against the appropriate symbol book.
	 * Returns executed trades + any remaining (resting) order.
	 */
	/**
	 * Validate & match an incoming order against the appropriate symbol book (synchronous).
	 * Returns executed trades + any remaining (resting) order.
	 */
	placeOrder(
		order: Order,
	): Result<{ trades: Trade[]; remainingOrder: Order | null; executionTrace?: ExecutionTrace; telemetry?: ExecutionTelemetry }> {
		const symbol = order.symbol || this.defaultSymbol;
		const isMarket = order.orderType === 'MARKET';

		// ── Input validation ───────────────────────────────
		if (isMarket) {
			if (order.price <= 0) {
				order.price = order.side === 'buy' ? 1_000_000 : 0.05;
			}
		} else {
			if (order.price <= 0) return { error: 'Price must be positive' };
			if (order.price > 1_000_000) return { error: 'Price too high' };
		}
		if (order.quantity <= 0) return { error: 'Quantity must be positive' };
		if (order.quantity > 10_000) return { error: 'Quantity too high' };

		// ── Market Parameters Validation (FR-04) ───────────
		const params = this.marketParams.get(symbol);
		if (params) {
			// 1. Trading Halt check
			if (params.isHalted) {
				return { error: `Trading is halted for symbol ${symbol}` };
			}

			// 2. Standard Lot Size check
			if (params.lotSize > 0 && order.quantity % params.lotSize !== 0) {
				return {
					error: `Invalid lot size: quantity ${order.quantity} must be a multiple of lot size ${params.lotSize}`,
				};
			}

			// 3. Minimum Tick Size check (e.g. ₹0.05) - only for limit orders
			if (!isMarket && params.tickSize > 0) {
				const ticks = order.price / params.tickSize;
				const roundedTicks = Math.round(ticks);
				if (Math.abs(ticks - roundedTicks) > 1e-5) {
					return {
						error: `Invalid tick size: price ₹${order.price.toFixed(2)} must be a multiple of ₹${params.tickSize.toFixed(2)}`,
					};
				}
			}

			// 4. Dynamic Daily Circuit Breakers (±10% band around basePrice) - only for limit orders
			if (!isMarket && params.basePrice > 0) {
				const limitPct = params.circuitLimitPct ?? 10.0;
				const lowerBand = Number(
					(params.basePrice * (1 - limitPct / 100)).toFixed(2),
				);
				const upperBand = Number(
					(params.basePrice * (1 + limitPct / 100)).toFixed(2),
				);

				if (order.price < lowerBand - 1e-5 || order.price > upperBand + 1e-5) {
					return {
						error: `Price ₹${order.price.toFixed(2)} is outside the ±${limitPct}% circuit band [₹${lowerBand.toFixed(2)}, ₹${upperBand.toFixed(2)}] for ${symbol}`,
					};
				}
			}
		}

		// ── Balance Affordability Check ─────────────────────
		if (
			this.portfolioManager &&
			!this.portfolioManager.canAfford(
				order.userId,
				order.side,
				order.price,
				order.quantity,
			)
		) {
			return { error: 'Insufficient funds' };
		}

		// ── Retrieve OrderBook for Symbol ───────────────────
		const book = this.getOrCreateOrderBook(symbol);

		// ── Microstructure Execution Flag Pre-Checks (NR-08) ─
		if (order.execFlag === 'POST_ONLY' && this.wouldCrossOpposite(book, order)) {
			return {
				error: 'POST_ONLY order rejected: would immediately cross the spread and take liquidity',
			};
		}

		if (order.execFlag === 'FOK' && !this.canFillEntireOrder(book, order)) {
			return {
				success: {
					trades: [],
					remainingOrder: null,
				},
			};
		}

		// ── Matching loop (timed in nanoseconds) ───────────
		const trades: Trade[] = [];
		const traceRecorder = new ExecutionTraceRecorder();
		let remainingQty = order.quantity;
		let stpCancelledNewest = false;
		const matchStartNs = process.hrtime.bigint();

		while (remainingQty > 0) {
			const opposite =
				order.side === 'buy'
					? book.getBestAsk()
					: book.getBestBid();

			if (!opposite) break;

			const canMatch = isMarket
				? true
				: order.side === 'buy'
					? order.price >= opposite.price
					: order.price <= opposite.price;

			if (!canMatch) break;

			// Self-Trade Prevention (STP) check
			const stp = this.microstructurePolicy.evaluateSelfTrade(
				order,
				opposite,
				remainingQty,
			);
			if (stp.action === 'CANCEL_NEWEST') {
				remainingQty = 0;
				stpCancelledNewest = true;
				break;
			}
			if (stp.action === 'CANCEL_OLDEST') {
				book.removeOrder(opposite.id);
				continue;
			}
			if (stp.action === 'DECREMENT_AND_CANCEL') {
				remainingQty -= stp.decrementedQty;
				if (opposite.quantity <= stp.decrementedQty) {
					book.removeOrder(opposite.id);
				} else {
					opposite.quantity -= stp.decrementedQty;
				}
				if (remainingQty <= 0) {
					stpCancelledNewest = true;
					break;
				}
				continue;
			}

			// Execute trade at maker's price
			const tradeQty = Math.min(remainingQty, opposite.quantity);
			const makerRemainingAfter = opposite.quantity - tradeQty;

			const trade: Trade = {
				id: uuidv4(),
				symbol,
				buyOrderId: order.side === 'buy' ? order.id : opposite.id,
				sellOrderId: order.side === 'sell' ? order.id : opposite.id,
				buyerId: order.side === 'buy' ? order.userId : opposite.userId,
				sellerId: order.side === 'sell' ? order.userId : opposite.userId,
				price: opposite.price, // taker gets maker's price
				quantity: tradeQty,
				timestamp: Date.now(),
			};

			traceRecorder.record(trade, opposite, makerRemainingAfter);
			trades.push(trade);
			remainingQty -= tradeQty;

			// Update or remove the resting order
			if (opposite.quantity === tradeQty) {
				book.removeOrder(opposite.id);
				this.replenishIcebergIfNeeded(book, opposite);
			} else {
				opposite.quantity -= tradeQty;
			}

			if (this.portfolioManager) {
				this.portfolioManager.executeTrade(trade);
			}
			this.recordTradeExecution(symbol, trade);
			if (this.marketParams.get(symbol)?.isHalted) {
				break;
			}
		}
		const matchEndNs = process.hrtime.bigint();
		const matchingLatencyNs = Number(matchEndNs - matchStartNs);
		const matchingLatencyUs = Number((matchingLatencyNs / 1000).toFixed(3));

		let telemetry: ExecutionTelemetry | undefined;
		if (trades.length > 0) {
			const nowTs = Date.now();
			telemetry = {
				symbol,
				tradeId: trades[trades.length - 1].id,
				matchingLatencyNs,
				matchingLatencyUs,
				dbSettlementLatencyMs: 0,
				serverBroadcastTimestamp: nowTs,
				totalEngineLatencyMs: Number((matchingLatencyNs / 1_000_000).toFixed(4)),
				tradeCount: trades.length,
				timestamp: nowTs,
			};
			this.recordTelemetry(symbol, telemetry);
		}

		const executionTrace = traceRecorder.build(order, symbol, remainingQty);

		// Remaining quantity rests on the book (only for limit orders, unless IOC / FOK / STP-cancelled / halted)
		const canRest =
			!isMarket &&
			!stpCancelledNewest &&
			!this.marketParams.get(symbol)?.isHalted &&
			order.execFlag !== 'IOC' &&
			order.execFlag !== 'FOK';
		if (remainingQty > 0 && canRest) {
			const restingOrder = this.prepareRestingSlice(
				{ ...order, symbol },
				remainingQty,
			);
			book.addOrder(restingOrder);
			return {
				success: {
					trades,
					remainingOrder: restingOrder,
					...(executionTrace ? { executionTrace } : {}),
					...(telemetry ? { telemetry } : {}),
				},
			};
		}

		return {
			success: {
				trades,
				remainingOrder: null,
				...(executionTrace ? { executionTrace } : {}),
				...(telemetry ? { telemetry } : {}),
			},
		};
	}

	/**
	 * Asynchronously validate, match, and atomically settle an incoming order (NR-01 / S2-05).
	 * If matching generates trades, executes multi-counterparty atomic settlement under
	 * REPEATABLE READ isolation. If settlement fails, book modifications are cleanly rolled back.
	 */
	async placeOrderAsync(
		order: Order,
	): Promise<
		Result<{
			trades: Trade[];
			remainingOrder: Order | null;
			settlement?: SettlementResult;
			executionTrace?: ExecutionTrace;
			telemetry?: ExecutionTelemetry;
		}>
	> {
		const symbol = order.symbol || this.defaultSymbol;
		const isMarket = order.orderType === 'MARKET';

		// ── Input validation ───────────────────────────────
		if (isMarket) {
			if (order.price <= 0) {
				order.price = order.side === 'buy' ? 1_000_000 : 0.05;
			}
		} else {
			if (order.price <= 0) return { error: 'Price must be positive' };
			if (order.price > 1_000_000) return { error: 'Price too high' };
		}
		if (order.quantity <= 0) return { error: 'Quantity must be positive' };
		if (order.quantity > 10_000) return { error: 'Quantity too high' };

		// ── Market Parameters Validation (FR-04) ───────────
		const params = this.marketParams.get(symbol);
		if (params) {
			// 1. Trading Halt check
			if (params.isHalted) {
				return { error: `Trading is halted for symbol ${symbol}` };
			}

			// 2. Standard Lot Size check
			if (params.lotSize > 0 && order.quantity % params.lotSize !== 0) {
				return {
					error: `Invalid lot size: quantity ${order.quantity} must be a multiple of lot size ${params.lotSize}`,
				};
			}

			// 3. Minimum Tick Size check (e.g. ₹0.05) - only for limit orders
			if (!isMarket && params.tickSize > 0) {
				const ticks = order.price / params.tickSize;
				const roundedTicks = Math.round(ticks);
				if (Math.abs(ticks - roundedTicks) > 1e-5) {
					return {
						error: `Invalid tick size: price ₹${order.price.toFixed(2)} must be a multiple of ₹${params.tickSize.toFixed(2)}`,
					};
				}
			}

			// 4. Dynamic Daily Circuit Breakers (±10% band around basePrice) - only for limit orders
			if (!isMarket && params.basePrice > 0) {
				const limitPct = params.circuitLimitPct ?? 10.0;
				const lowerBand = Number(
					(params.basePrice * (1 - limitPct / 100)).toFixed(2),
				);
				const upperBand = Number(
					(params.basePrice * (1 + limitPct / 100)).toFixed(2),
				);

				if (order.price < lowerBand - 1e-5 || order.price > upperBand + 1e-5) {
					return {
						error: `Price ₹${order.price.toFixed(2)} is outside the ±${limitPct}% circuit band [₹${lowerBand.toFixed(2)}, ₹${upperBand.toFixed(2)}] for ${symbol}`,
					};
				}
			}
		}

		// ── Retrieve OrderBook for Symbol ───────────────────
		const book = this.getOrCreateOrderBook(symbol);

		// ── Synthetic Wire Delay & Asymmetric IEX Speed Bump (NR-08) ──
		const isAggressive = this.wouldCrossOpposite(book, order);
		const delayBreakdown = await this.latencyMiddleware.applyWireAndSpeedBumpDelay(
			isAggressive,
		);

		// ── Frequent Batch Auction (FBA) Mode ────────────────
		if (
			this.microstructurePolicy.getConfig().auctionMode === 'FBA' &&
			order.execFlag !== 'IOC' &&
			order.execFlag !== 'FOK'
		) {
			this.microstructurePolicy.queueFbaOrder(symbol, { ...order, symbol });
			return {
				success: {
					trades: [],
					remainingOrder: { ...order, symbol },
				},
			};
		}

		// ── Microstructure Execution Flag Pre-Checks ────────
		if (order.execFlag === 'POST_ONLY' && this.wouldCrossOpposite(book, order)) {
			return {
				error: 'POST_ONLY order rejected: would immediately cross the spread and take liquidity',
			};
		}

		if (order.execFlag === 'FOK' && !this.canFillEntireOrder(book, order)) {
			return {
				success: {
					trades: [],
					remainingOrder: null,
				},
			};
		}

		// ── Matching loop with Rollback Stack ───────────────
		interface RestingRollbackItem {
			order: Order;
			hadRemaining: boolean;
			originalQty: number;
		}

		const rollbackStack: RestingRollbackItem[] = [];
		const trades: Trade[] = [];
		const walMatchRecords: WalMatchPayload[] = [];
		const traceRecorder = new ExecutionTraceRecorder();
		let remainingQty = order.quantity;
		let stpCancelledNewest = false;
		const matchStartNs = process.hrtime.bigint();

		while (remainingQty > 0) {
			const opposite =
				order.side === 'buy'
					? book.getBestAsk()
					: book.getBestBid();

			if (!opposite) break;

			const canMatch = isMarket
				? true
				: order.side === 'buy'
					? order.price >= opposite.price
					: order.price <= opposite.price;

			if (!canMatch) break;

			const stp = this.microstructurePolicy.evaluateSelfTrade(
				order,
				opposite,
				remainingQty,
			);
			if (stp.action === 'CANCEL_NEWEST') {
				remainingQty = 0;
				stpCancelledNewest = true;
				break;
			}
			if (stp.action === 'CANCEL_OLDEST') {
				rollbackStack.push({
					order: { ...opposite },
					hadRemaining: false,
					originalQty: opposite.quantity,
				});
				book.removeOrder(opposite.id);
				continue;
			}
			if (stp.action === 'DECREMENT_AND_CANCEL') {
				rollbackStack.push({
					order: { ...opposite },
					hadRemaining: opposite.quantity > stp.decrementedQty,
					originalQty: opposite.quantity,
				});
				remainingQty -= stp.decrementedQty;
				if (opposite.quantity <= stp.decrementedQty) {
					book.removeOrder(opposite.id);
				} else {
					opposite.quantity -= stp.decrementedQty;
				}
				if (remainingQty <= 0) {
					stpCancelledNewest = true;
					break;
				}
				continue;
			}

			const tradeQty = Math.min(remainingQty, opposite.quantity);
			const makerRemainingAfter = opposite.quantity - tradeQty;

			rollbackStack.push({
				order: { ...opposite },
				hadRemaining: opposite.quantity > tradeQty,
				originalQty: opposite.quantity,
			});

			const trade: Trade = {
				id: uuidv4(),
				symbol,
				buyOrderId: order.side === 'buy' ? order.id : opposite.id,
				sellOrderId: order.side === 'sell' ? order.id : opposite.id,
				buyerId: order.side === 'buy' ? order.userId : opposite.userId,
				sellerId: order.side === 'sell' ? order.userId : opposite.userId,
				price: opposite.price,
				quantity: tradeQty,
				timestamp: Date.now(),
			};

			traceRecorder.record(trade, opposite, makerRemainingAfter);
			trades.push(trade);
			remainingQty -= tradeQty;

			walMatchRecords.push({
				trade,
				makerOrderId: opposite.id,
				takerOrderId: order.id,
				makerRemainingAfter,
				takerRemainingAfter: remainingQty,
				takerSide: order.side,
			});

			if (opposite.quantity === tradeQty) {
				book.removeOrder(opposite.id);
				this.replenishIcebergIfNeeded(book, opposite);
			} else {
				opposite.quantity -= tradeQty;
			}
		}
		const matchEndNs = process.hrtime.bigint();
		const matchingLatencyNs = Number(matchEndNs - matchStartNs);
		const matchingLatencyUs = Number((matchingLatencyNs / 1000).toFixed(3));

		// ── Multi-Counterparty Atomic Settlement (S2-05) ────
		let settlement: SettlementResult | undefined;
		let dbSettlementLatencyMs = 0;

		if (trades.length > 0 && this.portfolioManager) {
			const dbStartNs = process.hrtime.bigint();
			try {
				settlement = await this.portfolioManager.settleTradesAtomic({
					trades,
					takerOrder: order,
					symbolId: symbol,
				});
			} catch (err: any) {
				// Cleanly rollback in-memory book modifications
				for (let i = rollbackStack.length - 1; i >= 0; i--) {
					const item = rollbackStack[i];
					if (!item.hadRemaining) {
						book.addOrder({ ...item.order, quantity: item.originalQty });
					} else {
						const existing = book.getOrderById(item.order.id);
						if (existing) {
							existing.quantity = item.originalQty;
						} else {
							book.addOrder({ ...item.order, quantity: item.originalQty });
						}
					}
				}
				return { error: err.message || 'Atomic settlement failed' };
			}
			const dbEndNs = process.hrtime.bigint();
			dbSettlementLatencyMs = Number(
				(Number(dbEndNs - dbStartNs) / 1_000_000).toFixed(3),
			);
		}

		for (const t of trades) {
			this.recordTradeExecution(symbol, t);
		}

		const executionTrace = traceRecorder.build(
			order,
			symbol,
			remainingQty,
			settlement?.transactionId,
		);

		// Remaining quantity rests on the book (limit orders only, unless IOC/FOK/STP/halted)
		let restingOrder: Order | null = null;
		const canRest =
			!isMarket &&
			!stpCancelledNewest &&
			!this.marketParams.get(symbol)?.isHalted &&
			order.execFlag !== 'IOC' &&
			order.execFlag !== 'FOK';
		if (remainingQty > 0 && canRest) {
			restingOrder = this.prepareRestingSlice({ ...order, symbol }, remainingQty);
			book.addOrder(restingOrder);

			if (this.portfolioManager) {
				try {
					await this.portfolioManager.lockFundsForOrder(restingOrder);
				} catch (err: any) {
					book.removeOrder(restingOrder.id);
					return { error: err.message || 'Failed to lock funds for resting order' };
				}
			}
		}

		// Simulated disk commit stall (NR-08 / S4-05)
		const diskStallMs =
			trades.length > 0 || restingOrder
				? await this.latencyMiddleware.applyDiskStall()
				: 0;

		// ── Persist Write-Ahead Log (WAL) Events (NR-06 / S4-01) ──
		let walPersistLatencyMs = 0;
		if (this.walService) {
			const walStartNs = process.hrtime.bigint();
			const walEvents: WalEventInput[] = [
				{
					symbolId: symbol,
					eventType: 'ORDER_PLACED',
					payload: {
						order: { ...order, symbol },
						resting: trades.length === 0 && restingOrder !== null,
					},
				},
			];

			for (let i = 0; i < walMatchRecords.length; i++) {
				const rec = walMatchRecords[i];
				const isLastMatch = i === walMatchRecords.length - 1;
				walEvents.push({
					symbolId: symbol,
					eventType: 'MATCH',
					payload: {
						...rec,
						...(isLastMatch && restingOrder ? { restRemainingTaker: restingOrder } : {}),
					},
				});
			}

			await this.walService.appendEvents(walEvents);
			const walEndNs = process.hrtime.bigint();
			walPersistLatencyMs = Number(
				(Number(walEndNs - walStartNs) / 1_000_000).toFixed(3),
			);
		}

		let telemetry: ExecutionTelemetry | undefined;
		if (trades.length > 0) {
			const nowTs = Date.now();
			const injectedDelayMs = Number(
				(delayBreakdown.totalDelayMs + diskStallMs).toFixed(2),
			);
			const totalEngineLatencyMs = Number(
				(
					matchingLatencyNs / 1_000_000 +
					dbSettlementLatencyMs +
					walPersistLatencyMs +
					injectedDelayMs
				).toFixed(3),
			);
			telemetry = {
				symbol,
				tradeId: trades[trades.length - 1].id,
				matchingLatencyNs,
				matchingLatencyUs,
				dbSettlementLatencyMs: Number((dbSettlementLatencyMs + diskStallMs).toFixed(3)),
				walPersistLatencyMs,
				injectedDelayMs,
				serverBroadcastTimestamp: nowTs,
				totalEngineLatencyMs,
				tradeCount: trades.length,
				timestamp: nowTs,
			};
			this.recordTelemetry(symbol, telemetry);
		}

		return {
			success: {
				trades,
				remainingOrder: restingOrder,
				settlement,
				...(executionTrace ? { executionTrace } : {}),
				...(telemetry ? { telemetry } : {}),
			},
		};
	}

	/** Cancel an existing order by ID and optional symbol. */
	cancelOrder(orderId: string, userId: string, symbol?: string): Result<Order> {
		if (symbol) {
			const book = this.orderBooks.get(symbol);
			if (!book) return { error: 'Order not found' };
			const order = book.getOrderById(orderId);
			if (!order) return { error: 'Order not found' };
			if (order.userId !== userId) return { error: 'Not your order' };

			book.removeOrder(orderId);
			return { success: order };
		}

		// If no symbol specified, search across all books
		for (const book of this.orderBooks.values()) {
			const order = book.getOrderById(orderId);
			if (order) {
				if (order.userId !== userId) return { error: 'Not your order' };
				book.removeOrder(orderId);
				return { success: order };
			}
		}

		return { error: 'Order not found' };
	}

	/** Asynchronously cancel order and release locked funds */
	async cancelOrderAsync(orderId: string, userId: string, symbol?: string): Promise<Result<Order>> {
		const throttle = this.microstructurePolicy.checkCancelThrottle(userId);
		if (!throttle.allowed) {
			return { error: throttle.reason || 'Cancel throttled by anti-spoofing policy' };
		}
		const result = this.cancelOrder(orderId, userId, symbol);
		if ('success' in result && result.success) {
			if (this.portfolioManager) {
				try {
					await this.portfolioManager.unlockFundsForOrder(result.success);
				} catch (err: any) {
					console.warn('Failed to unlock funds on order cancellation:', err);
				}
			}

			if (this.walService) {
				const resolvedSymbol = result.success.symbol || symbol || this.defaultSymbol;
				await this.walService.appendEvent({
					symbolId: resolvedSymbol,
					eventType: 'CANCEL',
					payload: {
						orderId: result.success.id,
						userId: result.success.userId,
						symbol: resolvedSymbol,
						price: result.success.price,
						side: result.success.side,
						cancelledQuantity: result.success.quantity,
					},
				});
			}
		}
		return result;
	}

	/** Clear all books and price histories (useful for testing). */
	clearAll(): void {
		for (const book of this.orderBooks.values()) {
			book.clear();
		}
		for (const timer of this.priceHistoryFlushTimers.values()) {
			clearTimeout(timer);
		}
		for (const timer of this.haltResumeTimers.values()) {
			clearTimeout(timer);
		}
		this.haltResumeTimers.clear();
		this.priceHistoryFlushTimers.clear();
		this.pendingPriceHistoryBatches.clear();
		this.priceHistorySeqs.clear();
		this.priceHistories.clear();
		this.recentTrades.clear();
		this.lastTradedPrices.clear();
		this.lastPushTimestamps.clear();
	}
}
