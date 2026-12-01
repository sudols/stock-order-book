import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import http from 'node:http';
import { Server as SocketServer } from 'socket.io';
import * as trpcExpress from '@trpc/server/adapters/express';
import { SUPPORTED_SYMBOLS } from '@orderbook/shared';
import { OrderBook } from './orderbook.js';
import { PortfolioManager } from './portfolio-manager.js';
import { MatchingEngine } from './matching-engine.js';
import { createAppRouter } from './routers/app.js';
import { startMarketMaker } from './market-maker.js';
import { ledgerService } from './services/ledger.js';
import { initializeAITutorService } from './services/ai-tutor.js';
import { walRecoveryService } from './services/wal-recovery.js';
import { MarketFeedBroadcaster } from './services/market-feed-broadcaster.js';
import {
  AuthError,
  extractBearerToken,
  verifyFirebaseAdminToken,
  verifyFirebaseSession,
  verifyFirebaseToken,
} from './middleware/auth.js';
import { growthAnalyticsService } from './services/growth-analytics.js';
import {
  generateRobotsTxt,
  generateSitemapXml,
  injectSeoIntoHtml,
  resolveRouteSeo,
} from './services/seo.js';
import rateLimit from 'express-rate-limit';

const PORT = Number(process.env.PORT) || 3001;

// ── Instantiate multi-symbol core objects (FR-04) ────────
const books = new Map<string, OrderBook>();
for (const sym of SUPPORTED_SYMBOLS) {
  books.set(sym, new OrderBook(sym));
}

const portfolioManager = new PortfolioManager();
const matchingEngine = new MatchingEngine(books, portfolioManager, undefined, walRecoveryService);
const aiTutorService = initializeAITutorService(matchingEngine);

// ── Express + HTTP server ────────────────────────────────
const app = express();
app.set('trust proxy', 1);
app.use(cors({ origin: '*' }));
app.use(express.json());

// ── Rate Limiting ────────────────────────────────────────
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests, please try again later.' },
  skip: (req) => {
    // /trpc has its own interactive trpcLimiter; internal bot traffic skips via secret header
    if (req.path.startsWith('/trpc')) return true;
    return !!process.env.BOT_SECRET_KEY && req.headers['x-bot-secret'] === process.env.BOT_SECRET_KEY;
  },
});

const trpcLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: 'Too many tRPC requests, please slow down.' } },
  skip: (req) => {
    return !!process.env.BOT_SECRET_KEY && req.headers['x-bot-secret'] === process.env.BOT_SECRET_KEY;
  },
});

app.use(generalLimiter);

const server = http.createServer(app);

// ── Socket.io with Symbol Rooms (FR-04) ───────────────────
const io = new SocketServer(server, {
  cors: { origin: '*' },
});

const DEFAULT_SYMBOL = 'TCS';

function buildOrderBookSnapshot(symbol: string) {
  const book = matchingEngine.getOrderBook(symbol);
  return {
    symbol,
    bids: book ? book.getTop10Bids() : [],
    asks: book ? book.getTop10Asks() : [],
    priceHistory: matchingEngine.getPriceHistory(symbol),
    obi: book ? book.getOrderBookImbalance(5) : undefined,
    recentTrades: matchingEngine.getRecentTrades(symbol, 25),
    ltp: matchingEngine.getLastTradedPrice(symbol),
    timestamp: Date.now(),
  };
}

// Fixed-interval conflation broadcaster: prevents socket storms when thousands of orders execute
const marketFeedBroadcaster = new MarketFeedBroadcaster({
  matchingEngine,
  io,
  intervalMs: matchingEngine.getEngineLabConfig().feed.broadcastIntervalMs,
});
matchingEngine.setPriceHistoryCoalesceMs(0);
marketFeedBroadcaster.start();

// Route all matching engine streams through the fixed-interval broadcaster
matchingEngine.onPriceHistoryPush = (item, symbol) => {
  marketFeedBroadcaster.enqueuePriceItems([item], symbol);
};

matchingEngine.onPriceHistoryBatch = (items, symbol) => {
  marketFeedBroadcaster.enqueuePriceItems(items, symbol);
};

matchingEngine.onPriceHistorySnapshot = (compressedHistory, symbol) => {
  io.to(`priceHistory:${symbol}`).emit('priceHistorySnapshotSync', {
    symbol,
    history: compressedHistory,
  });
};

