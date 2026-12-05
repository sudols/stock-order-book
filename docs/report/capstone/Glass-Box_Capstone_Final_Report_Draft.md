# GLASS-BOX: INTERACTIVE MULTI-SYMBOL MARKET MICROSTRUCTURE & ACID TRANSACTION SIMULATOR WITH AGENTIC AI

**A Capstone Project Report**  
Submitted in partial fulfillment of the requirements for the degree of  
**Bachelor of Computer Applications (BCA) - Semester V**  
**Course Code:** CBCA301 (Capstone Project)

**Submitted by:**

- **Apoorva Pandey** (`S24BCAU0120`)
- **Sameer Bhati** (`S24BCAU0106`)

**Under the Guidance of:**  
`Dr. Akhil Kumar`

**School of Computer Science Engineering and Technology (SCSET)**  
**Bennett University**  
Greater Noida, Uttar Pradesh, India  
Academic Session: 2026-2027

---

## CERTIFICATE

_(As prescribed by the School of Computer Science Engineering and Technology, Bennett University)_

This is to certify that the Capstone Project Report entitled **"Glass-Box: Interactive Market Simulator with Agentic AI"** submitted by **Apoorva Pandey (`S24BCAU0120`)** and **Sameer Bhati (`S24BCAU0106`)** to the School of Computer Science Engineering and Technology (SCSET), Bennett University, in partial fulfillment of the requirements for the award of the degree of **Bachelor of Computer Applications (BCA)** is a record of bonafide work carried out by them under my supervision and guidance during the academic session 2026-2027.

---

## DECLARATION

We hereby declare that the project work presented in this report entitled **"Glass-Box: Interactive Multi-Symbol Market Microstructure & ACID Transaction Simulator with Agentic AI"** is an authentic record of our own work carried out during Semester V of the BCA program at Bennett University, Greater Noida. The matter embodied in this report has not been submitted elsewhere for the award of any other degree or diploma. All external sources, datasets, and references used in this work have been duly acknowledged.

**Apoorva Pandey** (`S24BCAU0120`)  
**Sameer Bhati** (`S24BCAU0106`)

Place: Greater Noida, Uttar Pradesh, India

---

## ABSTRACT

<!-- Most trading simulators treat the exchange like a black box. A student clicks Buy, gets a single fill price back, and learns nothing about how orders queue, how price dumps drain thin order books, or what happens to backend servers when thousands of cancellations hit the database at once. Computer science curricula face the mirror problem: ACID transactions are taught with toy two-account transfers (`Account A` to `Account B`) that collapse or deadlock the moment real multi-party sweeps and panic selling collide in PostgreSQL. -->

Most of the stock trading simulators hide how an exchange works behind the scenes. When you press the "Buy" button, it just shows that the order is queues and eventually gets filled. But what happened behind the filling process remains undisclosed. They never show how order queue works, or how price dumps thin out the liquidity, or what happens with the backend servers when millions of cancel order hits at once during a panic or rug-pull situation. Students in computer science fields face a similar problem, but in opposite direction. They know how ACID transactions work with simple two account ledgers, but fail to apply to moments such as when panic selling crash the database.

<!-- **Glass-Box** is an interactive, mid-to-small-scale educational exchange simulator built specifically for students to break, inspect, and harden. Instead of locking students into static presets, Glass-Box lets them inject hostile market conditions: sudden price dumps (`BEAR_CRASH`), momentum-driven panic selling, massive cancellation floods (`SPOOFING_FLOOD`), wash-trade attempts, and latency arbitrage races (`LATENCY_ARBITRAGE`). Students watch live how those shocks ripple through matching queues, database row locks, disk writes, and WebSocket network traffic. They can then tweak the engine directly in the browser: hot-swap order book data structures (`NAIVE_ARRAY` up to `RED_BLACK_TREE` + `DOUBLY_LINKED_LIST`), toggle IEX-style asymmetric speed bumps, switch from Continuous Double Auctions (`CDA`) to Frequent Batch Auctions (`FBA`), enable sliding-window anti-spoofing throttles, tune WebSocket feed conflation windows (`50ms` to `5000ms`), and enforce circuit-breaker halts so the infrastructure absorbs heavy load without crashing. -->

**Glass-box** is solution we built to solve this exact problem. It is an interactive tool, built to target students to break down the problems. Instead of locking down into prebuilt presets, the app features the ability to inject various levels of market conditions in the simulator. Like sudden price dumps, panic driven selling, huge order cancellation floods, arbitrage races. It helps learners be able to watch live, on how these situations impact the infrastructure that handles the orders, like the matching queues, database row locks, disk I/O, and network traffic. They can change the engine directly from the browser with some preset data structures (`NAIVE_ARRAY` up to `RED_BLACK_TREE` + `DOUBLY_LINKED_LIST`), or be able to switch IEC-style asymmetric speed bumps, switch from Continuous Double Auctions (`CDA`) to Frequent Batch Auctions (`FBA`), be able to change the sliding-window length or find tune the latency on WebSocket connection, and many more.

<!-- Behind the UI, a multi-symbol price-time FIFO core (TypeScript with a Go benchmark counterpart) pairs with a 3NF PostgreSQL 16 settlement layer running `REPEATABLE READ` isolation, deterministic `SELECT ... FOR UPDATE` lock ordering, double-entry ledger triggers ($\sum \text{Debits} \equiv \sum \text{Credits}$), an append-only Write-Ahead Log (`market_events_wal`) for `kill -9` crash recovery, and a Google Gemini AI tutor bound to five live inspection tools. This report documents the complete Milestone-2 design and MVP validation alongside the final evaluation report. -->

For the backend, it runs a price-time priority matching engine which stores its content in a 3NF PostgreSQL 16 which has been configured with row locks, double ledger entries and a Write-Ahead Logging system for a `kill -9` scenario. There is also an AI tutor that can inspect the live order book and is able to solve queries of student on the go instead of them having to go through manuals and documentation.

---

## TABLE OF CONTENTS

1. **Chapter 1 - Introduction and Problem Statement**
   - 1.1 Final Problem Statement and Motivation
   - 1.2 Background and Context
   - 1.3 Scope, Exclusions, and Limitations
   - 1.4 Objectives
2. **Chapter 2 - Background, Literature and Existing Solutions**
   - 2.1 Commercial Paper Trading Platforms
   - 2.2 Academic Simulation Engines
   - 2.3 Institutional and Classroom Trading Simulators
   - 2.4 Gap Analysis
3. **Chapter 3 - Requirements and Stakeholder Analysis**
   - 3.1 Stakeholder and Target-User Analysis
   - 3.2 User Scenarios and Resilience Learning Loops
   - 3.3 Functional Requirements
   - 3.4 Non-Functional Requirements
   - 3.5 Technology and Tool Selection
   - 3.6 Feasibility Study
   - 3.7 Risk Analysis and Mitigation Strategy
4. **Chapter 4 - Proposed Methodology and System Design** _(Milestone-2 Core)_
   - 4.1 Development Methodology and Work Breakdown Structure (WBS)
   - 4.2 High-Level System Architecture
   - 4.3 UML Use Case Diagram
   - 4.4 Data Flow Diagrams (DFD Level 0 and Level 1)
   - 4.5 Database Design (3NF Schema and ER Diagram)
   - 4.6 UML Class / Module Design
   - 4.7 UML Sequence Diagrams (Settlement, Stress Mitigation, AI Tutor, WAL Recovery)
   - 4.8 UML State Diagram (Order Lifecycle)
5. **Chapter 5 - Implementation**
   - 5.1 Hot-Swappable In-Memory Matching Core and Go Benchmark
   - 5.2 Relational Persistence and Deadlock-Free Atomic Settlement
   - 5.3 Double-Entry Financial Ledger and Triggers
   - 5.4 Write-Ahead Log (WAL) and Crash Recovery
   - 5.5 Bot Regimes, Price Dumps, and Panic Selling Simulation
   - 5.6 Malpractice Defenses and Microstructure Policy Engine
   - 5.7 Network Latency Injection and Feed Conflation Under Heavy Load
   - 5.8 Agentic AI Market Microstructure Tutor
   - 5.9 Frontend Educational Cockpit and Implementation Evidence
6. **Chapter 6 - Testing, Results and Validation** _(Milestone-2 Validation & Final Results)_
   - 6.1 Verification Strategy
   - 6.2 Test Case Matrix
   - 6.3 Contract Audit and Automated Unit Tests
   - 6.4 Data-Structure Hot-Swap and Dual-Engine Benchmarks
   - 6.5 Load, Panic-Selling, Malpractice, and WAL Crash Validation
   - 6.6 User and Stakeholder Feedback
   - 6.7 Statement of Completed Work and Remaining Polish
7. **Chapter 7 - SDG Impact, Discussion, Limitations and Future Scope**
   - 7.1 UN Sustainable Development Goals (SDG) Mapping
   - 7.2 Architectural Trade-Offs Under Load
   - 7.3 Current Limitations
   - 7.4 Future Scope
8. **Chapter 8 - Conclusion**
9. **References**
10. **Appendices**
    - Appendix A: Individual Team Member Contributions
    - Appendix B: Verification Commands and Raw Output Logs

---

## LIST OF FIGURES

- **Figure 4.1:** Glass-Box Four-Layer Architecture
- **Figure 4.2:** UML Use Case Diagram for Student, Teacher, and AI Actors
- **Figure 4.3:** Context Diagram
- **Figure 4.4:** Detailed Data Flow Diagram
- **Figure 4.5:** Entity-Relationship (ER) Diagram Database Tables
- **Figure 4.6:** UML Class Diagram of Core Matching, Latency
- **Figure 4.7:** UML Sequence Diagram - Multi-Counterparty Settlement
- **Figure 4.8:** UML Sequence Diagram - Spoofing Flood & Latency Arbitrage Defense
- **Figure 4.9:** UML Sequence Diagram - Agentic AI Tutor Tool-Calling Flow
- **Figure 4.10:** UML Sequence Diagram - WAL Crash Recovery Replay
- **Figure 4.11:** UML State Diagram - Order Lifecycle
- **Figure 5.1 - 5.6:** `[TO BE FILLED: Application UI Screenshots]`

