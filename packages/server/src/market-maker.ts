import 'dotenv/config';
import {
	DEFAULT_MARKET_PARAMS,
	SUPPORTED_SYMBOLS,
	type SupportedSymbol,
} from '@orderbook/shared';

// Config
const BOT_SECRET_KEY = process.env.BOT_SECRET_KEY || 'mock-market-maker-bot';
const DEFAULT_SYMBOL: SupportedSymbol = 'TCS';
const ORDER_SIZE_MIN = 1;
const ORDER_SIZE_MAX = 5;
const INTERVAL_MS = 500; // New orders every 500ms

// Utils
const randomInt = (min: number, max: number) =>
	Math.floor(Math.random() * (max - min + 1)) + min;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function snapToTick(price: number, tickSize: number): number {
	const ticks = Math.round(price / tickSize);
	return Number((ticks * tickSize).toFixed(2));
}

export class MarketMakerController {
	private activeUntil: number = 0;

	activate(durationMs: number) {
		this.activeUntil = Date.now() + durationMs;
	}

	extend(durationMs: number) {
		if (this.checkActive()) {
			this.activeUntil += durationMs;
		} else {
			this.activeUntil = Date.now() + durationMs;
		}
	}

	checkActive(): boolean {
		return Date.now() < this.activeUntil;
	}
}

export const marketMakerController = new MarketMakerController();

async function placeOrder(
	apiUrl: string,
	side: 'buy' | 'sell',
	price: number,
	quantity: number,
	symbol: string = DEFAULT_SYMBOL,
) {
	try {
		const response = await fetch(`${apiUrl}/placeOrder`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'x-bot-secret': BOT_SECRET_KEY,
			},
			body: JSON.stringify({
				token: BOT_SECRET_KEY,
				symbol,
				side,
				price,
				quantity,
			}),
		});

		if (!response.ok) {
			const txt = await response.text();
			console.error(`[Market Maker] Order failed: ${txt}`);
		} else {
			await response.json();
		}
	} catch (err) {
		console.error('[Market Maker] Network error placing order:', err);
	}
}

function quoteSymbol(
	apiUrl: string,
	symbol: SupportedSymbol,
	prices: Record<SupportedSymbol, number>,
) {
	const params = DEFAULT_MARKET_PARAMS[symbol];
	const tick = params.tickSize;
	const safeBandPct = Math.min(params.circuitLimitPct * 0.5, 5) / 100;
	const minSafe = params.basePrice * (1 - safeBandPct);
	const maxSafe = params.basePrice * (1 + safeBandPct);

	// Random walk step scaled to tickSize
	const stepTicks = randomInt(-4, 4);
	let nextPrice = snapToTick(prices[symbol] + stepTicks * tick, tick);
	if (nextPrice < minSafe) nextPrice = snapToTick(minSafe, tick);
	if (nextPrice > maxSafe) nextPrice = snapToTick(maxSafe, tick);
	prices[symbol] = nextPrice;

	const spreadHalfTicks = Math.max(1, Math.round(Math.max(tick * 2, params.basePrice * 0.0005) / tick / 2));
	const bidPrice = snapToTick(Math.max(minSafe, nextPrice - spreadHalfTicks * tick), tick);
	const askPrice = snapToTick(Math.min(maxSafe, nextPrice + spreadHalfTicks * tick), tick);
	const qty = randomInt(ORDER_SIZE_MIN, ORDER_SIZE_MAX) * params.lotSize;

	placeOrder(apiUrl, 'buy', bidPrice, qty, symbol);
	placeOrder(apiUrl, 'sell', askPrice, qty, symbol);
}

export async function startMarketMaker(apiUrl: string) {
	console.log(`   Market Maker Bot starting in on-demand multi-symbol mode...`);
	console.log(`   Target: ${apiUrl}`);
	console.log(`   Symbols: ${SUPPORTED_SYMBOLS.join(', ')}`);
	console.log(`   Interval: ${INTERVAL_MS}ms`);

	const prices: Record<SupportedSymbol, number> = {
		TSLA: DEFAULT_MARKET_PARAMS.TSLA.basePrice,
		TCS: DEFAULT_MARKET_PARAMS.TCS.basePrice,
		INFY: DEFAULT_MARKET_PARAMS.INFY.basePrice,
		RELIANCE: DEFAULT_MARKET_PARAMS.RELIANCE.basePrice,
		HDFCBANK: DEFAULT_MARKET_PARAMS.HDFCBANK.basePrice,
	};

	const secondarySymbols: SupportedSymbol[] = SUPPORTED_SYMBOLS.filter(
		(s) => s !== DEFAULT_SYMBOL,
	);
	let secondaryIdx = 0;

	while (true) {
		try {
			if (marketMakerController.checkActive()) {
				// Always quote primary symbol (TCS) and rotate through secondary symbols
				quoteSymbol(apiUrl, DEFAULT_SYMBOL, prices);
				const secSym = secondarySymbols[secondaryIdx % secondarySymbols.length];
				if (secSym) {
					quoteSymbol(apiUrl, secSym, prices);
				}
				secondaryIdx++;

				await sleep(INTERVAL_MS);
			} else {
				// When paused/idle, check status every 1.5 seconds to save CPU cycles
				await sleep(1500);
			}
		} catch (e) {
			console.error('[Market Maker] Loop error:', e);
			await sleep(1000);
		}
	}
}

// Check if run directly from CLI
const isDirectRun = process.argv[1]?.includes('market-maker') || false;
if (isDirectRun) {
	const defaultApiUrl = process.env.API_URL || 'http://localhost:3001/trpc';
	// If run directly, run permanently (unlimited lease)
	marketMakerController.activate(100 * 365 * 24 * 60 * 60 * 1000); // 100 years lease!
	startMarketMaker(defaultApiUrl);
}
