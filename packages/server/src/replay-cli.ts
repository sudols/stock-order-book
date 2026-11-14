import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { L3ReplayService, type ReplayProgress } from './services/l3-replay.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// CLI Arguments Parser
function parseArgs() {
  const args = process.argv.slice(2);
  const params: Record<string, string> = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith('--')) {
        params[key] = next;
        i++;
      } else {
        params[key] = 'true';
      }
    }
  }

  return params;
}

async function main() {
  const args = parseArgs();

  const dataDir = path.resolve(__dirname, '../data/trades-lob');
  const fullPath = path.join(dataDir, 'TSLA_2015-01-29.csv');
  const samplePath = path.join(dataDir, 'TSLA_sample.csv');

  // Default to full CSV if available, otherwise sample
  const defaultFile = fs.existsSync(fullPath) ? fullPath : samplePath;
  const filePath = args.file ? path.resolve(process.cwd(), args.file) : defaultFile;
  const symbol = args.symbol || 'TSLA';
  const delayMs = args.delay ? parseInt(args.delay, 10) : 100;
  const limit = args.limit ? parseInt(args.limit, 10) : 500;
  const loop = args.loop === 'true';
  const apiUrl = args.api || process.env.API_URL || 'http://localhost:3001/trpc';
  const botSecret = process.env.BOT_SECRET_KEY || 'mock-market-maker-bot';

  console.log(`\n======================================================`);
  console.log(`🚀 Glass-Box Level 3 Market Data Replay (TRADES-LOB)`);
  console.log(`======================================================`);
  console.log(`📂 Dataset: ${filePath}`);
  console.log(`📈 Symbol:  ${symbol}`);
  console.log(`⏱️ Delay:   ${delayMs}ms per tick`);
  console.log(`🔢 Limit:   ${limit > 0 ? limit + ' events' : 'unlimited'}`);
  console.log(`🔄 Loop:    ${loop ? 'enabled' : 'disabled'}`);
  console.log(`🌐 Target:  ${apiUrl}`);
  console.log(`======================================================\n`);

  if (!fs.existsSync(filePath)) {
    console.error(`❌ Error: Dataset file not found at ${filePath}`);
    console.error(`Run 'pnpm --filter @orderbook/server run data:download' first.`);
    process.exit(1);
  }

  const replayer = new L3ReplayService();

  process.on('SIGINT', () => {
    console.log('\n🛑 Interrupted by user. Stopping replay...');
    replayer.stop();
  });

  const onProgress = (p: ReplayProgress) => {
    const { event, rowNumber, tradesCount, matchedQuantity, remainingQuantity } = p;
    const sideColor = event.side === 'buy' ? '\x1b[32mBUY \x1b[0m' : '\x1b[31mSELL\x1b[0m';
    const priceStr = `$${event.price.toFixed(2)}`.padStart(7);
    const qtyStr = `${event.quantity}`.padStart(4);
    const tradesStr = tradesCount > 0 ? `\x1b[33m⚡ ${tradesCount} trades (${matchedQuantity} shares)\x1b[0m` : '0 trades';
    const oviStr = event.groundTruth.ovi >= 0 ? `+${event.groundTruth.ovi.toFixed(2)}` : event.groundTruth.ovi.toFixed(2);

    console.log(
      `[#${String(rowNumber).padStart(4)}] ${sideColor} ${qtyStr} @ ${priceStr} | ${tradesStr.padEnd(28)} | Rem: ${String(remainingQuantity).padStart(3)} | OVI: ${oviStr.padStart(5)} | VWAP: $${event.groundTruth.vwap.toFixed(2)}`
    );
  };

  try {
    const summary = await replayer.replay({
      filePath,
      symbol,
      delayMs,
      limit,
      loop,
      apiUrl,
      botSecret,
      onProgress,
    });

    console.log(`\n======================================================`);
    console.log(`✅ Replay Finished Successfully`);
    console.log(`======================================================`);
    console.log(`📊 Total Events Processed: ${summary.totalProcessed}`);
    console.log(`⚡ Total Trades Matched:    ${summary.totalTrades}`);
    console.log(`📦 Total Volume Executed:   ${summary.totalVolume} shares`);
    console.log(`⏱️ Total Time Elapsed:      ${(summary.durationMs / 1000).toFixed(2)}s`);
    console.log(`======================================================\n`);
  } catch (err) {
    console.error('❌ Replay error:', err);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal CLI Error:', err);
  process.exit(1);
});