## LIST OF TABLES

- **Table 2.1:** Gap Analysis Comparing Glass-Box Against Existing Simulators
- **Table 3.1:** Core Technology Stack and Trade-Off Justification
- **Table 3.2:** Feasibility Evaluation Summary
- **Table 3.3:** Risk Register and Mitigation Strategy
- **Table 4.1:** Work Breakdown Structure (WBS 1.0 - 6.0)
- **Table 4.2:** Updated Project Timeline and Sprint Status
- **Table 5.1:** Student-Tunable Infrastructure Resilience & Policy Knobs
- **Table 6.1:** System Validation Test Case Matrix
- **Table 6.2:** `[TO BE FILLED: Data-Structure & Dual-Engine Benchmark Comparison]`
- **Table 6.3:** `[TO BE FILLED: Before vs. After Resilience Tuning Metrics]`
- **Table A.1:** Individual Ownership and Contribution Breakdown

---

## CHAPTER 1 - INTRODUCTION AND PROBLEM STATEMENT

### 1.1 Final Problem Statement and Motivation

<!-- Students learning electronic markets and backend engineering rarely get to touch a live exchange without blowing up a test script or hitting a paywall. Commercial paper-trading platforms like TradingView Paper Trading and Moneybhai simulate portfolios, yet they hide queue priority, price-tier sweeps, and server load completely. If a student wants to ask, "What happens to the database and network if 50 traders panic-sell at once, or if a bot submits and cancels 500 orders a second to spoof the book?", commercial apps give zero visibility. -->

Students who are learning about electronic markets and their backend systems rarely ever get their hands on a live exchange without a paywall. Commercially available solutions for paper-trading are available, it includes TradingView and Moneybhai, but they hide the backend infrastructure completely. They are built solely to teach a student on how to trade a stock. If a student wants to ask, "What happens when 200 traders panic sell in the next 5 seconds. How will the database and network be affected by this?". Or "What if a bot cancels 5000 orders to spoof the book?". Commercial apps don't answer such questions.

<!-- Meanwhile, classroom database labs teach ACID isolation and locking through tiny `Account A` to `Account B` transfers. Those scripts never experience real multi-party contention, tail-latency spikes under naive data structures, WebSocket saturation during flash crashes, or recovery after a mid-trade process kill. -->

<!-- **Glass-Box** fills that space as a mid-to-small-scale educational exchange simulator built specifically so students can modify the infrastructure, inject market stress and malpractices, observe where latency spikes or crashes occur, and tune settings until the system survives cleanly. Rather than treating resilience as an abstract lecture topic, students learn it by breaking the simulator's configuration and repairing it live. -->

**Glass-Box** is built for this exact problem to fill these questions. It is built for students, so they can modify the infrastructure, and inject malpractices and stress, and observe how latency changes.

### 1.2 Background and Context

<!-- Electronic exchanges match bids and asks under **price-time priority** (FIFO). Better prices execute first; identical prices execute in strict arrival sequence. Under calm markets, a few orders per second leave ample liquidity near the touch. Under hostile conditions, that balance fractures quickly: -->

Stock exchanges use the **price-time priority** (FIFO) to match bids and asks. Better (lower or cheaper) prices execute first. In normal trading day situations, a few hundred orders per second provide enough liquidity. But when things turn hostile, the balance changes immediately.

<!-- - **Price Dumps & Panic Selling:** When an institutional whale dumps a large market sell into thin bids and momentum bots follow the downward velocity, one order sweeps multiple resting tiers. Average fill price drops sharply (slippage), liquidity evaporates, and dozens of counterparty accounts must settle at once. -->

- **Price Dumps:** When a large institution dumps a massive sell order into thin bids. It makes the momentum bots to follow a similar path to where the prices go. Order sweeps into multiple tiers. And average price fill drops drastically. Liquidity goes down.

<!-- - **Huge Order Cancellations & Spoofing:** Malicious actors flood the top of the book with fake orders to skew perceived demand, then cancel them milliseconds later before execution. On an unoptimized array queue ($O(n)$ scan and splice per cancellation), cancel storms starve the CPU and spike matching latency for honest traders. -->

- **Huge Order Cancellation:**: When malicious actors flood the top of order book with fake orders to fake the demand, and then cancel the orders milliseconds later before they execute. If done on a simple array queue, it would basically starve the CPU and spike matching latency for real traders.

<!-- - **Latency Arbitrage & Network Jitter:** Faster participants race slower liquidity providers to snipe stale quotes whenever news moves fair value, while bursty network traffic floods browser WebSockets unless the server applies backpressure and frame conflation. -->

- **Latency Arbitrage:** When lower latency players match against slower players to scope on stale orders, while network traffic floods socket connection. Unless there is a server applied rule that applies a global latency on all players.

<!-- - **Memory vs. Disk Contention:** In-memory matching runs in microseconds, whereas durable PostgreSQL commits under `REPEATABLE READ` and `SELECT ... FOR UPDATE` take milliseconds. Without ordered row locking and write-ahead logging, concurrent panic bursts either deadlock or lose confirmed fills on crash. -->

-- **Memory vs Disk speed:** Matching orders in memory takes just a few microseconds, but doing the sample with a ACID enforced PostgreSQL takes milliseconds.

Glass-Box brings these topics together into a familiar equity symbols (`TCS`, `INFY`, `RELIANCE`, `HDFCBANK`, `TSLA`) alongside real Level 3 (L3) replay data.

### 1.3 Scope, Exclusions, and Limitations

**Included in Scope:**

- Multi-symbol continuous double-auction and frequent batch auction matching (`TCS`, `INFY`, `RELIANCE`, `HDFCBANK`, plus `TSLA` L3 replay).
- Student-modifiable Engine Lab with hot-swappable price index and queue data structures (`RED_BLACK_TREE`, `BINARY_SEARCH_ARRAY`, `BINARY_HEAP`, `NAIVE_ARRAY`, `DOUBLY_LINKED_LIST`, `RING_BUFFER`, `ARRAY_SLICE`).
- Multi-persona bot simulator (7 trader personas, 6 market regimes including `BEAR_CRASH` and `HIGH_VOLATILITY`) to generate price dumps, panic selling, and heavy order load.
- Malpractice defenses: Self-Trade Prevention (STP), anti-spoofing cancellation throttling, asymmetric IEX-style speed bumps, Frequent Batch Auctions (FBA), and circuit-breaker cooldowns.
- Network resilience controls: synthetic wire delay, stochastic jitter, simulated disk `fsync` stalls, and configurable WebSocket feed conflation.
- PostgreSQL 16 atomic settlement with deterministic lock ordering, double-entry triggers, WAL crash recovery, time-travel replay, and a 5-tool Gemini AI tutor.

**Excluded from Scope:**

- Options and futures pricing models (such as Black-Scholes).
- Live FIX protocol links to production stock exchanges.
- Margin lending, short selling, and automated collateral liquidation.
- Multi-node distributed consensus protocols (Raft) across clustered matching engines.

### 1.4 Objectives

1. To give students a simulated environment where they can modify matching data structures, latency, and exchange policies in real time.
2. Demonstrate how rug pulls, panic selling, order cancel floods, and market malpractices degrade engine performance and flood the network.
3. Expose every fill tier, row-lock wait, and latency breakdown visually through the React cockpit and a live-DB-grounded Gemini AI tutor.

---

## CHAPTER 2 - BACKGROUND, LITERATURE AND EXISTING SOLUTIONS

<!-- We found three categories of the existing tools to understand why students struggle to connect market microstructure with backend systems resilience. -->

We found three categories in existing tools to understand why students find it difficult to connect market with backed systems

### 2.1 Commercial Paper Trading Platforms

Retail tools like TradingView Paper Trading, Moneybhai, and NSE Paathshaala target technical charting and basic buy/sell practice. Fills execute instantaneously at the Last Traded Price without simulating depth depletion, counterparty queues, cancel floods, or database contention. Their backend architecture is completely closed.

### 2.2 Academic Simulation Engines

<!-- Academic tools such as **ABIDES** and **PyLOB** simulate limit order books accurately for quantitative and reinforcement-learning research. However, they are command-line Python or C++ frameworks designed for batch research runs rather than interactive classroom tinkering. Students cannot open a browser panel to hot-swap a red-black tree for a naive array, watch WebSocket congestion build up, or inspect PostgreSQL row-lock waits. -->

But there do exist solutions specifically built for the exact problem we are solving, like **ADBIES** and **PyLOB** that simulate the order book. However, they are mainly built to be run on CLI or are used in batch research runs instead of a classroom level tinkering software. A student cannot simply open a browser and do a data-structure swap to red-black tree for a naive array, or watch how WebSocket builds up congestion.

### 2.3 Institutional and Classroom Trading Simulators

Platforms like **Stevens SHIFT**, **FTS Interactive Markets**, and **Rotman Interactive Trader (RIT)** run classroom trading games where students connect via desktop clients or FIX APIs. Because the exchange core is a closed commercial binary, students act purely as traders; they cannot inject network jitter, disable anti-spoofing throttles, trigger `kill -9` crashes.

### 2.4 Gap Analysis

<!-- table edited -->

