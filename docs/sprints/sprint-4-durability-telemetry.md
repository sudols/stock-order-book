# 🛡️ Sprint 4: Durability, WAL Crash Recovery & Concurrency Laboratory

> **Sprint Status:** ✅ **COMPLETED (Weeks 10–12)**  
> **Primary Goal:** Prove zero-loss crash durability via automated PostgreSQL Write-Ahead Log (WAL) event replay, provide tick-by-tick time travel playback, and conduct live student concurrency benchmarks.  
> **Master Spec Reference:** [GLASS_BOX_PROJECT_SPECIFICATION.md#6-interactive-laboratory-scenarios--evaluation-plan](../GLASS_BOX_PROJECT_SPECIFICATION.md)

---

## 📋 Sprint Feature Cards

```
S4-01 [WAL Crash Recovery] ──► S4-02 [Time-Travel Replay]
            │
            ├─► S4-03 [Latency Telemetry Cockpit]
            │
            ├─► S4-04 [Concurrency Lab Scenarios]
            │
            └─► S4-05 [Engine Sandbox & Latency UI]
```

---

### Feature Card: [x] `S4-01` — Automated Write-Ahead Log (WAL) Crash Recovery (`NR-06`)
- **Status:** `[x] COMPLETED`
- **Owner:** Apoorva Pandey (`S24BCAU0120`)
- **Target Branch:** `feat/S4-01-wal-crash-recovery`
- **Prerequisites:** `S2-02`, `S2-05`
- **Scope & Implementation Details:**
  - [x] 1. Append-Only Persistence Stream:
    - Every order placement, execution match, and cancellation event is persisted to `market_events_wal` with a monotonic `sequence_no`.
  - [x] 2. Startup Recovery Routine:
    - On server process boot, check latest in-memory sequence vs. highest `sequence_no` in PostgreSQL.
    - Replay unapplied events sequentially back into RAM order book queues.
  - [x] 3. Crash Simulation Lab Endpoint:
    - `POST /api/test/simulate-crash`: Sends `SIGKILL` (`kill -9`) or terminates engine process during active order bursts.
    - On container/process reboot, verify automated recovery reconstructs 100% of the active queue state with 0 lost trades.
- **Files Involved:**
  - [x] Created: `packages/server/src/services/wal-recovery.ts`, `packages/server/src/services/wal-recovery.test.ts`, `packages/shared/src/types/wal.ts`
  - [x] Modified: `packages/server/src/index.ts`, `packages/server/src/matching-engine.ts`, `packages/shared/src/types.ts`, `packages/shared/src/index.ts`
- **Acceptance Criteria (Definition of Done):**
  - [x] Replaying 10,000 synthetic events restores exact book state and prices.
  - [x] Force killing the process mid-burst results in 0 lost trades and 0 balance discrepancy after reboot.

---

### Feature Card: [x] `S4-02` — Deterministic Time-Travel Replay ("Market Flight Recorder") (`NR-03`)
- **Status:** `[x] COMPLETED`
- **Owner:** Sameer Bhati (`S24BCAU0106`)
- **Target Branch:** `feat/S4-02-time-travel-replay`
- **Prerequisites:** `S4-01`
- **Scope & Implementation Details:**
  - [x] 1. Build Event Sourcing Replay API:
    - `GET /api/replay/events?symbol=INFY&fromSeq=100&toSeq=200`: Fetches sequential event stream.
  - [x] 2. Frontend Flight Recorder Scrubber:
    - Interactive scrubber timeline at the bottom of the dashboard.
    - Play, pause, step forward, step backward buttons.
    - Speed multipliers: $0.25\times$, $0.5\times$, $1.0\times$, $2.0\times$.
  - [x] 3. Visual Queue Depletion:
    - Watch resting orders get queued, partially eaten, or canceled in slow motion.
- **Files Involved:**
  - [x] Created: `packages/client/src/components/TimeTravelScrubber.tsx`, `packages/client/src/lib/wal-replay.ts`
  - [x] Modified: `packages/client/src/store.ts`, `packages/client/src/components/OrderBook.tsx`, `packages/client/src/App.tsx`, `packages/client/src/index.css`, `packages/server/src/index.ts`
- **Acceptance Criteria (Definition of Done):**
  - [x] Dragging the scrubber slider smoothly shifts the order book UI to the exact historical book state at that sequence number.
  - [x] Pausing live feed freezes live sockets and enters playback mode with an indicator banner.

---

### Feature Card: [x] `S4-03` — Dual-Engine Latency Telemetry Cockpit (`NR-04`)
- **Status:** `[x] COMPLETED`
- **Owner:** Apoorva Pandey (`S24BCAU0120`)
- **Target Branch:** `feat/S4-03-latency-telemetry`
- **Prerequisites:** `S2-05`
- **Scope & Implementation Details:**
  - [x] 1. High-Resolution Timers (`process.hrtime.bigint()`):
    - **Matching Engine Latency:** Nanoseconds spent in RAM queue matching ($\approx 1.8 - 2.5\,\mu\text{s}$).
    - **Database Settlement Latency:** Milliseconds spent committing PostgreSQL ACID transaction ($\approx 2.5 - 4.5\,\text{ms}$).
    - **Network Transport Latency:** WebSocket packet transit duration ($\approx 10 - 18\,\text{ms}$).
  - [x] 2. Live Cockpit Widget:
    - Real-time side-by-side bar chart / gauges contrasting microsecond in-memory matching vs. millisecond relational durability.
- **Files Involved:**
  - [x] Created: `packages/client/src/components/LatencyCockpit.tsx`
  - [x] Modified: `packages/server/src/matching-engine.ts`, `packages/shared/src/types.ts`, `packages/server/src/index.ts`, `packages/client/src/store.ts`, `packages/client/src/App.tsx`, `packages/server/src/matching-engine.test.ts`
- **Acceptance Criteria (Definition of Done):**
  - [x] Every trade broadcasts execution telemetry.
  - [x] UI telemetry widget displays live running averages of RAM vs. DB vs. Network latencies.

---

### Feature Card: [x] `S4-04` — Concurrency & Lock Contention Student Lab (`NR-08`)
- **Status:** `[x] COMPLETED`
- **Owner:** Apoorva Pandey (`S24BCAU0120`) / Sameer Bhati (`S24BCAU0106`)
- **Target Branch:** `feat/S4-04-concurrency-lab`
- **Prerequisites:** `S2-05`
- **Scope & Implementation Details:**
  - [x] 1. Automated Concurrency Benchmark Runner:
    - Script that spawns 50 parallel asynchronous clients submitting simultaneous market buy orders targeting the exact same resting ask order.
  - [x] 2. Isolation Level Experimentation:
    - Toggle between `READ COMMITTED`, `REPEATABLE READ`, and `SERIALIZABLE`.
    - Measure and report:
      - Row lock wait time.
      - Serialization failure / rollback rate.
      - Effective throughput (commits/sec).
  - [x] 3. Pre-configured student laboratory exercises with step-by-step PDF/Markdown lab guides.
- **Files Involved:**
  - [x] Created: `packages/server/src/scripts/concurrency-lab.ts`, `packages/server/src/scripts/concurrency-lab.test.ts`, `docs/labs/concurrency-lab.md`
  - [x] Modified: `package.json`, `packages/server/package.json`
- **Acceptance Criteria (Definition of Done):**
  - [x] Running the script demonstrates measurable serialization anomalies under `READ COMMITTED` and zero anomalies with retries under `REPEATABLE READ`.
  - [x] Lab results exportable as a clean benchmark report for academic submission.

---

### Feature Card: [x] `S4-05` — Engine Modifiability, Latency Injection & Microstructure Sandbox UI (`NR-08` UI)
- **Status:** `[x] COMPLETED`
- **Owner:** Sameer Bhati (`S24BCAU0106`) / Apoorva Pandey (`S24BCAU0120`)
- **Target Branch:** `feat/S4-05-engine-sandbox-ui`
- **Prerequisites:** `S1-02`, `S2-04`, `S4-03`
- **Scope & Implementation Details:**
  - [x] 1. Modular Data Structure Composer:
    - Independent configuration of Price Level Index (Red-Black Tree, Binary Search Array, Min/Max Binary Heap, Naive Array) and Intra-Price Queue (Doubly-Linked List, Ring Buffer, Array Slice).
    - Live state migration preserving price-time FIFO queue rank.
    - Visual architecture inspector rendering tree/queue schematics with Big-O complexity tables.
  - [x] 2. Synthetic Latency & Wire Delay Laboratory:
    - Configurable network wire latency slider (0ms to 250ms).
    - Gaussian/uniform stochastic jitter simulating out-of-order packet arrival.
    - Asymmetric IEX-style "Speed Bump" (350µs / 10ms delay on aggressive market orders).
    - Simulated disk I/O commit stall (5ms to 50ms fsync delay).
  - [x] 3. Fine-Grained Institutional Microstructure Rules ("Small Engine Things"):
    - Self-Trade Prevention (STP) policies: `CANCEL_NEWEST`, `CANCEL_OLDEST`, `DECREMENT_AND_CANCEL`, `ALLOW`.
    - Auction Modes: Continuous Double Auction (CDA) vs Frequent Batch Auction (FBA / discrete time equilibrium clearing).
    - Advanced Execution Flags: `IOC` (Immediate-Or-Cancel), `FOK` (Fill-Or-Kill), `POST_ONLY` (Maker-Only), and `Iceberg Orders` (hidden liquidity reserve).
    - Cancellation throttling and anti-spoofing penalties.
  - [x] 4. Market Parameters & Traffic Generator:
    - Sliders for tick size (₹0.01 to ₹5.00), lot sizes, and circuit breaker bands.
    - Interactive laboratory scenarios: "Latency Arbitrage Race" (Fast Bot vs Slow Trader), "Spoofing / Cancel Flood", and "Flash Crash Sweeps".
- **Files Involved:**
  - [x] Created: `packages/shared/src/types/engine-lab.ts`, `packages/server/src/services/latency-middleware.ts`, `packages/server/src/services/modular-orderbook.ts`, `packages/server/src/services/microstructure-policy.ts`, `packages/server/src/routers/engine-lab.ts`, `packages/server/src/services/engine-lab.test.ts`, `packages/client/src/components/engine-lab/EngineLabModal.tsx`, `packages/client/src/components/engine-lab/DataStructureVisualizer.tsx`
  - [x] Modified: `packages/shared/src/types.ts`, `packages/shared/src/index.ts`, `packages/server/src/matching-engine.ts`, `packages/server/src/routers/app.ts`, `packages/client/src/App.tsx`, `packages/client/src/store.ts`, `packages/client/src/components/OrderBook.tsx`, `packages/client/src/components/TradeForm.tsx`
- **Acceptance Criteria (Definition of Done):**
  - [x] Can hot-swap price index between Red-Black Tree, Binary Search Array, and Naive Array with zero dropped resting orders.
  - [x] Injecting 100ms wire delay visibly delays order execution receipt by 100ms in the UI.
  - [x] Enabling IEX Speed Bump prevents fast bot from front-running slow trader in the Latency Arbitrage lab.
  - [x] Self-Trade Prevention correctly blocks wash trades under `CANCEL_NEWEST` and `CANCEL_OLDEST`.
  - [x] Changing tick size instantly clusters the active order book depth ladder into updated tick increments.

