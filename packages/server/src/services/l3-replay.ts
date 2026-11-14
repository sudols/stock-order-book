import fs from 'node:fs';
import readline from 'node:readline';
import { v4 as uuidv4 } from 'uuid';
import type { Order } from '@orderbook/shared';
import type { MatchingEngine } from '../matching-engine.js';

export interface L3GroundTruth {
  askPrice1: number;
  bidPrice1: number;
  midPrice: number;
  spread: number;
  ovi: number;
  vwap: number;
}

export interface L3OrderEvent {
  rawTimestamp: string;
  orderId: string;
  price: number;
  quantity: number;
  side: 'buy' | 'sell';
  orderType: 'LIMIT' | 'MARKET';
  groundTruth: L3GroundTruth;
}

export interface ReplayProgress {
  rowNumber: number;
  event: L3OrderEvent;
  tradesCount: number;
  matchedQuantity: number;
  remainingQuantity: number;
}

export interface ReplayOptions {
  filePath: string;
  symbol?: string;
  delayMs?: number;
  limit?: number;
  loop?: boolean;
  apiUrl?: string;
  botSecret?: string;
  matchingEngine?: MatchingEngine;
  onProgress?: (progress: ReplayProgress) => void;
}

export interface ReplaySummary {
  totalProcessed: number;
  totalTrades: number;
  totalVolume: number;
  durationMs: number;
}

/**
 * Parses a single CSV line from TRADES-LOB dataset.
 * Returns null if the line is a header or malformed.
 */
export function parseTradesLobLine(line: string): L3OrderEvent | null {
  if (!line || line.trim().length === 0) return null;
  const parts = line.split(',');
  if (parts.length < 50) return null;
  if (parts[1] === 'ORDER_ID' || parts[2] === 'PRICE') return null; // header

  const rawTimestamp = parts[0]?.trim() || '';
  const orderId = parts[1]?.trim() || uuidv4();
  const price = parseFloat(parts[2]);
  const quantity = parseInt(parts[3], 10);
  const buySellFlag = parts[4]?.trim().toUpperCase();
  const side: 'buy' | 'sell' = buySellFlag === 'TRUE' || buySellFlag === 'BUY' ? 'buy' : 'sell';
  const typeStr = parts[5]?.trim().toUpperCase();
  const orderType: 'LIMIT' | 'MARKET' = typeStr?.includes('MARKET') ? 'MARKET' : 'LIMIT';

  // LOBSTER / TRADES-LOB raw price levels (normalized from 10,000 basis points)
  const askPrice1 = parseFloat(parts[6]) / 10000;
  const bidPrice1 = parseFloat(parts[8]) / 10000;
  const midPrice = parseFloat(parts[46]);
  const spread = parseFloat(parts[47]);
  const ovi = parseFloat(parts[48]);
  const vwap = parseFloat(parts[49]);

  if (isNaN(price) || isNaN(quantity) || quantity <= 0 || price <= 0) {
    return null;
  }

  return {
    rawTimestamp,
    orderId,
    price,
    quantity,
    side,
    orderType,
    groundTruth: {
      askPrice1: isNaN(askPrice1) ? 0 : askPrice1,
      bidPrice1: isNaN(bidPrice1) ? 0 : bidPrice1,
      midPrice: isNaN(midPrice) ? price : midPrice,
      spread: isNaN(spread) ? 0 : spread,
      ovi: isNaN(ovi) ? 0 : ovi,
      vwap: isNaN(vwap) ? price : vwap,
    },
  };
}

export class L3ReplayService {
  private isRunning = false;

  public stop(): void {
    this.isRunning = false;
  }

  public get active(): boolean {
    return this.isRunning;
  }

  public async replay(options: ReplayOptions): Promise<ReplaySummary> {
    const {
      filePath,
      symbol = 'TSLA',
      delayMs = 100,
      limit = 1000,
      loop = false,
      apiUrl,
      botSecret = process.env.BOT_SECRET_KEY || 'mock-market-maker-bot',
      matchingEngine,
      onProgress,
    } = options;

    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }

    this.isRunning = true;
    const startTime = Date.now();
    let totalProcessed = 0;
    let totalTrades = 0;
    let totalVolume = 0;

    do {
      const fileStream = fs.createReadStream(filePath);
      const rl = readline.createInterface({
        input: fileStream,
        crlfDelay: Infinity,
      });

      let lineIndex = 0;

      for await (const line of rl) {
        if (!this.isRunning) break;

        const event = parseTradesLobLine(line);
        if (!event) continue;

        lineIndex++;
        totalProcessed++;

        let tradesCount = 0;
        let matchedQty = 0;
        let remainingQty = event.quantity;

        // 1. Dispatch via MatchingEngine directly (in-process mode)
        if (matchingEngine) {
          const order: Order = {
            id: `l3-${event.orderId}-${uuidv4().slice(0, 8)}`,
            userId: 'sim-liquidity-provider',
            symbol,
            side: event.side,
            price: event.price,
            quantity: event.quantity,
            orderType: event.orderType,
            timestamp: Date.now(),
          };

          const result = await matchingEngine.placeOrderAsync(order);
          if (result.success) {
            tradesCount = result.success.trades.length;
            matchedQty = result.success.trades.reduce((sum, t) => sum + t.quantity, 0);
            remainingQty = result.success.remainingOrder?.quantity ?? 0;
            totalTrades += tradesCount;
            totalVolume += matchedQty;
          }
        }
        // 2. Dispatch via HTTP endpoint (external daemon/server mode)
        else if (apiUrl) {
          try {
            const res = await fetch(`${apiUrl}/placeOrder`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-bot-secret': botSecret,
              },
              body: JSON.stringify({
                token: botSecret,
                symbol,
                side: event.side,
                price: event.price,
                quantity: event.quantity,
                orderType: event.orderType,
              }),
            });

            if (res.ok) {
              const data: any = await res.json();
              const resultData = data?.result?.data;
              if (resultData?.error) {
                if (lineIndex <= 3) {
                  console.error(`[L3Replay] ⚠️ Server rejected order: ${resultData.error}`);
                }
              } else if (resultData?.trades) {
                tradesCount = resultData.trades.length;
                matchedQty = resultData.trades.reduce((acc: number, t: any) => acc + (t.quantity || 0), 0);
                remainingQty = resultData.remainingOrder?.quantity ?? 0;
                totalTrades += tradesCount;
                totalVolume += matchedQty;
              }
            }
          } catch (err: any) {
            if (lineIndex === 1) {
              console.warn(`[L3Replay] ⚠️ Server at ${apiUrl} is unreachable (${err?.cause?.code || err?.message}). Make sure 'pnpm dev' is running.`);
            }
          }
        }

        if (onProgress) {
          onProgress({
            rowNumber: lineIndex,
            event,
            tradesCount,
            matchedQuantity: matchedQty,
            remainingQuantity: remainingQty,
          });
        }

        if (limit > 0 && totalProcessed >= limit) {
          break;
        }

        if (delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }

      rl.close();
      fileStream.destroy();

      if (limit > 0 && totalProcessed >= limit) {
        break;
      }
    } while (loop && this.isRunning);

    this.isRunning = false;
    return {
      totalProcessed,
      totalTrades,
      totalVolume,
      durationMs: Date.now() - startTime,
    };
  }
}