| Dimension                         | Commercial Paper Trading (TradingView, Moneybhai) | Academic Engines (ABIDES, PyLOB) | Institutional Simulators (Stevens SHIFT, FTS) | Glass-Box (This Project)                                                    |
| :-------------------------------- | :------------------------------------------------ | :------------------------------- | :-------------------------------------------- | :-------------------------------------------------------------------------- |
| **Slippage Visibility**           | None                                              | Terminal logs                    | Fill confirmation                             | Visual depth tree                                                           |
| **Modifying Engine Internals**    | None                                              | Requires source code edits       | Closed binary                                 | Live UI swappable (Tree, Heap, LinkedList, Naive Array)                     |
| **Malpractice & Panic Scenarios** | None                                              | Custom Python scripts            | Fixed instructor scenarios                    | Built-in `BEAR_CRASH`, `SPOOFING_FLOOD`, `FLASH_CRASH`, `LATENCY_ARBITRAGE` |
| **Network & Load Controls**       | None                                              | None                             | Can configure                                 | Configurable wire delay & jitter                                            |
| **Crash Durability**              | None                                              | None                             | Can configure state                           | Is available                                                                |
| **AI Tutor**                      | Exist but cannot perform trades themselves        | None                             | None                                          | Tutor available with access to tool calls                                   |
| **Accessibility & Cost**          | Closed proprietary web apps                       | CLI setup                        | Need Institutional licenses                   | Open-source browser app (MIT)                                               |

_Table 2.1: Gap Analysis Comparing Glass-Box Against Existing Simulators._

---

## CHAPTER 3 - REQUIREMENTS AND STAKEHOLDER ANALYSIS

### 3.1 Stakeholder and Target-User Analysis

- **BCA / CS Systems & DBMS Students (Primary Users):** Need a hands-on mid-to-small-scale simulator to see how algorithmic complexity ($O(n)$ vs. $O(\log n)$ / $O(1)$), PostgreSQL lock ordering, and WebSocket conflation determine whether an exchange survives or stalls under load.
- **Finance & Microstructure Students:** Need to watch bid-ask spreads, OBI gauges, VWAP slippage, and circuit breakers respond when whales dump inventory or spoofers flood the book.
- **Faculty & Lab Instructors:** Need self-contained stress scenarios and crash drills (`kill -9`) that run locally on standard lab machines without cloud budgets.
- **Algo & Fintech Learners:** Need a free sandbox to test order flags (`IOC`, `FOK`, `POST_ONLY`, `ICEBERG`), self-trade prevention, and batch auctions before writing production bots.

### 3.2 User Scenarios and Resilience Learning Loops

Glass-Box is built around an interactive **Break -> Observe -> Harden** learning loop:

<!-- 1. _Breaking Under Cancel Storms:_ A student sets the book to `NAIVE_ARRAY` + `ARRAY_SLICE` and runs `SPOOFING_FLOOD` or high-frequency bot cancellations. They watch matching p99 latency jump due to $O(n)$ array scans, then enable `spoofingThrottleEnabled` and hot-swap to `RED_BLACK_TREE` + `DOUBLY_LINKED_LIST` to watch p99 latency drop and spoofing attempts get penalized (`250ms`). -->

1. _Breaking Under Cancel Storms:_ A student changes the data-structure to `NAIVE_ARRAY` + `ARRAY_SLICE` and triggers `SPOOFING_FLOOD`. They watch how p99 latency increases due to $O(n)$ scan on array, then enable `spoofingThrottleEnabled` and hot-swap to `RED_BLACK_TREE` + `DOUBLY_LINKED_LIST` to notice how p99 latency drop and spoofing attempts get penalized (`250ms`).
<!-- 2. _Surviving Price Dumps & Panic Selling:_ A student flips the bot simulator into `BEAR_CRASH` with `WHALE` and `MOMENTUM` bots active. Selling pressure cascades through bid levels while concurrent settlements hammer PostgreSQL. The student observes lock-wait telemetry without deadlocks, inspects the Collision Tree drawdown, and activates `autoHaltOnCircuitHit` (`TIMED_COOLDOWN`) to stabilize the market. -->
2. _Price Dumps & Panic Selling:_ A student enables bot simulator with `BEAR_CRASH` with `WHALE` and `MOMENTUM` bots active. Selling pressure ripples through bid levels and settlements pressure the database. The student inspects the Collision Tree, and enables `autoHaltOnCircuitHit` (`TIMED_COOLDOWN`) to stabilize the market.
3. _Durability Under Crashes:_ A student injects `diskStallMs` (up to `50ms`) to simulate slow I/O, and then kills the Node.js process (`kill -9`), and verifies that `market_events_wal` replays lost in-memory order cleanly on reboot.

### 3.3 Functional Requirements

- **FR-01 (Multi-Symbol Order Execution):** Support limit, market, and cancellation orders plus execution flags (`GTC`, `IOC`, `FOK`, `POST_ONLY`, `ICEBERG`) across configurable symbols (`TCS`, `INFY`, `RELIANCE`, `HDFCBANK`, `TSLA`).
- **FR-02 (Hot-Swappable Data Structures):** Allow students to live-swap price index and intra-price queue implementations without dropping resting orders.
- **FR-03 (Multi-Persona Regimes & Stress Scenarios):** Simulate 7 trader personas across 6 market regimes (`NORMAL`, `BULL_RALLY`, `BEAR_CRASH`, `HIGH_VOLATILITY`, `WHALE_ACCUMULATION`, `SIDEWAYS_CHOP`) plus automated scenarios (`LATENCY_ARBITRAGE`, `SPOOFING_FLOOD`, `FLASH_CRASH`).
- **FR-04 (Malpractice & Risk Controls):** Provide Self-Trade Prevention (`ALLOW`, `CANCEL_NEWEST`, `CANCEL_OLDEST`, `DECREMENT_AND_CANCEL`), sliding-window anti-spoof throttling, `CDA` vs. `FBA` clearing modes, and configurable circuit-breaker halts.
- **FR-05 (Network Latency & Conflation Tuning):** Allow students to inject wire delay, uniform/Gaussian jitter, asymmetric IEX speed bumps, disk stalls, and adjust WebSocket broadcast intervals (`50ms`-`5000ms`) and chart windows (`20`-`400` points).
- **FR-06 (Glass-Box Visualizers & Replay):** Provide real-time depth ladder, OBI gauge, Collision Tree modal, Show database and RAM latency, and deterministic L3 time-travel scrubbing (`0.25x`, `0.5x`, `1.0x`).
- **FR-07 (Agentic AI Tutor):** Embed a Google Gemini tutor paired with Tool-Calling.

### 3.4 Non-Functional Requirements

<!-- - **NR-02 (Grounded AI Explanations):** AI tutor outputs cite actual database and order book tool responses rather than unverified estimates. -->
<!-- most of nr are modified -->

- **NR-01 (Setting AI Boundaries):** The AI tutor outputs based on actual database and order book information rather than guessing.
- **NR-02 (Replay Logging):** Ability to replay events.
- **NR-03 (Latency):** We optimized the matching engine so it maintains a throughput while keeping WebSocket, and UI renders responsive without crashing server or the browser.
- **NR-04 (Ledge system):** Every order matching is executed only when $\sum \text{Debits} \equiv \sum \text{Credits}$ in `ledger_entries`.
- **NR-05 (Lag free UI):** Server-side frame congestion prevents the DOM from crashing under bursty traffic.
- **NR-06 (Config Menu):** Students can changes data structures, latency, and policy live from the browser without restarting the server or editing code.

### 3.5 Technology and Tool Selection

| Component                  | Selected Tool                                          | Alternatives Considered | Justification & Trade-Off                                                                                                                                                         |
| :------------------------- | :----------------------------------------------------- | :---------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Matching Core**          | TypeScript (`ModularOrderBook`) + Go Core (`mainn.go`) | Pure C++, Pure Node.js  | TypeScript allows runtime hot-swapping across 4 price structures and shares Zod types via `packages/shared`; Go provides a compiled reference benchmark for microsecond matching. |
| **Network & Backpressure** | Socket.io + `MarketFeedBroadcaster` + tRPC             | Raw HTTP polling        | Bidirectional sockets stream live books, while `MarketFeedBroadcaster` conflates bursts at configurable intervals (`50ms`-`5000ms`) so heavy load never freezes clients.          |
| **AI Tutor**               | Google Gemini API (Function Calling)                   | Local open-weight LLMs  | Structured function calling works reliably without requiring lab laptops to have dedicated GPUs.                                                                                  |
| **Frontend UI**            | React 18 + Vite + Tailwind + Zustand                   | Next.js, vanilla JS     | Fast Vite builds and clean state stores keep high-frequency charts, modals, and lab sliders responsive.                                                                           |

_Table 3.1: Core Technology Stack and Trade-Off Justification._

### 3.6 Feasibility Study

<!-- | **Economic**        | Completely open-source stack with zero licensing fees. Lab deployments run locally on student hardware or modest university servers, needing only a standard Gemini API key for the optional AI tutor.                              | -->
<!-- | **Operational**     | Students modify engine structures, bot panics, spoofing rates, and circuit halts directly inside the `EngineLabModal` and `BotControlPanel` UI without touching SQL or terminal commands unless performing a `kill -9` crash drill. | -->

| Area                | Evaluation                                                                                                                                                                                                                          |
| :------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Technical**       | This is designed mainly as a mid-to-small-scale educational platform, all components (matching core, PostgreSQL, Docker container, Express/Socket.io server, React frontend) run together cleanly inside one pnpm monorepo.         |
| **Economic**        | We used a open-source stack that require no licensing fees. A student can easily run the full system on a mid-range laptop or a cheap cloud server. They only need the Gemini API key for the AI tutor to work.                     |
| **Operational**     | Students are given access to modify engine structures, bot simulation with different types, and circuit breakers directly inside the `EngineLabModal` and `BotControlPanel` UI without touching SQL                                 |
| **Legal & Ethical** | Strictly a sandbox environment that uses virtual accounts, public mock tickers, and academic L3 datasets. Explicit sandbox disclaimers are also available in the frontend to clarify that no real securities are being traded here. |