matchingEngine.onTradeExecuted = (trade, symbol) => {
  marketFeedBroadcaster.enqueueTrade(trade, symbol);
};

matchingEngine.onExecutionTelemetry = (telemetry, symbol) => {
  marketFeedBroadcaster.enqueueTelemetry(telemetry, symbol);
};

matchingEngine.onMarketParamsChanged = (allParams, symbol) => {
  io.emit('marketParamsUpdate', allParams);
  io.to('tickers').emit('symbolTickerUpdate', matchingEngine.getSymbolTicker(symbol));
};

io.on('connection', (socket) => {
  console.log(`[ws] client connected: ${socket.id}`);

  // Join ONLY the initial default symbol rooms + global tickers room
  socket.join(`orderbook:${DEFAULT_SYMBOL}`);
  socket.join(`priceHistory:${DEFAULT_SYMBOL}`);
  socket.join(`trades:${DEFAULT_SYMBOL}`);
  socket.join('tickers');

  // Allow explicit room subscription when switching symbols
  socket.on('subscribe', (symbol: string) => {
    if (typeof symbol !== 'string' || !symbol.trim()) return;
    socket.join(`orderbook:${symbol}`);
    socket.join(`priceHistory:${symbol}`);
    socket.join(`trades:${symbol}`);
    socket.emit('orderbookSnapshot', buildOrderBookSnapshot(symbol));
  });

  socket.on('unsubscribe', (symbol: string) => {
    if (typeof symbol !== 'string' || !symbol.trim()) return;
    socket.leave(`orderbook:${symbol}`);
    socket.leave(`priceHistory:${symbol}`);
    socket.leave(`trades:${symbol}`);
  });

  // Send default symbol snapshot, all symbol tickers, and current feed/lab/market params on initial connection
  socket.emit('orderbookSnapshot', buildOrderBookSnapshot(DEFAULT_SYMBOL));
  socket.emit('symbolTickers', matchingEngine.getAllSymbolTickers());
  socket.emit('engineLabConfigUpdate', matchingEngine.getEngineLabConfig());
  socket.emit('marketParamsUpdate', matchingEngine.getAllMarketParams());

  // Lightweight WebSocket RTT probe for accurate Network Transport Latency telemetry (NR-04)
  socket.on('telemetry:ping', (clientTs: number, ack?: (serverTs: number) => void) => {
    if (typeof ack === 'function') {
      ack(Date.now());
    }
    socket.emit('telemetry:pong', { clientTs, serverTs: Date.now() });
  });

  // Agentic AI Tutor conversation handler (NR-02) — gated behind Firebase auth to prevent API abuse
  socket.on('aiTutor:ask', async (data: { message: string; symbol?: string; token?: string }, callback) => {
    try {
      if (!data?.token) {
        throw new Error('Authentication required to use AI Tutor');
      }
      await verifyFirebaseToken(data.token);
      const response = await aiTutorService.askQuestion({
        message: data.message,
        symbol: data.symbol,
      });
      if (typeof callback === 'function') {
        callback({ success: true, ...response });
      }
      socket.emit('aiTutor:response', response);
    } catch (err: any) {
      if (typeof callback === 'function') {
        callback({ success: false, error: err?.message || String(err) });
      }
    }
  });

  socket.on('disconnect', () => {
    console.log(`[ws] client disconnected: ${socket.id}`);
  });
});

// ── Turnstile Verification ─────────────────────────────────
app.post('/api/verify-turnstile', async (req, res) => {
  const { token } = req.body;
  if (!token) return res.status(400).json({ success: false, error: 'No token provided' });

  try {
    const formData = new URLSearchParams();
    formData.append('secret', process.env.TURNSTILE_SECRET_KEY || '');
    formData.append('response', token);
    formData.append('remoteip', req.ip || '');

    const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: formData,
    });
    const outcome = await result.json();
    if (outcome.success) {
      res.json({ success: true });
    } else {
      res.status(400).json({ success: false, error: 'Turnstile verification failed' });
    }
  } catch (err) {
    res.status(500).json({ success: false, error: 'Server error during verification' });
  }
});

// ── tRPC ─────────────────────────────────────────────────
const appRouter = createAppRouter({
  matchingEngine,
  portfolioManager,
  orderBook: matchingEngine.getOrderBook('TCS'),
  io,
  aiTutorService,
  markOrderbookDirty: (symbol) => marketFeedBroadcaster.markBookDirty(symbol),
  onFeedConfigChanged: (feed) => marketFeedBroadcaster.setIntervalMs(feed.broadcastIntervalMs),
  requireAuthForAiTutor: true,
});

