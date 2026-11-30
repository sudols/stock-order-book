import type { SupportedSymbol } from './types.js';

export interface LearnSection {
  heading: string;
  paragraphs: string[];
  formula?: string;
}

export interface LearnFaqItem {
  question: string;
  answer: string;
}

export interface LearnArticle {
  slug: string;
  title: string;
  shortTitle: string;
  description: string;
  keywords: string[];
  targetSymbol: SupportedSymbol;
  readTimeMinutes: number;
  updatedAt: string;
  sections: LearnSection[];
  faqs: LearnFaqItem[];
}

export const LEARN_ARTICLES: LearnArticle[] = [
  {
    slug: 'order-book-imbalance',
    title: 'Order Book Imbalance (OBI) Explained with Live Depth',
    shortTitle: 'Order Book Imbalance (OBI)',
    description:
      'Learn how Order Book Imbalance measures short-term buy vs. sell liquidity pressure across top 5 price tiers in a real-time limit order book.',
    keywords: [
      'order book imbalance',
      'OBI formula',
      'limit order book liquidity',
      'market microstructure simulator',
    ],
    targetSymbol: 'TSLA',
    readTimeMinutes: 4,
    updatedAt: '2026-11-30',
    sections: [
      {
        heading: 'What Is Order Book Imbalance?',
        paragraphs: [
          'Order Book Imbalance (OBI) quantifies the asymmetry between resting bid volume and resting ask volume near the inside spread. When resting bids substantially outweigh resting asks across the top price levels, aggressive buyers can exhaust the ask queue faster and push the Last Traded Price upward.',
          'In Glass-Box, the live OBI Gauge evaluates the top 5 distinct bid and ask price tiers on every book mutation and WebSocket conflation tick, updating in real time without polling.',
        ],
        formula: 'OBI = (V_bid - V_ask) / (V_bid + V_ask)  ∈ [-1.0, +1.0]',
      },
      {
        heading: 'Interpreting OBI Zones in Live Trading',
        paragraphs: [
          'Values above +0.50 indicate strong buying pressure where bid depth dominates the top 5 tiers. Values below -0.50 signal heavy overhead ask liquidity and downward pressure. Neutral readings between -0.20 and +0.20 reflect balanced two-sided market making.',
          'Switch to TSLA or TCS in the live simulator and watch how Whale or Momentum bot regimes tilt the OBI needle seconds before trades print on the tape.',
        ],
      },
    ],
    faqs: [
      {
        question: 'How many price levels does Glass-Box use to compute OBI?',
        answer:
          'Glass-Box aggregates cumulative order quantities across the top 5 distinct bid price levels and top 5 distinct ask price levels on each symbol book.',
      },
      {
        question: 'Does a positive OBI guarantee the stock price will rise?',
        answer:
          'No. OBI captures resting liquidity intent, which can shift rapidly if resting limit orders are canceled (spoofing or repricing) or if an aggressive seller hits the bid.',
      },
    ],
  },
  {
    slug: 'price-time-priority-matching',
    title: 'Price-Time Priority & Collision Tree Execution Explained',
    shortTitle: 'Price-Time Priority Matching',
    description:
      'Understand how matching engines sort limit orders by best price then FIFO timestamp, and inspect multi-tier sweeps with the Glass-Box Collision Tree.',
    keywords: [
      'price time priority',
      'order matching engine',
      'FIFO order book',
      'limit order execution trace',
    ],
    targetSymbol: 'TCS',
    readTimeMinutes: 5,
    updatedAt: '2026-11-30',
    sections: [
      {
        heading: 'How Price-Time Priority Works',
        paragraphs: [
          'Continuous double-auction exchanges match incoming aggressive orders against resting passive orders using Price-Time Priority (FIFO). The best price executes first: highest bid for incoming sells, lowest ask for incoming buys. Within an identical price tier, the earliest timestamp executes first.',
          'Glass-Box lets you swap the underlying price index (Red-Black Tree, Binary Search Array, Binary Heap, or Naive Array) and intra-price queue (Doubly-Linked List, Circular Ring Buffer, or Array Slice) live inside the Engine Lab.',
        ],
      },
      {
        heading: 'Inspecting Sweeps via the Execution Trace Collision Tree',
        paragraphs: [
          'When a large limit or market order crosses multiple price tiers, it generates partial fills across multiple resting counterparties and computes a Volume-Weighted Average Price (VWAP).',
          'Signed-in traders can open the Execution Trace Modal after any fill to inspect each price tier, maker order ID, and per-fill quantity in an interactive collision tree.',
        ],
      },
    ],
    faqs: [
      {
        question: 'What happens when two resting orders share the exact same price?',
        answer:
          'The matching engine resolves ties by arrival timestamp (First-In, First-Out) inside the price level queue so earlier liquidity providers are rewarded first.',
      },
      {
        question: 'What is the difference between IOC, FOK, POST_ONLY, and ICEBERG flags?',
        answer:
          'IOC fills available liquidity immediately and cancels the remainder; FOK requires 100% fill or full cancellation; POST_ONLY rejects if it would cross the spread; ICEBERG exposes only a display slice while hiding the reserve quantity.',
      },
    ],
  },
  {
    slug: 'acid-double-entry-settlement',
    title: 'ACID Row Locks & Double-Entry Ledgers in Stock Exchanges',
    shortTitle: 'ACID & Double-Entry Ledgers',
    description:
      'Explore how PostgreSQL REPEATABLE READ transactions, deterministic sorted row locks, and double-entry CASH/SECURITIES journals eliminate race conditions.',
    keywords: [
      'ACID stock exchange settlement',
      'double entry financial ledger',
      'SELECT FOR UPDATE deadlock prevention',
      'DBMS order book project',
    ],
    targetSymbol: 'RELIANCE',
    readTimeMinutes: 6,
    updatedAt: '2026-11-30',
    sections: [
      {
        heading: 'Preventing Deadlocks Under Concurrent Fills',
        paragraphs: [
          'When a single incoming order matches three resting counterparties simultaneously, settlement must debit cash and credit shares atomically across multiple user portfolios. Without strict lock ordering, concurrent trades between the same users cause circular-wait deadlocks.',
          'Glass-Box executes database settlements inside PostgreSQL REPEATABLE READ transactions, acquiring SELECT ... FOR UPDATE locks on portfolios and securities_holdings in deterministic sorted order.',
        ],
      },
      {
        heading: 'Zero Balance Leakage via Double-Entry Accounting',
        paragraphs: [
          'Every matched trade writes balanced debit and credit rows to ledger_entries across both CASH and SECURITIES account types, ensuring the global sum of debits always equals the global sum of credits.',
        ],
        formula: '∑ Debits ≡ ∑ Credits  (CASH & SECURITIES)',
      },
    ],
    faqs: [
      {
        question: 'Why does Glass-Box sort user IDs before acquiring row locks?',
        answer:
          'Locking rows in deterministic ascending order eliminates circular wait conditions, preventing PostgreSQL deadlocks when opposite trades hit simultaneously.',
      },
      {
        question: 'How does Glass-Box recover open orders after a server crash?',
        answer:
          'Every book mutation is persisted to an append-only Write-Ahead Log (market_events_wal). On boot, the server replays WAL sequence numbers to rebuild exact in-memory order books.',
      },
    ],
  },
  {
    slug: 'l3-market-replay-tsla',
    title: 'Level 3 Order Book Replay: Analyzing TSLA Microstructure',
    shortTitle: 'L3 Replay & Time Travel',
    description:
      'Discover the difference between L1, L2, and L3 market data and step frame-by-frame through deterministic TSLA order book events using the Flight Recorder.',
    keywords: [
      'level 3 order book data',
      'L3 market replay simulator',
      'TSLA order book replay',
      'event sourcing market data',
    ],
    targetSymbol: 'TSLA',
    readTimeMinutes: 4,
    updatedAt: '2026-11-30',
    sections: [
      {
        heading: 'L1 vs. L2 vs. Level 3 (L3) Market Data',
        paragraphs: [
          'Level 1 data exposes only the top-of-book best bid, best ask, and last trade. Level 2 aggregates total share volume at each price tier. Level 3 (L3) exposes every individual order submission, partial fill, and cancellation with sequence-level granularity.',
          'Glass-Box uses real-world TSLA ($197.00 base price, $0.01 tick size) microstructure context and an append-only WAL event stream to enable deterministic frame-by-frame replay.',
        ],
      },
      {
        heading: 'Scrubbing Through Market Regimes with the Flight Recorder',
        paragraphs: [
          'Open the Time-Travel Scrubber at the bottom of any live market view to load WAL events, pause the live feed, and step backward or forward at 0.25x to 2x speed to inspect exactly how liquidity vanished during a sweep.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Can guests use the Time-Travel Scrubber without signing in?',
        answer:
          'Yes. Read-only order book viewing and deterministic WAL event replay are available immediately to visitors so you can inspect historical market states before creating an account.',
      },
    ],
  },
  {
    slug: 'circuit-breakers-and-stp',
    title: 'Circuit Breakers, Self-Trade Prevention & Flash Crashes',
    shortTitle: 'Circuit Breakers & STP',
    description:
      'See how price bands, timed circuit halts, cancel-rate spoofing throttles, and Self-Trade Prevention protect order books from flash crashes.',
    keywords: [
      'stock market circuit breaker simulator',
      'self trade prevention',
      'flash crash order book',
      'spoofing throttle',
    ],
    targetSymbol: 'INFY',
    readTimeMinutes: 5,
    updatedAt: '2026-11-30',
    sections: [
      {
        heading: 'Price Bands and Automatic Circuit Halts',
        paragraphs: [
          'Every symbol in Glass-Box enforces configurable upper and lower circuit limits around its base price (e.g., ±10% on INFY and TCS, ±20% on TSLA). Orders outside the band are rejected immediately before touching the matching queue.',
          'Inside the Engine Lab, you can toggle auto-halts on circuit hits, test Frequent Batch Auctions (FBA) versus Continuous Double Auctions (CDA), and run synthetic Flash Crash stress scenarios.',
        ],
      },
      {
        heading: 'Self-Trade Prevention (STP) and Anti-Spoofing',
        paragraphs: [
          'When the same trader or bot owns both the incoming aggressive order and the resting passive order, Self-Trade Prevention intercepts the match using CANCEL_NEWEST, CANCEL_OLDEST, or DECREMENT_AND_CANCEL policies instead of inflating artificial volume.',
        ],
      },
    ],
    faqs: [
      {
        question: 'What is the difference between CDA and FBA auction modes?',
        answer:
          'Continuous Double Auction (CDA) matches incoming orders immediately on arrival, favoring speed. Frequent Batch Auction (FBA) accumulates orders over a short batch window and clears them at a uniform auction price to neutralize latency arbitrage.',
      },
    ],
  },
];

export function getLearnArticleBySlug(slug: string): LearnArticle | undefined {
  return LEARN_ARTICLES.find((a) => a.slug === slug);
}
