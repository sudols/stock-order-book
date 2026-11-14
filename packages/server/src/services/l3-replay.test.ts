import { describe, it, expect, beforeEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  parseTradesLobLine,
  L3ReplayService,
} from './l3-replay.js';
import { MatchingEngine } from '../matching-engine.js';
import { OrderBook } from '../orderbook.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sampleCsvPath = path.resolve(__dirname, '../../data/trades-lob/TSLA_sample.csv');

describe('L3 Market Data Replay & Parser (TRADES-LOB)', () => {
  it('correctly parses a 50-column TRADES-LOB CSV line', () => {
    const rawLine =
      '45:00.6,419,197.13,13,TRUE,LIMIT_ORDER,1974800,100,1971700,400,1975000,500,1971400,100,1975100,3,1971300,13,1975200,100,1970500,200,1975400,100,1970300,100,1975800,100,1970200,500,1976100,100,1969500,10,1976600,3,1969300,100,1977400,100,1968800,100,1977800,100,1968400,124,197.325,0.31,0.2,198.342';

    const event = parseTradesLobLine(rawLine);
    expect(event).not.toBeNull();
    expect(event?.orderId).toBe('419');
    expect(event?.price).toBe(197.13);
    expect(event?.quantity).toBe(13);
    expect(event?.side).toBe('buy');
    expect(event?.orderType).toBe('LIMIT');

    // Ground truth metrics
    expect(event?.groundTruth.midPrice).toBe(197.325);
    expect(event?.groundTruth.spread).toBe(0.31);
    expect(event?.groundTruth.ovi).toBe(0.2);
    expect(event?.groundTruth.vwap).toBe(198.342);
    expect(event?.groundTruth.askPrice1).toBe(197.48);
    expect(event?.groundTruth.bidPrice1).toBe(197.17);
  });

  it('correctly parses sell orders and skips header rows', () => {
    const headerLine =
      ',ORDER_ID,PRICE,SIZE,BUY_SELL_FLAG,TYPE,ask_price_1,ask_size_1,bid_price_1,bid_size_1,ask_price_2,ask_size_2,bid_price_2,bid_size_2,ask_price_3,ask_size_3,bid_price_3,bid_size_3,ask_price_4,ask_size_4,bid_price_4,bid_size_4,ask_price_5,ask_size_5,bid_price_5,bid_size_5,ask_price_6,ask_size_6,bid_price_6,bid_size_6,ask_price_7,ask_size_7,bid_price_7,bid_size_7,ask_price_8,ask_size_8,bid_price_8,bid_size_8,ask_price_9,ask_size_9,bid_price_9,bid_size_9,ask_price_10,ask_size_10,bid_price_10,bid_size_10,MID_PRICE,SPREAD,ORDER_VOLUME_IMBALANCE,VWAP';
    expect(parseTradesLobLine(headerLine)).toBeNull();

    const sellLine =
      '45:01.1,421,197.49,68,FALSE,LIMIT_ORDER,1974800,100,1971700,400,1974900,68,1971400,100,1975000,500,1971300,13,1975100,3,1970500,200,1975200,100,1970400,140,1975400,100,1970300,100,1975800,100,1970200,500,1976100,100,1969500,10,1976600,3,1969300,100,1977400,100,1968800,100,197.325,0.31,-0.15,197.20';
    const event = parseTradesLobLine(sellLine);
    expect(event).not.toBeNull();
    expect(event?.side).toBe('sell');
    expect(event?.price).toBe(197.49);
    expect(event?.quantity).toBe(68);
    expect(event?.groundTruth.ovi).toBe(-0.15);
  });

  it('rejects malformed lines', () => {
    expect(parseTradesLobLine('')).toBeNull();
    expect(parseTradesLobLine('45:00.6,419,bad_price,13,TRUE')).toBeNull();
  });

  describe('In-Memory Replay Execution', () => {
    let matchingEngine: MatchingEngine;
    let tslaBook: OrderBook;

    beforeEach(() => {
      tslaBook = new OrderBook('TSLA');
      matchingEngine = new MatchingEngine(new Map([['TSLA', tslaBook]]));
    });

    it('replays a batch of L3 orders from sample CSV into matching engine', async () => {
      if (!fs.existsSync(sampleCsvPath)) {
        console.warn('Sample CSV not found; skipping live file replay test.');
        return;
      }

      const replayer = new L3ReplayService();
      let progressCount = 0;

      const summary = await replayer.replay({
        filePath: sampleCsvPath,
        symbol: 'TSLA',
        limit: 50,
        delayMs: 0, // unthrottled for unit test speed
        matchingEngine,
        onProgress: (p) => {
          progressCount++;
          expect(p.event.price).toBeGreaterThan(0);
          expect(p.event.quantity).toBeGreaterThan(0);
        },
      });

      expect(summary.totalProcessed).toBe(50);
      expect(progressCount).toBe(50);
      expect(tslaBook.size).toBeGreaterThan(0);
    });

    it('can cleanly stop mid-replay', async () => {
      if (!fs.existsSync(sampleCsvPath)) return;

      const replayer = new L3ReplayService();
      let count = 0;

      const summaryPromise = replayer.replay({
        filePath: sampleCsvPath,
        symbol: 'TSLA',
        limit: 500,
        delayMs: 5,
        matchingEngine,
        onProgress: () => {
          count++;
          if (count >= 10) {
            replayer.stop();
          }
        },
      });

      const summary = await summaryPromise;
      expect(summary.totalProcessed).toBeLessThan(500);
      expect(replayer.active).toBe(false);
    });
  });
});