app.use(
  '/trpc',
  trpcLimiter,
  trpcExpress.createExpressMiddleware({ router: appRouter }),
);

// ── Health check (Multi-Symbol) ───────────────────────────
app.get('/health', (_req, res) => {
  const allBooks = matchingEngine.getAllOrderBooks();
  let totalOrders = 0;
  const bookSizes: Record<string, number> = {};
  for (const [sym, b] of allBooks.entries()) {
    bookSizes[sym] = b.size;
    totalOrders += b.size;
  }
  res.json({ status: 'ok', orders: totalOrders, bookSizes });
});

// ── Double-Entry Ledger Audit Endpoint (NR-05) ─────────────
app.get('/api/audit/verify-ledger', async (_req, res) => {
  try {
    const report = await ledgerService.verifyLedgerIntegrity();
    res.status(200).json(report);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to verify ledger integrity', details: err?.message || String(err) });
  }
});

// ── WAL Status & Crash Simulation Lab Endpoints (NR-06 / S4-01) ─
app.get('/api/wal/status', async (_req, res) => {
  try {
    const latestDbSequenceNo = await walRecoveryService.getLatestSequenceNo();
    const bookSizes: Record<string, number> = {};
    for (const [sym, book] of matchingEngine.getAllOrderBooks().entries()) {
      bookSizes[sym] = book.size;
    }
    res.status(200).json({
      lastAppliedSequenceNo: walRecoveryService.getLastAppliedSequenceNo(),
      latestDbSequenceNo,
      inSync: walRecoveryService.getLastAppliedSequenceNo() >= latestDbSequenceNo,
      bookSizes,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to query WAL status', details: err?.message || String(err) });
  }
});

// ── Event Sourcing Time-Travel Replay API (NR-03 / S4-02) ──
app.get('/api/replay/events', async (req, res) => {
  try {
    const symbol =
      typeof req.query.symbol === 'string' && req.query.symbol.trim()
        ? req.query.symbol.trim().toUpperCase()
        : undefined;
    const fromSeqRaw = req.query.fromSeq !== undefined ? Number(req.query.fromSeq) : undefined;
    const toSeqRaw = req.query.toSeq !== undefined ? Number(req.query.toSeq) : undefined;
    const limitRaw = req.query.limit !== undefined ? Number(req.query.limit) : 500;

    const fromSeq = Number.isFinite(fromSeqRaw) ? fromSeqRaw : undefined;
    const toSeq = Number.isFinite(toSeqRaw) ? toSeqRaw : undefined;
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(1, limitRaw), 2000) : 500;

    const events = await walRecoveryService.fetchEvents({
      symbol,
      fromSeq,
      toSeq,
      limit,
    });

    // If querying a sub-window starting after sequence 1, reconstruct the exact book snapshot
    // right before `fromSeq` so client scrubbing remains 100% deterministic.
    let initialOrders: any[] = [];
    if (symbol && fromSeq !== undefined && fromSeq > 1) {
      const priorEvents = await walRecoveryService.fetchEvents({
        symbol,
        toSeq: fromSeq - 1,
      });
      if (priorEvents.length > 0) {
        const tempBook = new OrderBook(symbol);
        const tempEngine = new MatchingEngine(new Map([[symbol, tempBook]]));
        walRecoveryService.replayEventsToEngine(tempEngine, priorEvents);
        initialOrders = [
          ...tempBook.getTop10Bids(),
          ...tempBook.getTop10Asks(),
        ];
      }
    }

    const minSequenceNo = events.length > 0 ? events[0].sequenceNo : null;
    const maxSequenceNo = events.length > 0 ? events[events.length - 1].sequenceNo : null;

    res.status(200).json({
      symbol: symbol ?? 'ALL',
      fromSeq: fromSeq ?? null,
      toSeq: toSeq ?? null,
      count: events.length,
      minSequenceNo,
      maxSequenceNo,
      initialOrders,
      events,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch replay events', details: err?.message || String(err) });
  }
});

app.post('/api/test/simulate-crash', async (req, res) => {
  const mode = req.body?.mode === 'soft_crash' ? 'soft_crash' : 'sigkill';
  console.warn(`[WAL-LAB] 💥 Simulated crash triggered (mode=${mode}, pid=${process.pid})`);

  if (mode === 'soft_crash') {
    try {
      matchingEngine.clearAll();
      walRecoveryService.setLastAppliedSequenceNo(0);
      const recovery = await walRecoveryService.recoverFromWal(matchingEngine);
      return res.status(200).json({ status: 'recovered', mode, recovery });
    } catch (err: any) {
      return res.status(500).json({ error: 'Soft crash recovery failed', details: err?.message || String(err) });
    }
  }

  res.status(202).json({
    status: 'terminating',
    signal: 'SIGKILL',
    pid: process.pid,
    lastSequenceNo: walRecoveryService.getLastAppliedSequenceNo(),
  });

  setTimeout(() => {
    process.kill(process.pid, 'SIGKILL');
  }, 25);
});

// ── Technical SEO & Growth Hacking Endpoints ──────────────
app.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send(generateRobotsTxt());
});

app.get('/sitemap.xml', (_req, res) => {
  const xml = generateSitemapXml(matchingEngine.getAllMarketParams());
  res.type('application/xml').send(xml);
});

app.get('/api/seo/meta', (req, res) => {
  const rawPath = typeof req.query.path === 'string' && req.query.path.trim() ? req.query.path : '/';
  const seo = resolveRouteSeo(rawPath, matchingEngine.getAllMarketParams());
  res.status(200).json(seo);
});

app.post('/api/growth/event', (req, res) => {
  try {
    const recorded = growthAnalyticsService.recordEvent(req.body);
    res.status(201).json({ success: true, event: recorded });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message || 'Invalid growth event payload' });
  }
});