_Table 3.2: Feasibility Evaluation Summary._

### 3.7 Risk Analysis and Mitigation Strategy

| Risk                                                   | Likelihood | Impact | Mitigation Strategy                                                                                                                                  |
| :----------------------------------------------------- | :--------- | :----- | :--------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cyclic DB deadlocks during panic-selling sweeps**    | High       | High   | Sort all buyer and seller `(user_id, symbol_id)` keys ascending before calling `SELECT ... FOR UPDATE`.                                              |
| **Browser/WebSocket crash during bot & cancel storms** | High       | High   | Use `MarketFeedBroadcaster` to buffer mutations and flush bounded, conflated snapshots (max 40 price points / 25 trades per window).                 |
| **Hot-swap data corruption while orders rest on book** | Medium     | High   | Drain and re-index all resting bids/asks atomically inside `hotSwapOrderBooks()`, returning `migratedOrders` and `droppedOrders === 0` verification. |
| **AI hallucination during market anomalies**           | High       | High   | Restrict Gemini to five read-only DB/engine inspection tools and require tool citations.                                                             |
| **RAM vs. disk divergence on unexpected server exit**  | Medium     | High   | Log ordered sequence records in `market_events_wal` and replay on startup in `seq_id` order.                                                         |

_Table 3.3: Risk Register and Mitigation Strategy._

---

## CHAPTER 4 - PROPOSED METHODOLOGY AND SYSTEM DESIGN

### 4.1 Development Methodology and Work Breakdown Structure (WBS)

<!-- The development followed four 3-week Agile sprints (12 weeks total) governed by a Plan-Execute-Verify (PEV) workflow and automated schema/contract audits (`pnpm db:audit`). -->

The development followed four 3-week Agile sprints (12 weeks total) governed.

| WBS Package                                 | Scope & Deliverables                                                                                                       |
| :------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------- |
| **1.0 Planning & Architecture**             | Problem formulation, literature review, gap analysis, FR/NFR specification, SDG mapping                                    |
| **2.0 In-Memory Matching Core**             | FIFO order books, hot-swappable price/queue structures, Go benchmark harness                                               |
| **3.0 Relational Persistence & Settlement** | 3NF PostgreSQL schema (8 tables), `SELECT ... FOR UPDATE` settlement, double-entry triggers, `market_events_wal`           |
| **4.0 Stress Simulation & Resilience Lab**  | 7-persona bot simulator (6 regimes), `LatencyMiddleware`, `MicrostructurePolicyEngine`, `MarketFeedBroadcaster` conflation |
| **5.0 Frontend Educational Cockpit**        | Depth ladder, OBI gauge, Collision Tree modal, time-travel scrubber, latency cockpit, `EngineLabModal`                     |
| **6.0 Agentic AI & Verification**           | 5-tool Gemini AI tutor, unit tests, `spec-audit`, concurrency burst & `kill -9` WAL recovery tests                         |

_Table 4.1: Work Breakdown Structure (WBS 1.0 - 6.0)._

| Sprint       | Timeline    | Status    | Key Deliverables Completed                                                                                                      |
| :----------- | :---------- | :-------- | :------------------------------------------------------------------------------------------------------------------------------ |
| **Sprint 1** | Weeks 1-3   | Completed | Baseline, Naive & Optimized OrderBooks, Portfolio Manager, Go Benchmark (`S1-01` to `S1-05`)                                    |
| **Sprint 2** | Weeks 4-6   | Completed | PostgreSQL 16 Docker, 3NF Schema (8 tables), Double-Entry Triggers, Multi-Symbol Engine, Atomic Settlement (`S2-01` to `S2-05`) |
| **Sprint 3** | Weeks 7-9   | Completed | 5-Tool Gemini AI Tutor, Collision Tree Modal, OBI Gauge, Multi-Symbol UI (`S3-01` to `S3-04`)                                   |
| **Sprint 4** | Weeks 10-12 | Completed | WAL Crash Recovery, Time-Travel Replay, Latency Cockpit, Concurrency Lab & Engine Resilience Sandbox (`S4-01` to `S4-05`)       |

_Table 4.2: Updated Project Timeline and Sprint Status._

### 4.2 High-Level System Architecture

```mermaid
flowchart TB
    subgraph Client["1. Client Layer (React 18 + Vite + Zustand)"]
        UI_Book["OrderBook Depth Ladder & OBI Gauge"]
        UI_Modal["Collision Tree Execution Modal"]
        UI_Lab["Engine Lab & Bot Control Panel"]
        UI_Telemetry["Latency Cockpit & Time-Travel Scrubber"]
        UI_AI["Agentic AI Tutor Drawer"]
    end

    subgraph Transport["2. Network, Backpressure & Latency Layer"]
        Broadcaster["MarketFeedBroadcaster (Conflation 50-5000ms)"]
        LatMW["LatencyMiddleware (Wire Delay, Jitter, Speed Bump, Disk Stall)"]
        TRPC["Express + tRPC Typed Routers"]
        Auth["Firebase Auth + Cloudflare Turnstile Gate"]
    end

    subgraph Core["3. Modifiable Matching & Policy Core"]
        Engine["ModularOrderBook (Hot-Swappable Tree/Heap/Array + List/Ring)"]
        Policy["MicrostructurePolicyEngine (STP, Anti-Spoof, CDA/FBA, Circuit Halt)"]
        Bots["Bot Simulation (7 Personas, 6 Regimes)"]
        GoCore["Go Matching Engine Benchmark (mainn.go)"]
    end

    subgraph Persistence["4. Relational Persistence & Agentic Intelligence"]
        PG["PostgreSQL 16 (3NF Schema - 8 Tables)"]
        Settle["Atomic Settlement (REPEATABLE READ + Sorted FOR UPDATE)"]
        Ledger["Double-Entry Ledger Triggers (Debits == Credits)"]
        WAL["Write-Ahead Log (market_events_wal)"]
        Gemini["Google Gemini API (5 Inspection Tools)"]
    end

    Client <-->|WebSocket & tRPC| Transport
    Transport <--> Core
    Core -->|Async Trade Dispatch & WAL Append| Persistence
    UI_AI <-->|Prompt + Grounded Citations| Gemini
    Gemini <-->|Read-Only Queries| PG
    Gemini <-->|Live Book Depth| Engine
```

_Figure 4.1: Glass-Box Four-Layer System Architecture._

### 4.3 UML Use Case Diagram

```mermaid
flowchart LR
    Student(["Student Learner"])
    Inst(["Lab Instructor"])
    BotSwarm(["Bot Swarm (7 Personas)"])
    AI(["Gemini AI Tutor"])

    subgraph GlassBox["Glass-Box Simulator Boundary"]
        UC1["Place Orders & Inspect Collision Tree"]
        UC2["Trigger Price Dumps (BEAR_CRASH / FLASH_CRASH)"]
        UC3["Launch Cancel Floods & Malpractices (SPOOFING_FLOOD / Wash Trade)"]
        UC4["Hot-Swap Data Structures & Benchmark Latency"]
        UC5["Tune Resilience Controls (Speed Bump, FBA, Throttle, Circuit Halt)"]
        UC6["Adjust Network Jitter & WebSocket Conflation"]
        UC7["Kill Server & Verify WAL Crash Recovery"]
        UC8["Query AI Tutor on Live Market Stress"]
    end

    Student --> UC1
    Student --> UC2
    Student --> UC3
    Student --> UC4
    Student --> UC5
    Student --> UC6
    Student --> UC8

    Inst --> UC2
    Inst --> UC3
    Inst --> UC5
    Inst --> UC7

    BotSwarm --> UC2
    BotSwarm --> UC3
    UC8 --> AI
```

_Figure 4.2: UML Use Case Diagram for Student, Instructor, and AI Actors._

### 4.4 Data Flow Diagrams (DFD Level 0 and Level 1)

**DFD Level 0 (Context Diagram):**

```mermaid
flowchart LR
    Student(["Student / Instructor"]) -->|Orders, Stress Scenarios, Resilience Tweaks, AI Queries| System[["Glass-Box Simulator"]]
    System -->|Conflated Depth, Latency Telemetry, Collision Tree, AI Answers| Student
    System <-->|ACID Transactions & WAL| DB[("PostgreSQL 16")]
    System <-->|Function Calls & Grounded Text| LLM(["Google Gemini API"])
```

_Figure 4.3: Context Diagram._

**DFD Level 1 (Core Processing & Resilience Pipeline):**

```mermaid
flowchart TB
    User(["Student UI / Bot Swarm"]) -->|1. Order / Cancel / Tweak| P1["1.0 LatencyMiddleware & Policy Check"]
    P1 -->|Throttled / Halted| User
    P1 -->|Passed Order| P2["2.0 ModularOrderBook (Hot-Swappable Match)"]
    P2 -->|Append Seq Event| D1[("market_events_wal")]
    P2 -->|Matched Fills| P3["3.0 Atomic Settlement & Ledger"]
    P3 <-->|Sorted FOR UPDATE Locks| D2[("Portfolios & Holdings")]
    P3 -->|Balanced Debit/Credit| D3[("ledger_entries")]
    P2 -->|Dirty Tick / Trade| P4["4.0 MarketFeedBroadcaster (Conflation Window)"]
    P4 -->|Bounded Snapshot| User
    User -->|Tutor Query| P5["5.0 AI Tutor Orchestrator"]
    P5 <-->|Read Depth / Trades| P2
    P5 <-->|Read DB State| D2
    P5 -->|Grounded Answer| User
```

_Figure 4.4: Detailed Data Flow Diagram (DFD Level 1)._

