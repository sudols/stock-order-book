# 🧪 DBMS Student Lab Guide: Concurrency, Row-Lock Contention & Isolation Levels (`S4-04`)

> **Course:** Database Management Systems (DBMS) — SCSET, Bennett University  
> **System Under Test:** Glass-Box Market Microstructure & ACID Settlement Simulator  
> **Prerequisites:** Local PostgreSQL 16 running (`pnpm db:up && pnpm db:reset`)

---

## 1. Learning Objectives

By completing this laboratory exercise, you will:
1. Observe **Lost Updates** and **Overselling (Write Skew / Stale Read Anomalies)** under PostgreSQL's default `READ COMMITTED` isolation level when 50 concurrent buyers target a single resting limit ask order.
2. Measure how pessimistic row-level locking (`SELECT ... FOR UPDATE`) combined with `REPEATABLE READ` isolation triggers PostgreSQL MVCC serialization errors (`SQLSTATE 40001`) and how deterministic retry loops (`withRepeatableReadRetry`) resolve them with **zero anomalies**.
3. Contrast throughput ($\text{commits/sec}$), **row lock wait latency**, and **serialization rollback rates** across `READ COMMITTED`, `REPEATABLE READ`, and `SERIALIZABLE`.

---

## 2. Experiment Setup: The 50-Client Contention Storm

Consider a single resting `SELL` limit order in `orders` for `INFY`:
- **Price:** ₹1,500.00
- **Available Resting Quantity:** `10` shares

Simultaneously, **50 parallel asynchronous clients** submit `MARKET BUY` orders for `1` share each (`50` shares total demand chasing `10` shares of supply).

- **Expected Financial Invariant:** Exactly **10** trades must commit, `remaining_quantity` must reach `0`, **40** buyers must be cleanly rejected, and `oversellCount + lostUpdateDrift === 0`.

---

## 3. Step-by-Step Lab Procedure

### Step 1: Ensure PostgreSQL 16 is Running
```bash
pnpm db:up
pnpm db:reset
```

### Step 2: Run the Automated 3-Tier Isolation Benchmark
Execute the full comparison across all three isolation levels:
```bash
pnpm lab:concurrency
```

### Step 3: Run Individual Isolation Experiments
Test each isolation level independently to inspect detailed timings:
```bash
# 1. READ COMMITTED (exposes lost updates & oversells)
pnpm --filter @orderbook/server lab:concurrency -- --isolation read_committed --clients 50

# 2. REPEATABLE READ (pessimistic FOR UPDATE + 40001 exponential backoff retries)
pnpm --filter @orderbook/server lab:concurrency -- --isolation repeatable_read --clients 50

# 3. SERIALIZABLE (strict serializability predicate locking)
pnpm --filter @orderbook/server lab:concurrency -- --isolation serializable --clients 50
```

### Step 4: Export Academic Benchmark Report
Export a clean Markdown or JSON report for lab submission:
```bash
# Export Markdown report
pnpm --filter @orderbook/server lab:concurrency -- --format markdown --out ../../docs/labs/concurrency-report.md

# Export JSON telemetry
pnpm --filter @orderbook/server lab:concurrency -- --format json --out ../../docs/labs/concurrency-report.json
```

---

## 4. Student Observation & Analysis Worksheet

Record your observed metrics from the benchmark output in the table below:

| Isolation Level | Committed Trades | Oversell + Drift Anomalies | `40001` Rollbacks | Rollback Rate (%) | Avg Lock Wait (ms) | Throughput (tx/sec) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `READ COMMITTED` | | | | | | |
| `REPEATABLE READ` | | | | | | |
| `SERIALIZABLE` | | | | | | |

### Viva / Reflection Questions
1. **Why did `READ COMMITTED` report `0` serialization errors (`40001`) yet fail the inventory conservation invariant?**
   *(Hint: In `READ COMMITTED`, each statement sees the latest committed snapshot at statement start without aborting on concurrent writes to previously read rows.)*
2. **Why does PostgreSQL throw `SQLSTATE 40001: could not serialize access due to concurrent update` when `SELECT ... FOR UPDATE` is used inside `REPEATABLE READ`?**
   *(Hint: Once the lock holder commits a modification to the locked row, the waiting `REPEATABLE READ` transaction cannot proceed using its older transaction-start snapshot.)*
3. **Why must `portfolios` and `securities_holdings` locks always be acquired in deterministic sorted order (`buyerUuid < sellerUuid`)?**
   *(Hint: Coffman's circular-wait condition for deadlocks.)*