app.get('/api/auth/session', async (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    return res.status(401).json({ authenticated: false, isAdmin: false });
  }

  try {
    const session = await verifyFirebaseSession(token);
    return res.status(200).json({
      authenticated: true,
      uid: session.uid,
      email: session.email ?? null,
      isAdmin: session.isAdmin,
    });
  } catch {
    return res.status(401).json({ authenticated: false, isAdmin: false });
  }
});

app.get('/api/growth/summary', async (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    return res.status(401).json({ success: false, error: 'Unauthorized: Bearer token required' });
  }

  try {
    await verifyFirebaseAdminToken(token);
    return res.status(200).json(growthAnalyticsService.getSummary());
  } catch (err: any) {
    if (err instanceof AuthError) {
      return res.status(err.statusCode).json({ success: false, error: err.message });
    }
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }
});

// ── Optional Built Client SPA Serving with Crawler Meta Injection ──
const __serverDir = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(__serverDir, '../../client/dist');
const clientIndexPath = path.join(clientDistDir, 'index.html');

if (fs.existsSync(clientIndexPath)) {
  const templateHtml = fs.readFileSync(clientIndexPath, 'utf-8');
  app.use('/assets', express.static(path.join(clientDistDir, 'assets'), { maxAge: '30d', immutable: true }));
  app.use(express.static(clientDistDir, { index: false }));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/trpc') || req.path.startsWith('/socket.io')) {
      return next();
    }
    const seo = resolveRouteSeo(req.path, matchingEngine.getAllMarketParams());
    const html = injectSeoIntoHtml(templateHtml, seo);
    res.status(200).type('html').send(html);
  });
}

// ── Start & Automated WAL Boot Recovery ──────────────────
async function bootstrap() {
  try {
    const report = await walRecoveryService.recoverFromWal(matchingEngine);
    console.log(
      `[WAL] Boot recovery complete: replayed ${report.recoveredCount} events (seq ${report.previousSequenceNo} -> ${report.latestSequenceNo}) in ${report.durationMs}ms`,
    );
  } catch (err) {
    console.warn('[WAL] Boot recovery skipped or failed (continuing with empty RAM books):', err);
  }

  server.listen(PORT, () => {
    console.log(`Server listening on http://localhost:${PORT}`);
    console.log(`   tRPC  → http://localhost:${PORT}/trpc`);
    console.log(`   WS    → ws://localhost:${PORT}`);

    setTimeout(() => {
      startMarketMaker(`http://localhost:${PORT}/trpc`, {
        matchingEngine,
        portfolioManager,
        io,
        onBookUpdated: (symbol) => marketFeedBroadcaster.markBookDirty(symbol),
      }).catch((err) => {
        console.error('Failed to start inline market maker:', err);
      });
    }, 1000);
  });
}

bootstrap();