### 4.5 Database Design (3NF Schema and ER Diagram)

The relational store in `packages/server/src/db/schema.ts` defines **8 normalized Third Normal Form (3NF) tables** in PostgreSQL 16. Separating `portfolios` (cash) from `securities_holdings` (per-symbol quantities) removes transitive dependencies and lets concurrent sweeps lock individual `(user_id, symbol_id)` rows cleanly.

```mermaid
erDiagram
    users ||--o{ portfolios : "owns"
    users ||--o{ securities_holdings : "holds"
    users ||--o{ orders : "places"
    symbols ||--o{ securities_holdings : "tracked_in"
    symbols ||--o{ orders : "traded_for"
    symbols ||--o{ trades : "executed_on"
    orders ||--o{ trades : "buy_order_id / sell_order_id"
    trades ||--o{ ledger_entries : "generates"
    users ||--o{ ledger_entries : "debited_credited"

    users {
        uuid id PK
        text email UK
        text display_name
        timestamp created_at
    }
    symbols {
        uuid id PK
        text ticker UK
        numeric base_price
        numeric tick_size
        int lot_size
        numeric circuit_limit_pct
    }
    portfolios {
        uuid id PK
        uuid user_id FK
        numeric cash_balance
        numeric locked_cash
    }
    securities_holdings {
        uuid id PK
        uuid user_id FK
        uuid symbol_id FK
        int quantity
        int locked_quantity
    }
    orders {
        uuid id PK
        uuid user_id FK
        uuid symbol_id FK
        text side
        text order_type
        numeric price
        int quantity
        int filled_quantity
        text status
    }
    trades {
        uuid id PK
        uuid symbol_id FK
        uuid buy_order_id FK
        uuid sell_order_id FK
        numeric price
        int quantity
        timestamp executed_at
    }
    ledger_entries {
        uuid id PK
        uuid trade_id FK
        uuid user_id FK
        text entry_type
        text asset_type
        numeric amount
        timestamp created_at
    }
    market_events_wal {
        bigserial seq_id PK
        text event_type
        uuid symbol_id
        jsonb payload
        boolean committed
        timestamp created_at
    }
```

_Figure 4.5: Entity-Relationship (ER) Diagram of the 3NF PostgreSQL Schema._

### 4.6 UML Class / Module Design

```mermaid
classDiagram
    class ModularOrderBook {
        -DataStructureConfig config
        -string symbol
        +addOrder(order) MatchResult
        +removeOrder(orderId) boolean
        +hotSwap(nextConfig) HotSwapReport
        +getDepth(levels) DepthSnapshot
        +getOBI() number
    }

    class MicrostructurePolicyEngine {
        -MicrostructurePolicyConfig config
        -Map~string, number[]~ cancelTimestamps
        -Map~string, Order[]~ fbaBatchQueues
        +evaluateSelfTrade(taker, maker, qty) StpAction
        +checkCancelThrottle(userId, now) SpoofingCheckResult
        +queueFbaOrder(symbol, order) number
        +clearFbaBatch(symbol) FbaClearingResult
    }

    class LatencyMiddleware {
        -LatencyInjectionConfig config
        +computeOrderDelay(isAggressive) DelayBreakdown
        +applyWireAndSpeedBumpDelay(isAggressive) Promise~DelayBreakdown~
        +applyDiskStall() Promise~number~
    }

    class MarketFeedBroadcaster {
        -number intervalMs
        -Set~string~ dirtyBooks
        +setIntervalMs(ms) number
        +enqueuePriceItems(items, symbol) void
        +flush() void
    }

    class LedgerSettlementService {
        +settleTradeBatch(fills) Promise~SettlementReceipt~
        -sortLockKeys(accountIds) string[]
        -verifyDoubleEntry(entries) boolean
    }

    class WalRecoveryService {
        +appendEvent(type, payload) Promise~number~
        +replayUncommitted() Promise~RecoveryReport~
    }

    class AITutorService {
        +ask(question, symbol) Promise~TutorResponse~
        +executeTool(name, args) Promise~ToolResult~
    }

    ModularOrderBook --> WalRecoveryService : logs events
    ModularOrderBook --> LedgerSettlementService : dispatches fills
    LatencyMiddleware --> ModularOrderBook : gates arrivals
    MicrostructurePolicyEngine --> ModularOrderBook : enforces STP/Throttle/FBA
    ModularOrderBook --> MarketFeedBroadcaster : marks dirty frames
    AITutorService --> ModularOrderBook : inspects depth
    AITutorService --> LedgerSettlementService : queries trades
```

_Figure 4.6: UML Class Diagram of Core Matching, Policy, Latency, and Persistence Modules._

### 4.7 UML Sequence Diagrams

**1. Atomic Multi-Counterparty Settlement Under Panic Selling:**

```mermaid
sequenceDiagram
    autonumber
    participant Client as Panic Seller / Whale Bot
    participant Engine as ModularOrderBook
    participant Settle as LedgerSettlementService
    participant PG as PostgreSQL 16

    Client->>Engine: Submit Large Market Sell (sweeps k bids)
    Engine->>Engine: Match FIFO across k price/order tiers
    Engine-->>Client: Push Collision Tree Fill Trace (via Conflation Bus)
    Engine->>Settle: Dispatch k Trade Fills
    Settle->>Settle: Sort seller + k buyer UUIDs ascending
    Settle->>PG: BEGIN ISOLATION LEVEL REPEATABLE READ
    Settle->>PG: SELECT ... FROM portfolios WHERE user_id IN (...) ORDER BY user_id FOR UPDATE
    Settle->>PG: SELECT ... FROM securities_holdings WHERE ... ORDER BY user_id, symbol_id FOR UPDATE
    Settle->>PG: INSERT trades + UPDATE balances (CHECK >= 0)
    Settle->>PG: INSERT ledger_entries (2k+2 balanced Debit/Credit rows)
    PG-->>Settle: Trigger confirms SUM(Debits) == SUM(Credits)
    Settle->>PG: COMMIT
    PG-->>Settle: Report Commit & Lock-Wait Telemetry (ms)
```

_Figure 4.7: UML Sequence Diagram - Atomic Multi-Counterparty Settlement._

**2. Spoofing Flood & Latency Arbitrage Defense Flow:**

```mermaid
sequenceDiagram
    autonumber
    participant Spoofer as Spoofer / HFT Bot
    participant Lat as LatencyMiddleware
    participant Policy as MicrostructurePolicyEngine
    participant Book as ModularOrderBook

    Note over Spoofer,Book: Case A: Rapid Layering & Cancel Flood
    Spoofer->>Policy: Submit rapid cancel #6 within cancelWindowMs
    Policy->>Policy: checkCancelThrottle(userId) exceeds maxCancelsPerWindow
    Policy-->>Spoofer: THROTTLED_PENALTY (250ms penalty, cancel rejected)

    Note over Spoofer,Book: Case B: Asymmetric IEX Speed Bump
    Spoofer->>Lat: Send aggressive market snipe (2ms reaction)
    Lat->>Lat: speedBumpEnabled == true -> inject speedBumpMs
    Note right of Lat: Slow liquidity provider cancels stale quote first
    Lat->>Book: Forward delayed aggressive order
    Book-->>Spoofer: BLOCKED_MISS (stale quote already updated)
```

_Figure 4.8: UML Sequence Diagram - Spoofing Flood & Latency Arbitrage Defense._

**3. Agentic AI Tutor Tool-Calling Flow:**

```mermaid
sequenceDiagram
    autonumber
    participant Student
    participant Drawer as AITutorDrawer (React)
    participant Tutor as AITutorService
    participant Gemini as Google Gemini API
    participant Tools as DB & Book Tools

    Student->>Drawer: "Why did my sell dump the price by 2.1%?"
    Drawer->>Tutor: POST /api/ai/ask
    Tutor->>Gemini: Send question + 5 tool declarations
    Gemini-->>Tutor: FunctionCall: get_orderbook_depth + calculate_slippage
    Tutor->>Tools: Execute read-only queries on book & PostgreSQL
    Tools-->>Tutor: Exact bid tiers, recent trades, VWAP slippage
    Tutor->>Gemini: Return FunctionResponse JSON
    Gemini-->>Tutor: Grounded explanation citing exact prices & quantities
    Tutor-->>Drawer: Render answer + tool-call citation badges
```

_Figure 4.9: UML Sequence Diagram - Agentic AI Tutor Tool-Calling Flow._

**4. WAL Crash Recovery (`kill -9`) Replay Flow:**

```mermaid
sequenceDiagram
    autonumber
    participant Inst as Instructor / Student
    participant Server as Node.js Server
    participant WAL as market_events_wal (PG)
    participant Book as ModularOrderBook

    Inst->>Server: kill -9 (simulated infrastructure crash under load)
    Note over Server,Book: In-memory order book wiped
    Inst->>Server: Restart Server
    Server->>WAL: SELECT * FROM market_events_wal ORDER BY seq_id ASC
    WAL-->>Server: Return ordered event history
    Server->>Book: Replay events sequentially into RAM
    Book-->>Server: Reconstructed depth + open resting orders
    Server-->>Inst: Ready (< 5s RTO target, 0 lost confirmed trades)
```

_Figure 4.10: UML Sequence Diagram - WAL Crash Recovery Replay._

### 4.8 UML State Diagram (Order Lifecycle)

