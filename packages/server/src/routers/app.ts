import { initTRPC } from '@trpc/server';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import type { MarketFeedConfig, Order } from '@orderbook/shared';
import { verifyFirebaseToken } from '../middleware/auth.js';
import type { MatchingEngine } from '../matching-engine.js';
import type { PortfolioManager } from '../portfolio-manager.js';
import type { OrderBook } from '../orderbook.js';
import type { Server as SocketServer } from 'socket.io';
import { marketMakerController } from '../market-maker.js';
import { ledgerService as defaultLedgerService, type LedgerService } from '../services/ledger.js';
import { AITutorService, initializeAITutorService } from '../services/ai-tutor.js';
import { createEngineLabRouter } from './engine-lab.js';

const t = initTRPC.create();

/**
 * Factory — creates the tRPC router with access to the engine,
 * portfolio manager, order book, and Socket.io server.
 */
const ORDERBOOK_EMIT_INTERVAL_MS = 500;

export function createAppRouter(deps: {
	matchingEngine: MatchingEngine;
	portfolioManager: PortfolioManager;
	orderBook?: OrderBook;
	io: SocketServer;
	ledgerService?: LedgerService;
	aiTutorService?: AITutorService;
	markOrderbookDirty?: (symbol: string) => void;
	onFeedConfigChanged?: (feed: MarketFeedConfig) => void;
	requireAuthForAiTutor?: boolean;
}) {
	const {
		matchingEngine,
		portfolioManager,
		io,
		ledgerService = defaultLedgerService,
		aiTutorService = initializeAITutorService(matchingEngine),
		markOrderbookDirty: externalMarkDirty,
		onFeedConfigChanged,
		requireAuthForAiTutor = false,
	} = deps;

	const dirtySymbols = new Set<string>();

	if (!externalMarkDirty) {
		const fallbackTimer = setInterval(() => {
			if (dirtySymbols.size === 0) return;
			for (const symbol of dirtySymbols) {
				const book = matchingEngine.getOrderBook(symbol);
				if (!book) continue;
				const update = {
					symbol,
					bids: book.getTop10Bids(),
					asks: book.getTop10Asks(),
					obi: book.getOrderBookImbalance(5),
					timestamp: Date.now(),
				};
				// Symbol-specific room broadcast only (FR-04 / S3-04 — zero cross-symbol bleed)
				io.to(`orderbook:${symbol}`).emit('orderbookUpdate', update);
			}
			dirtySymbols.clear();
		}, ORDERBOOK_EMIT_INTERVAL_MS);
		fallbackTimer.unref?.();
	}

	function markOrderbookDirty(symbol: string = 'TCS') {
		if (externalMarkDirty) {
			externalMarkDirty(symbol);
			return;
		}
		dirtySymbols.add(symbol);
	}

	return t.router({
		// ── Place Order ──────────────────────────────────────
		placeOrder: t.procedure
			.input(
				z.object({
					token: z.string(),
					symbol: z.string().optional().default('TCS'),
					side: z.enum(['buy', 'sell']),
					price: z.number(),
					quantity: z.number(),
					orderType: z.enum(['LIMIT', 'MARKET']).optional().default('LIMIT'),
					execFlag: z.enum(['GTC', 'IOC', 'FOK', 'POST_ONLY', 'ICEBERG']).optional().default('GTC'),
					displayQuantity: z.number().int().positive().optional(),
				}),
			)
			.mutation(async ({ input }) => {
				const userId = await verifyFirebaseToken(input.token);
				const symbol = input.symbol || 'TCS';
				portfolioManager.initializeUser(userId);
				await portfolioManager.getPortfolioFromDb(userId, symbol);
				const order: Order = {
					id: uuidv4(),
					userId,
					symbol,
					side: input.side,
					price: input.price,
					quantity: input.quantity,
					orderType: input.orderType || 'LIMIT',
					execFlag: input.execFlag || 'GTC',
					...(input.displayQuantity ? { displayQuantity: input.displayQuantity } : {}),
					timestamp: Date.now(),
				};

				const result = await matchingEngine.placeOrderAsync(order);

				markOrderbookDirty(symbol);

				return result;
			}),

		// ── Cancel Order ─────────────────────────────────────
		cancelOrder: t.procedure
			.input(
				z.object({
					token: z.string(),
					orderId: z.string(),
					symbol: z.string().optional(),
				}),
			)
			.mutation(async ({ input }) => {
				const userId = await verifyFirebaseToken(input.token);
				const result = await matchingEngine.cancelOrderAsync(input.orderId, userId, input.symbol);

				if ('success' in result && result.success) {
					markOrderbookDirty(result.success.symbol || input.symbol || 'TCS');
				} else if (input.symbol) {
					markOrderbookDirty(input.symbol);
				}

				return result;
			}),

		// ── Get Portfolio ────────────────────────────────────
		getPortfolio: t.procedure
			.input(z.object({ token: z.string(), symbol: z.string().optional() }))
			.query(async ({ input }) => {
				const userId = await verifyFirebaseToken(input.token);
				try {
					return await portfolioManager.getPortfolioFromDb(userId, input.symbol);
				} catch {
					return portfolioManager.initializeUser(userId);
				}
			}),

		// ── Get OrderBook Snapshot ────────────────────────────
		getOrderBook: t.procedure
			.input(
				z.object({
					symbol: z.string().optional(),
				}).optional(),
			)
			.query(({ input }) => {
				const symbol = input?.symbol || 'TCS';
				const book = matchingEngine.getOrderBook(symbol) || matchingEngine.getOrderBook();
				return {
					symbol,
					bids: book ? book.getTop10Bids() : [],
					asks: book ? book.getTop10Asks() : [],
					obi: book ? book.getOrderBookImbalance(5) : undefined,
					recentTrades: matchingEngine.getRecentTrades(symbol, 25),
					ltp: matchingEngine.getLastTradedPrice(symbol),
					timestamp: Date.now(),
				};
			}),

		// ── Get Supported Symbols & Market Parameters (FR-04) ─
		getSymbols: t.procedure.query(() => {
			return matchingEngine.getAllMarketParams();
		}),

		// ── Get Real-Time Symbol Tickers (FR-04 / S3-04) ─────
		getSymbolTickers: t.procedure.query(() => {
			return matchingEngine.getAllSymbolTickers();
		}),

		// ── Extend Market Maker ──────────────────────────────
		extendMarketMaker: t.procedure
			.input(
				z.object({
					token: z.string(),
					durationMs: z.number(),
				}),
			)
			.mutation(async ({ input }) => {
				await verifyFirebaseToken(input.token);
				marketMakerController.extend(input.durationMs);
				return { success: true };
			}),

		// ── Multi-Agent Bot Simulator Controls ───────────────
		bots: t.router({
			getState: t.procedure.query(() => {
				return marketMakerController.getState();
			}),

			updateConfig: t.procedure
				.input(
					z.object({
						token: z.string(),
						regime: z
							.enum([
								'NORMAL',
								'BULL_RALLY',
								'BEAR_CRASH',
								'HIGH_VOLATILITY',
								'WHALE_ACCUMULATION',
								'SIDEWAYS_CHOP',
							])
							.optional(),
						intervalMs: z.number().min(150).max(2500).optional(),
						driftBpsPerTick: z.number().min(-50).max(50).optional(),
						volatilityMultiplier: z.number().min(0.2).max(5.0).optional(),
						spreadTicks: z.number().int().min(1).max(30).optional(),
						inventorySkewFactor: z.number().min(0).max(2.0).optional(),
						fairValueOverrides: z.record(z.string(), z.number()).optional(),
						personas: z
							.record(
								z.enum([
									'MARKET_MAKER',
									'WHALE',
									'RETAIL',
									'MEDIUM',
									'MOMENTUM',
									'MEAN_REVERSION',
									'NOISE',
								]),
								z.object({
									enabled: z.boolean().optional(),
									weight: z.number().min(0).max(100).optional(),
									minQty: z.number().int().min(1).optional(),
									maxQty: z.number().int().min(1).optional(),
									aggressionPct: z.number().min(0).max(100).optional(),
									priceOffsetTicks: z.number().int().min(-20).max(20).optional(),
									buyBiasPct: z.number().min(0).max(100).optional(),
								}),
							)
							.optional(),
					}),
				)
				.mutation(async ({ input }) => {
					await verifyFirebaseToken(input.token);
					const { token: _token, ...patch } = input;
					marketMakerController.updateConfig(patch);
					return marketMakerController.getState();
				}),

			applyRegime: t.procedure
				.input(
					z.object({
						token: z.string(),
						regime: z.enum([
							'NORMAL',
							'BULL_RALLY',
							'BEAR_CRASH',
							'HIGH_VOLATILITY',
							'WHALE_ACCUMULATION',
							'SIDEWAYS_CHOP',
						]),
					}),
				)
				.mutation(async ({ input }) => {
					await verifyFirebaseToken(input.token);
					marketMakerController.applyRegime(input.regime);
					return marketMakerController.getState();
				}),

			pause: t.procedure
				.input(z.object({ token: z.string() }))
				.mutation(async ({ input }) => {
					await verifyFirebaseToken(input.token);
					marketMakerController.pause();
					return marketMakerController.getState();
				}),

			resetInventory: t.procedure
				.input(z.object({ token: z.string() }))
				.mutation(async ({ input }) => {
					await verifyFirebaseToken(input.token);
					marketMakerController.resetInventory();
					return marketMakerController.getState();
				}),
		}),

		// ── Audit Ledger Integrity (NR-05) ───────────────────
		verifyLedger: t.procedure.query(async () => {
			return await ledgerService.verifyLedgerIntegrity();
		}),

		// ── Agentic AI Market Microstructure Tutor (NR-02) ───
		aiTutor: t.router({
			askQuestion: t.procedure
				.input(
					z.object({
						message: z.string().min(1),
						symbol: z.string().optional().default('TCS'),
						token: z.string().optional(),
					}),
				)
				.mutation(async ({ input }) => {
					if (requireAuthForAiTutor) {
						if (!input.token) {
							throw new Error('Unauthorized: Sign in required to use AI Tutor');
						}
						await verifyFirebaseToken(input.token);
					}
					return await aiTutorService.askQuestion({
						message: input.message,
						symbol: input.symbol,
					});
				}),

			queryQuestion: t.procedure
				.input(
					z.object({
						message: z.string().min(1),
						symbol: z.string().optional().default('TCS'),
						token: z.string().optional(),
					}),
				)
				.query(async ({ input }) => {
					if (requireAuthForAiTutor) {
						if (!input.token) {
							throw new Error('Unauthorized: Sign in required to use AI Tutor');
						}
						await verifyFirebaseToken(input.token);
					}
					return await aiTutorService.askQuestion({
						message: input.message,
						symbol: input.symbol,
					});
				}),
		}),

		// ── Engine Modifiability & Microstructure Lab (NR-08 / S4-05) ──
		engineLab: createEngineLabRouter({ matchingEngine, io, onFeedConfigChanged }),
	});
}

export type AppRouter = ReturnType<typeof createAppRouter>;