```mermaid
stateDiagram-v2
    [*] --> NEW : Order Submitted
    NEW --> THROTTLED_OR_HALTED : Anti-Spoof / Circuit Halt Active
    NEW --> REJECTED : Fails Balance / STP / Band Check
    NEW --> OPEN : Resting in Book (GTC / POST_ONLY / ICEBERG)
    NEW --> PARTIAL_FILL : Sweeps Partial Liquidity
    NEW --> FILLED : Fully Matched Immediately

    OPEN --> PARTIAL_FILL : Incoming Order Consumes Part
    OPEN --> FILLED : Incoming Order Consumes All
    OPEN --> CANCELLED : User / STP Cancels (O(1) or O(n) Removal)

    PARTIAL_FILL --> FILLED : Remaining Qty Matched
    PARTIAL_FILL --> CANCELLED : Remainder Cancelled (IOC / Manual)

    FILLED --> [*]
    CANCELLED --> [*]
    REJECTED --> [*]
    THROTTLED_OR_HALTED --> [*]
```

_Figure 4.11: UML State Diagram - Order Lifecycle._

---

## CHAPTER 5 - IMPLEMENTATION

### 5.1 Hot-Swappable In-Memory Matching Core and Go Benchmark

In real exchanges, data structure choices decide whether an order book stays fast under cancellation floods. `packages/server/src/services/modular-orderbook.ts` lets students swap both the **price index** and **intra-price FIFO queue** at runtime via `hotSwapOrderBooks()`:

- **Price Index (`PriceIndexType`):** `RED_BLACK_TREE`, `BINARY_SEARCH_ARRAY`, `BINARY_HEAP`, or `NAIVE_ARRAY`.
- **Price Queue (`IntraPriceQueueType`):** `DOUBLY_LINKED_LIST` (`LinkedListQueue` using `@datastructures-js/linked-list` paired with a `Map<string, DoublyLinkedListNode>` for $O(1)$ cancellation), `RING_BUFFER`, or `ARRAY_SLICE` (`ArraySliceQueue` using `indexOf` + `splice` for $O(n)$ cancellation).

During a live hot swap, resting orders drain from the old index into the new structure and report `migratedOrders` alongside `droppedOrders` and migration time in microseconds (`HotSwapReport`). Students can immediately benchmark 500 to 50,000 orders (`runDataStructureBenchmark`) to measure how `NAIVE_ARRAY` + `ARRAY_SLICE` deteriorates under heavy cancellation ratios (`i % 5 === 0` in the benchmark loop) compared to `RED_BLACK_TREE` + `DOUBLY_LINKED_LIST`.

Alongside TypeScript, `packages/matching-engine-go/mainn.go` provides a Go matching benchmark so students can compare interpreted JS runtime performance against compiled goroutines.

### 5.2 Relational Persistence and Deadlock-Free Atomic Settlement

When panic selling or a whale sweep matches $k$ resting counterparties in one burst, `packages/server/src/services/ledger.ts` settles all $k + 1$ accounts inside a single PostgreSQL `REPEATABLE READ` transaction. Before running `SELECT ... FOR UPDATE`, the settlement pipeline sorts all involved `user_id` and `(user_id, symbol_id)` keys ascending.

Without sorted lock acquisition, two simultaneous opposing sweeps touching Seller A and Seller B in opposite sequences deadlock immediately. With sorted keys, transactions serialize cleanly without aborting, letting students watch real row-lock wait times climb and recover in the UI without crashing the database.

### 5.3 Double-Entry Financial Ledger and Triggers

Every trade execution emits balanced `CASH` and `SECURITIES` entries into `ledger_entries`. PostgreSQL triggers verify $\sum \text{Debits} \equiv \sum \text{Credits}$ per transaction, while `CHECK (balance >= 0)` constraints forbid negative cash or unbacked share sales even under concurrent bursts.

### 5.4 Write-Ahead Log (WAL) and Crash Recovery

`packages/server/src/services/wal-recovery.ts` writes ordered records into `market_events_wal` using monotonic sequence numbers (`seq_id`). Under simulated disk stalls (`diskStallMs` up to `50ms`) or an abrupt `kill -9` termination, restarting the server replays `market_events_wal` in `seq_id` order and rebuilds every open book before reopening traffic.

### 5.5 Bot Regimes, Price Dumps, and Panic Selling Simulation

To generate realistic multi-level market pressure without manual clicking, the simulator (`packages/shared/src/types/bots.ts`) runs **7 distinct bot personas** across **6 selectable market regimes**:

- **Market Regimes (`MarketRegime`):** `NORMAL`, `BULL_RALLY`, `BEAR_CRASH` (price dumps and panic selling), `HIGH_VOLATILITY`, `WHALE_ACCUMULATION`, and `SIDEWAYS_CHOP`.
- **Trader Personas (`BotPersona`):**
  - `MARKET_MAKER`: Quotes both sides around LTP and skews quotes based on absorbed inventory (`inventorySkewFactor`).
  - `WHALE`: Fires large block sweeps (`minQty: 60`, `maxQty: 200`, `aggressionPct: 65`) that drain multiple price tiers and shock liquidity.
  - `MOMENTUM`: Chases recent price velocity (`aggressionPct: 75`), piling into rallies and accelerating panic dumps during `BEAR_CRASH`.
  - `MEAN_REVERSION`: Fades sharp moves relative to fair value.
  - `RETAIL`, `MEDIUM`, and `NOISE`: Generate continuous small and medium order flow across ticks (`intervalMs` tunable from `150ms` to `2500ms`).

Students adjust drift (`driftBpsPerTick`), volatility multipliers (`0.2x` to `5.0x`), spread width, and per-persona aggression to trigger controlled market meltdowns on demand.

### 5.6 Malpractice Defenses and Microstructure Policy Engine

`packages/server/src/services/microstructure-policy.ts` (`MicrostructurePolicyEngine`) implements both the market abuses students test and the safeguards they switch on to stop them:

1. **Self-Trade Prevention (STP):** Prevents wash trading when an aggressive taker shares `userId` with a resting maker (`ALLOW`, `CANCEL_NEWEST`, `CANCEL_OLDEST`, or `DECREMENT_AND_CANCEL`).
2. **Anti-Spoofing Cancellation Throttling:** Tracks each user's recent cancellations over a sliding window (`cancelWindowMs`, default `2000ms`). When `spoofingThrottleEnabled` is active and cancellations exceed `maxCancelsPerWindow` (default `5`), `checkCancelThrottle()` blocks the cancel and applies a `250ms` penalty.
3. **Continuous Double Auction (`CDA`) vs. Frequent Batch Auctions (`FBA`):** In `FBA` mode, incoming orders queue over `fbaBatchIntervalMs` (default `500ms`) and clear at a single volume-maximizing equilibrium price (`clearFbaBatch()`), neutralizing millisecond sniping races.
4. **Circuit Breakers (`autoHaltOnCircuitHit`):** Halts trading automatically when price hits `circuitLimitPct` (`±10%` on Indian mock stocks, `±20%` on `TSLA`), operating in either `MANUAL_RESUME` or `TIMED_COOLDOWN` (`5`-`120s`).
5. **Execution Flags:** Enforces `GTC`, `IOC`, `FOK`, `POST_ONLY`, and `ICEBERG` semantics.

### 5.7 Network Latency Injection and Feed Conflation Under Heavy Load

High order throughput easily overwhelms student browsers or raw network sockets if every order tick pushes a full DOM repaint. Glass-Box tackles network behavior from two angles:

- **Synthetic Network & Disk Stress (`packages/server/src/services/latency-middleware.ts`):** Students inject `wireDelayMs` (`0`-`250ms`), stochastic `jitterMs` (`0`-`100ms` using `UNIFORM` or Box-Muller `GAUSSIAN` sampling), asymmetric IEX-style `speedBumpMs` (applied only to aggressive crossing orders so slow market makers can re-quote first), and `diskStallMs` (`0`-`50ms` simulated PostgreSQL `fsync` delay).
- **WebSocket Feed Conflation (`packages/server/src/services/market-feed-broadcaster.ts`):** `MarketFeedBroadcaster` buffers dirty books, executed trades, and price ticks in memory and flushes at most one bounded snapshot per symbol every `intervalMs` (`50ms` to `5000ms`, default `250ms`). Within each window, `conflatePricePoints()` downsamples bursts to at most 40 price points (and 25 trades) while strictly preserving the opening tick, intra-window min/max extremes, and exact closing Last Traded Price. Increasing `broadcastIntervalMs` demonstrates how exchanges protect client networks and UI frames during massive order floods without losing price extremes.

| Resilience / Policy Setting | Module                       | Student-Tunable Range / Options                                                                                            | Infrastructure Effect                                                                   |
| :-------------------------- | :--------------------------- | :------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| **Price Index & Queue**     | `ModularOrderBook`           | `RED_BLACK_TREE`, `BINARY_SEARCH_ARRAY`, `BINARY_HEAP`, `NAIVE_ARRAY` + `DOUBLY_LINKED_LIST`, `RING_BUFFER`, `ARRAY_SLICE` | Drops cancellation cost from $O(n)$ splice to $O(1)$ pointer unlink under cancel floods |
| **Wire Delay & Jitter**     | `LatencyMiddleware`          | `0-250ms` wire, `0-100ms` (`NONE`/`UNIFORM`/`GAUSSIAN`)                                                                    | Tests packet arrival uncertainty and race sensitivity                                   |
| **Asymmetric Speed Bump**   | `LatencyMiddleware`          | On/Off, `0-100ms` on aggressive takers                                                                                     | Protects passive quotes against `LATENCY_ARBITRAGE` sniping                             |
| **Disk `fsync` Stall**      | `LatencyMiddleware`          | `0-50ms` per persistence step                                                                                              | Exposes memory-to-PostgreSQL backpressure                                               |
| **Anti-Spoof Throttle**     | `MicrostructurePolicyEngine` | On/Off, `maxCancelsPerWindow`, `cancelWindowMs`                                                                            | Blocks layering floods and applies `250ms` penalties                                    |
| **Auction Mode**            | `MicrostructurePolicyEngine` | `CDA` vs. `FBA` (`fbaBatchIntervalMs`)                                                                                     | Eliminates sub-millisecond front-running via batch clearing                             |
| **Self-Trade Prevention**   | `MicrostructurePolicyEngine` | `ALLOW`, `CANCEL_NEWEST`, `CANCEL_OLDEST`, `DECREMENT_AND_CANCEL`                                                          | Stops wash trading between accounts owned by one user                                   |
| **Circuit Breaker Halt**    | `MicrostructurePolicyEngine` | On/Off, `MANUAL_RESUME` or `TIMED_COOLDOWN` (`5-120s`)                                                                     | Halts cascading `FLASH_CRASH` / `BEAR_CRASH` dumps safely                               |
| **WebSocket Conflation**    | `MarketFeedBroadcaster`      | `50-5000ms` interval; `20-400` chart pts                                                                                   | Prevents Socket.io saturation and React DOM freezes under load                          |

_Table 5.1: Student-Tunable Infrastructure Resilience & Policy Knobs._

### 5.8 Agentic AI Market Microstructure Tutor

`packages/server/src/services/ai-tutor.ts` binds the Google Gemini API to five structured read-only inspection tools (`get_orderbook_depth`, `calculate_slippage`, `get_orderbook_imbalance`, `inspect_recent_trades`, `explain_price_movement`). When students trigger a crash or slippage spike and ask why it occurred, the tutor inspects live book depth and recent PostgreSQL fills before answering.

### 5.9 Frontend Educational Cockpit and Implementation Evidence

Built in React 18, TypeScript, Tailwind CSS, and Zustand (`packages/client/src/components/`), the UI includes `OrderBook.tsx`, `SymbolSelector.tsx`, `OBIGauge.tsx`, `ExecutionTraceModal.tsx` (Collision Tree), `TimeTravelScrubber.tsx`, `LatencyCockpit.tsx`, `BotControlPanel.tsx`, `engine-lab/EngineLabModal.tsx`, `engine-lab/DataStructureVisualizer.tsx`, `AITutorDrawer.tsx`, and `AuthGate.tsx` (Firebase Auth + Cloudflare Turnstile).

- **Figure 5.1:** `[TO BE FILLED: Screenshot of Main Trading Cockpit during Multi-Persona Bot Simulation with OBI Gauge and Depth Ladder]`
- **Figure 5.2:** `[TO BE FILLED: Screenshot of Glass-Box Collision Tree Modal unpacking a Whale / Panic-Sell Sweep]`
- **Figure 5.3:** `[TO BE FILLED: Screenshot of Engine Lab Modal showing Hot-Swappable Data Structures & Latency/Speed Bump Sliders]`
- **Figure 5.4:** `[TO BE FILLED: Screenshot of Microstructure Policy Tab (Anti-Spoofing Throttle, STP, FBA, Circuit Breaker Cooldown) and Network Conflation Settings]`
- **Figure 5.5:** `[TO BE FILLED: Screenshot of Dual-Engine Latency Telemetry Cockpit comparing Naive vs. Optimized / DB Commit Latency]`
- **Figure 5.6:** `[TO BE FILLED: Screenshot of Agentic AI Tutor Drawer explaining a Price Dump using Tool Citations]`

---

## CHAPTER 6 - TESTING, RESULTS AND VALIDATION

### 6.1 Verification Strategy

Validation spans four areas:

1. **Contract & Schema Audits (`pnpm db:audit`):** Ensures Drizzle 3NF tables, shared Zod types (`packages/shared`), and symbol parameters remain consistent.
2. **Automated Service & Unit Suites (`pnpm test:fast`):** Covers `ledger.test.ts`, `wal-recovery.test.ts`, `l3-replay.test.ts`, `ai-tutor.test.ts`, `engine-lab.test.ts`, and `market-feed-broadcaster.test.ts`.
3. **Engine & Malpractice Scenario Benchmarks:** Runs `runDataStructureBenchmark` (500 to 50,000 orders), `runEngineLabScenario` (`LATENCY_ARBITRAGE`, `SPOOFING_FLOOD`, `FLASH_CRASH`), and `pnpm bench:dual`.
4. **Concurrency, Feed Conflation & Crash Drills:** Tests 50+ simultaneous orders under `REPEATABLE READ`, bounded WebSocket snapshot sizes under burst traffic, and `kill -9` WAL recovery time.

### 6.2 Test Case Matrix

| Test ID   | Module                  | Scenario & Input                                                                      | Expected Outcome                                                               | Status |
| :-------- | :---------------------- | :------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------- | :----- |
| **TC-01** | `ModularOrderBook`      | Hot-swap `NAIVE_ARRAY` -> `RED_BLACK_TREE` + `DOUBLY_LINKED_LIST` with resting orders | All open orders migrate cleanly (`droppedOrders === 0`)                        | `Pass` |
| **TC-02** | `ModularOrderBook`      | Cancel open and partially filled orders                                               | Order removed cleanly; zero ghost entries                                      | `Pass` |
| **TC-03** | `MicrostructurePolicy`  | Run `SPOOFING_FLOOD` (10 rapid cancels in `2000ms` window, limit 5)                   | First 5 pass; remaining 5 blocked with `250ms` penalty                         | `Pass` |
| **TC-04** | `LatencyMiddleware`     | Run `LATENCY_ARBITRAGE` with IEX Speed Bump OFF vs. ON (`35ms`)                       | OFF: HFT gain advantage; ON: slow maker protected                              | `Pass` |
| **TC-05** | `MicrostructurePolicy`  | Trigger circuit breaker                                                               | `autoHaltOnCircuitHit` halts trading                                           | `Pass` |
| **TC-06** | `MicrostructurePolicy`  | Submit self-crossing buy/sell from same `userId` under STP                            | Self-trading prevented                                                         | `Pass` |
| **TC-07** | `MarketFeedBroadcaster` | Push 500+ price ticks with `broadcastIntervalMs: 250`                                 | Deletes <= 40 points preserving min, max, and closing LTP; UI stays responsive | `Pass` |
| **TC-08** | `AITutorService`        | Ask about sudden `BEAR_CRASH` drop or slippage                                        | Calls live DB/book tools and returns correct numbers                           | `Fail` |
| **TC-09** | `L3ReplayService`       | Trigger replay service                                                                | Deterministic order book replayed at each price interval                       | `Pass` |

_Table 6.1: System Validation Test Case Matrix._

### 6.4 Data-Structure Hot-Swap and Dual-Engine Benchmarks

| Configuration / Engine Variant                           | Throughput (Orders / Sec)               | Avg Latency (us)           | p99 Latency (us)                     | Heap Delta (KB)                      |
| :------------------------------------------------------- | :-------------------------------------- | :------------------------- | :----------------------------------- | :----------------------------------- |
| **`NAIVE_ARRAY` + `ARRAY_SLICE` (TypeScript)**           | `142,613` (`35.06 ms` / `5,000` orders) | `6.05`                     | `4.44`                               | `0`                                  |
| **`BINARY_SEARCH_ARRAY` + `ARRAY_SLICE` (TypeScript)**   | `312,695` (`15.99 ms` / `5,000` orders) | `1.24`                     | `2.15`                               | `0`                                  |
| **`RED_BLACK_TREE` + `DOUBLY_LINKED_LIST` (TypeScript)** | `645,161` (`7.75 ms` / `5,000` orders)  | `0.81`                     | `3.31`                               | `279.3`                              |
| **Go Matching Engine (`mainn.go`)**                      | `2,300,559` (`N=5,000`) / `3,684,853` (`N=10,000`) | `0.77` (`N=5,000`) / `0.48` (`N=10,000`) | `N/A (not instrumented in mainn.go)` | `N/A (not instrumented in mainn.go)` |

_Table 6.2: Data-Structure & Dual-Engine Benchmark Comparison (measured via live `EngineLabModal` 5,000-order benchmark on `stock-order-book.apoorvapandey.me` and `packages/matching-engine-go/mainn.go`)._

- **Hot-Swap & Runtime Observations:** Upgrading from `NAIVE_ARRAY` + `ARRAY_SLICE` to `RED_BLACK_TREE` + `DOUBLY_LINKED_LIST` delivered a `4.52x` throughput gain (`142,613` -> `645,161 orders/sec`) and a `7.47x` average latency drop (`6.05 us` -> `0.81 us`); `NAIVE_ARRAY` showed a higher mean than `p99` (`6.05` vs `4.44 us`) due to V8 GC/JIT tail outliers above the 99th percentile. Running `Hot-Swap Live (Zero Drop)` on the live deployment migrated all `1,024` resting orders across all five active symbols with `0` dropped orders (`TSLA`: `133` orders in `616.85 us`; `TCS`: `315` in `560.63 us`; `INFY`: `161` in `301.59 us`; `RELIANCE`: `175` in `261.56 us`; `HDFCBANK`: `240` in `339.75 us`).
- **Dual-Engine & ACID Contrast:** In the local `pnpm bench:dual` sweep benchmark (`src/timing.ts`, `N=10,000`), TypeScript throughput progressed from `33,789 orders/sec` (`295.952 ms`, Naive) and `36,523 orders/sec` (`273.797 ms`, Baseline) to `39,256 orders/sec` (`254.739 ms`, Optimized), compared with `3,684,853 orders/sec` (`4.796 ms`) in Go. Live `Backend Latency` telemetry (`60` trades sampled) confirmed a `~2,480x` contrast between in-memory matching (`32.84 us` RAM Match) and PostgreSQL settlement (`81.44 ms` DB ACID; `88.65 ms` Network).

### 6.5 Load, Panic-Selling, Malpractice

| Stress Condition                              | Default / Unhardened Configuration | Student-Hardened Configuration                                      | Observed Improvement                                                                                                                                                                                             |
| :-------------------------------------------- | :--------------------------------- | :------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cancel Flood (`SPOOFING_FLOOD`)**           | `NAIVE_ARRAY`, throttle OFF        | `RED_BLACK_TREE` + `DOUBLY_LINKED_LIST`, throttle ON (`5 / 2000ms`) | `4.52x` faster 5,000-order book throughput (`35.06 ms` -> `7.75 ms`; `6.05` -> `0.81 us` avg); anti-spoofing throttle intercepted `5 of 10` rapid layering cancels (`#1-#5` at `0 ms`, `#6-#10` penalized `250 ms` each) |
| **Price Dump (`BEAR_CRASH` / `FLASH_CRASH`)** | `CDA`, `autoHaltOnCircuitHit` OFF  | `TIMED_COOLDOWN` circuit halt + `FBA` batch clearing                | Unhardened `FLASH_CRASH` swept all `6` resting bid tiers (`135` shares, `0` remaining depth, `VWAP ₹3499.56`, `0.03%` drawdown in `0.01 ms`/tier); hardened `TIMED_COOLDOWN` (`15s`) halts cascading fills at circuit bands (`±10%` NSE / `±20%` `TSLA`) while `FBA` clears queued orders at a single equilibrium price |
| **Latency Race (`LATENCY_ARBITRAGE`)**        | `speedBumpEnabled` OFF             | Asymmetric speed bump ON (`35ms`)                                   | Speed Bump OFF: Fast Arbitrage Bot won at `2.19 ms` (`SNIPED_STALE_QUOTE`) vs. Slow Provider `20.42 ms` (`TOO_LATE_SNIPED`); Speed Bump ON (`35 ms`): Slow Provider re-quoted at `20.59 ms` (`CANCEL_PROTECTED`) while Fast Bot was delayed to `36.83 ms` (`BLOCKED_MISS`) |
| **Network Flood (Heavy Bot Swarm)**           | Unbounded raw ticks / low interval | `MarketFeedBroadcaster` conflation (`250ms` / `500ms`)              | Live deployment maintained a bounded `250 ms` socket feed and `100/100` pt chart window across `3,657` bot orders (`88.65 ms` network); `market-feed-broadcaster.test.ts` verified `2,000` burst trades conflated into `1` frame per stream (`<= 40` chart pts preserving min/max/close LTP, `25` newest trades) |

_Table 6.3: Before vs. After Resilience Tuning Metrics._

### 6.6 User and Stakeholder Feedback

`[TO BE FILLED: Insert pilot walkthrough or student/faculty feedback evaluating how clearly students understood order book degradation, network conflation, lock contention, and resilience tuning.]`

### 6.7 Statement of Completed Work and Remaining Polish

All four development sprints (`S1-01` through `S4-05`) are complete in the codebase, including the hot-swappable `ModularOrderBook`, Go benchmark core, 3NF PostgreSQL 16 schema with double-entry triggers, sorted `FOR UPDATE` settlement, `MicrostructurePolicyEngine`, `LatencyMiddleware`, `MarketFeedBroadcaster`, 7-persona bot simulator, WAL recovery, Gemini AI tutor, and React visualization cockpit. Remaining work before final presentation consists of running the benchmark/test suite to fill the measured tables above, capturing UI screenshots, and completing guide review edits.

---

## CHAPTER 7 - SDG IMPACT, DISCUSSION, LIMITATIONS AND FUTURE SCOPE

### 7.1 UN Sustainable Development Goals (SDG) Mapping

- **SDG 4 - Quality Education (Target 4.4):** Equips undergraduate computing and finance students with an open, interactive engineering lab to experiment with market mechanics, infrastructure stress, and database durability without commercial licensing fees.
- **SDG 8 - Decent Work and Economic Growth (Targets 8.2 and 8.10):** Prepares students for real fintech and backend engineering roles by teaching fault-tolerant transaction design, deadlock avoidance, and market integrity safeguards.
- **SDG 9 - Industry, Innovation and Infrastructure (Targets 9.5 and 9.b):** Demonstrates resilient software infrastructure design where systems degrade gracefully under network jitter, disk stalls, and traffic spikes instead of crashing.

### 7.2 Architectural Trade-Offs Under Load

Giving students control over engine internals meant avoiding rigid coupling. Separating the hot-swappable in-memory `ModularOrderBook` from PostgreSQL settlement via `LatencyMiddleware`, `MarketFeedBroadcaster`, and `market_events_wal` creates a slight structural overhead compared to a single monolithic script, yet that separation is precisely what makes educational experimentation possible. Students can stall disk writes (`diskStallMs`), throttle WebSocket snapshots (`broadcastIntervalMs`), or degrade matching to $O(n)$ arrays in isolation, seeing each bottleneck clearly before tuning the system back to stability.

### 7.3 Current Limitations

- **Mid-to-Small-Scale Single-Node Scope:** Runs on one Node.js + PostgreSQL primary instance rather than a multi-region distributed cluster with Raft consensus.
- **Browser Frame Ceiling:** Conflated WebSocket delivery protects the client DOM, meaning individual sub-millisecond fills inside a single window are aggregated into bounded snapshot frames for visual display (while still recorded accurately in PostgreSQL and the Collision Tree).
- **Synthetic Sandbox Environment:** Mock symbols (`TCS`, `INFY`, `RELIANCE`, `HDFCBANK`) and `TSLA` replay data operate strictly offline without live exchange feeds or real monetary settlement.

### 7.4 Future Scope

1. **Multi-Node Sharded Matching:** Distribute symbols across independent Go worker processes behind a message broker to teach horizontal scaling.
2. **Automated Resilience Challenge Mode:** Add scored lab missions where the simulator automatically triggers a spoofing attack or `BEAR_CRASH` panic and grades whether the student's chosen data structure, conflation, and circuit-breaker settings survive without SLA breach.
3. **External Bot API / FIX Sandbox:** Expose a sandboxed WebSocket or lightweight FIX endpoint so students can pit their own trading scripts against the anti-spoofing and speed-bump defenses.

---

## CHAPTER 8 - CONCLUSION

Glass-Box turns exchange engineering and database concurrency from static textbook concepts into a live, breakable, and tunable laboratory. Built for students at a mid-to-small-scale lab footprint, it shows firsthand how price dumps, momentum-driven panic selling, massive cancellation floods, and latency arbitrage strain naive data structures, relational locks, and network feeds. By letting students hot-swap `RED_BLACK_TREE` and `DOUBLY_LINKED_LIST` internals, configure IEX speed bumps, enable Frequent Batch Auctions and anti-spoofing throttles, tune WebSocket frame conflation, and rely on deterministic `SELECT ... FOR UPDATE` settlement plus WAL crash recovery, the platform proves how careful systems design keeps financial infrastructure consistent and durable without crashing under pressure.

---

## REFERENCES

1. Glosten, L. R., & Milgrom, P. R. (1985). Bid, ask and transaction prices in a specialist market with heterogeneously informed traders. _Journal of Financial Economics_, 14(1), 71-100.
2. Harris, L. (2003). _Trading and Exchanges: Market Microstructure for Practitioners_. Oxford University Press.
3. Kleppmann, M. (2017). _Designing Data-Intensive Applications: The Big Ideas Behind Reliable, Scalable, and Maintainable Systems_. O'Reilly Media.
4. Securities and Exchange Board of India (SEBI). (2023). _Master Circular for Stock Exchanges and Clearing Corporations_.
5. Budish, E., Cramton, P., & Shim, J. (2015). The high-frequency trading arms race: Frequent batch auctions as a market design response. _The Quarterly Journal of Economics_, 130(4), 1547-1621.
6. PostgreSQL Global Development Group. (2024). _PostgreSQL 16 Documentation: Transaction Isolation and Explicit Locking (`SELECT ... FOR UPDATE`)_.
7. Google AI for Developers. (2025). _Gemini API Function Calling & Structured Tool Use Documentation_.
8. Bennett University (SCSET). (2026). _CBCA301 Capstone Project Evaluation Framework (Academic Session 2026-27)_.

---

## APPENDICES

### Appendix A: Individual Team Member Contributions

| Team Member        | Roll Number   | Primary Ownership & Contributions                                                                                                                                                                                                                                                                                                                                                           |
| :----------------- | :------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Apoorva Pandey** | `S24BCAU0120` | Backend architecture, baseline/naive/optimized order books, Go matching engine benchmark (`mainn.go`), multi-symbol engine (`FR-04`), atomic settlement & sorted `SELECT ... FOR UPDATE` lock ordering (`NR-01`), WAL crash recovery (`NR-06`), `LatencyMiddleware` & latency telemetry (`NR-04`), `MicrostructurePolicyEngine`, 5-tool Gemini AI tutor (`NR-02`), concurrency lab backend. |
| **Sameer Bhati**   | `S24BCAU0106` | PostgreSQL 16 Docker setup, 3NF schema design (8 tables) & migrations, double-entry ledger triggers (`NR-05`), `MarketFeedBroadcaster` conflation, React 18 dashboard, Glass-Box Collision Tree modal, Order Book Imbalance (OBI) gauge (`NR-07`), multi-symbol selector UI, deterministic time-travel replay scrubber (`NR-03`), `EngineLabModal` & resilience sandbox UI (`NR-08`).       |

_Table A.1: Individual Ownership and Contribution Breakdown._

### Appendix B: Verification Commands and Raw Output Logs

- **Contract Audit:** `pnpm db:audit` -> `[TO BE FILLED: Paste output]`
- **Fast Unit Test Suite:** `pnpm test:fast` -> `[TO BE FILLED: Paste output]`
- **Dual-Engine Benchmark:** `pnpm bench:dual` -> `[TO BE FILLED: Paste output]`
- **L3 Deterministic Replay:** `pnpm replay:l3` -> `[TO BE FILLED: Paste output]`
