# 🤖 AGENTS.md — Project Governance & 2026 AI-First Operational Blueprint

> **CRITICAL**: This repository is engineered for a **multi-chat parallel workflow** where discrete DBMS, matching engine, and AI features are built across parallel, separate agent sessions.
> 
> **Any AI assistant starting a new session MUST read this file first.**

---

## 📌 1. Project Overview & Master Documents

- **Project Title:** Glass-Box: Interactive Multi-Symbol Market Microstructure & ACID Transaction Simulator with Agentic AI
- **Context:** BCA Major Project for Database Management Systems (DBMS), SCSET, Bennett University
- **Team:** Apoorva Pandey (`S24BCAU0120`) & Sameer Bhati (`S24BCAU0106`)
- **Master Blueprint:** [`docs/GLASS_BOX_PROJECT_SPECIFICATION.md`](docs/GLASS_BOX_PROJECT_SPECIFICATION.md) (or root [`capstone.md`](capstone.md))
- **Master Roadmap & Status:** [`docs/ROADMAP.md`](docs/ROADMAP.md)

### Absolute Architectural Invariants (Non-Negotiables)

1. **ACID Concurrency Invariant:**
   - Always enforce `SELECT ... FOR UPDATE` under `REPEATABLE READ` transaction isolation for atomic balance and stock settlements (`NR-01`).
   - Row locks on `portfolios` and `securities_holdings` **must be acquired in deterministic sorted order** (by UUID / symbol) to prevent circular-wait deadlocks.
2. **Double-Entry Ledger Invariant (`NR-05`):**
   - Every trade execution must balance: $\sum \text{Debits} \equiv \sum \text{Credits}$ across both `CASH` and `SECURITIES` balance journals. Zero balance leakage.
3. **Dynamic Symbols & L3 Real-World Context (`FR-04`):**
   - The engine supports arbitrary dynamic symbols (4 to 10+ concurrent symbols) with configurable base prices, lot sizes, tick sizes, and circuit limits.
   - Level 3 (L3) market simulation and AI Tutor testing natively utilizes `TSLA` (Tesla Inc, $197.00 base price, $0.01 tick size) powered by the TRADES-LOB dataset (`packages/server/data/trades-lob/`).
4. **Strict Specification Completeness (Zero Guesswork & No Hypothetical Edits):**
   - The agent MUST NOT modify files or generate speculative code when a prompt is vague or underspecified (e.g., "adjust circuit breaker" or "change fee" without explicit limits or values).
   - The agent MUST NOT invent placeholder financial constants or phantom schema columns. If a prompt lacks the target output specification, the agent MUST halt execution immediately and ask for clarification.

---

## 🚀 2. Development Methodology: Plan-Execute-Verify (PEV) Cycle

Every feature request, database migration, or matching engine optimization MUST strictly follow the **Plan-Execute-Verify (PEV) Cycle** (Spec-Driven Development):

### Phase 1: PLAN (Specification Lock & Validation)
Before generating implementation code:
1. **Prompt Completeness Check (Zero Guesswork):** Validate whether the user's prompt provides explicit, concrete target values. If the request is vague, **DO NOT guess, assume, or invent hypothetical values**. Reject speculative edits and ask for clarification.
2. **Specification Lock:** Parse the relevant models, tables, and endpoints in [`docs/GLASS_BOX_PROJECT_SPECIFICATION.md`](docs/GLASS_BOX_PROJECT_SPECIFICATION.md) and [`docs/ROADMAP.md`](docs/ROADMAP.md).
3. **Invariant Pre-flight:** Check concurrency invariants (lock ordering, isolation levels, double-entry triggers) before touching code.
4. Require explicit confirmation if a prompt conflicts with existing 3NF schemas or financial contracts.

### Phase 2: EXECUTE (Implementation)
1. **Contract First:** Define or update shared schemas and Zod types in [`packages/shared/src/types.ts`](packages/shared/src/types.ts).
2. **Database Migrations:** Implement typed 3NF Drizzle ORM schemas in [`packages/server/src/db/schema.ts`](packages/server/src/db/schema.ts) with strict checks and foreign key cascades.
3. **Matching Engine & Settlement:** Implement transactional business logic with sorted locks in `packages/server/src/services/`.
4. **UI Presentation:** Integrate typed React components, gauges, and collision modals in `packages/client/src/components/`.
5. **Surgical Line-Bounded Edits:** Always prefer targeted edits via `replace_file_content` with specific line numbers over whole-file rewrites.

### Phase 3: VERIFY (Testing & Spec Audits)
1. **Specification & Contract Audit:** Run `pnpm db:audit` (`src/db/spec-audit.test.ts`) to ensure 3NF schemas, shared types, and market parameters remain in lockstep.
2. **Deterministic Fast Tests:** Run `pnpm test:fast` to execute unit tests without external API dependencies.
3. **Full Regression Validation:** Execute test suites to ensure zero breakage of existing baseline or in-memory matching engines.

---

## 🛡️ 3. Subagent Delegation & Context Window Optimization (Token Firewalls)

To maintain a lean working context, avoid cognitive degradation ("lost-in-the-middle"), and minimize token consumption during complex tasks, agents must actively follow the **Token Firewall & Subagent Specialization Protocol**:

### A. Subagent Delegation Protocol (Token Firewalls)
1. **Research & Codebase Exploration (`research` or `flash` model):**
   - When exploring unfamiliar routes, searching for references across packages, or auditing Drizzle migrations, delegate search to a subagent (`TypeName: 'research'`, `Model: 'flash'` or `'flash_lite'`).
   - Instruct the subagent to return **only concise line ranges and file paths** (e.g., `packages/server/src/db/schema.ts#L40-L65`).
   - Raw directory trees, ripgrep outputs, and large file dumps remain isolated inside the subagent, keeping the primary orchestrator's KV-cache clean and responsive.
2. **Verification & Test Execution (`flash` model):**
   - When running broad test suites (e.g., `pnpm test`) that produce long stack traces or verbose summaries, delegate execution to a verification subagent.
   - The subagent runs the command, verifies exit codes, and returns a binary **Pass/Fail status** accompanied only by concise failure excerpts.
3. **Heavy Data Processing:**
   - Delegate inspection of large L3 dataset CSVs (`packages/server/data/trades-lob/`) to subagents.

### B. Subagent Execution Thresholds (When to Use vs. When NOT to Use)
1. **When NOT to Use Subagents (Direct Orchestrator Execution):**
   - **Trivial & Single-Line Edits:** Updating a constant, changing a CSS class, modifying an existing interface field, or fixing a typo in known files.
   - The orchestrator MUST execute these directly using `replace_file_content` without spawning subagents. Spawning background subagents for simple class, text, or style tweaks creates unnecessary agent overhead and latency.
2. **When to Use Subagents:**
   - **Complex Feature Requests:** Implementing new multi-counterparty settlement logic, WAL replay routines, or new tRPC routers.
   - **Multi-Package Exploration:** Tracing data flows across `packages/shared`, `packages/server`, and `packages/client`.
   - **Verbose Logs:** Running full test matrices, Docker health checks, or benchmark scripts where raw CLI output pollutes the context window.

### C. Context & Working Memory Hygiene
1. **Surgical Tool Invocations:**
   - Never dump entire 500+ line files into conversation context; specify target line bounds when reading files.
2. **Session Lifecycle & Compacting:**
   - Once a sprint feature milestone is verified and committed to Git, run `/compact` or start a new focused session to reset context window token count.
3. **Prompt Caching Discipline:**
   - Keep invariant instructions and project rules consolidated at the top of sessions. Avoid prepending volatile timestamps or scratchpad dumps before stable prompts to maximize LLM prompt cache hit rates.

---

## 📦 4. Git Commit Convention & Frequent Atomic Commit Methodology

We follow the Conventional Commits specification paired with an **Atomic Milestone Commit Protocol**:

`<type>[optional scope]: <description>`

### Commit Types
- **feat**: A commit that adds new functionality (e.g., `feat(engine): add OBI calculation`).
- **fix**: A commit that fixes a bug (e.g., `fix(settlement): acquire row locks in deterministic ascending order`).
- **test**: A commit that adds or refactors tests (e.g., `test(db): add spec-audit contract test`).
- **refactor**: Code restructuring without behavioral changes.
- **perf**: Performance improvements (e.g., Go matching engine tuning).
- **docs**: Documentation-only changes (e.g., roadmap updates).
- **chore**: Build configurations, dependencies, or maintenance.

### Frequent Atomic Commit Methodology
- **Commit Every Small Milestone:** Do NOT wait for an entire sprint feature card to be finished before making a commit. Commit atomically after each verified sub-milestone:
  1. `feat(schema): define 3NF table and migrations`
  2. `test(server): add unit tests for settlement edge cases`
  3. `feat(client): implement execution trace visualizer`
  4. `docs(roadmap): mark feature complete and update checkboxes`
- **Safe Rollbacks:** Committing frequently ensures that if an experimental implementation breaks concurrency invariants, developers can cleanly roll back an isolated commit without losing unrelated progress.

---

## 🎛️ 5. Developer & AI Tooling Command Suite

Standardized root scripts enable both human developers and AI assistants to execute deterministic lifecycle actions without guessing ports or environment variables:

| Command | Action / Purpose |
| :--- | :--- |
| `pnpm dev` | Launch full-stack monorepo dev servers concurrently (`server` + `client`) |
| `pnpm build` | Typecheck and compile server and client production bundles |
| `pnpm test` | Run complete server Vitest test suite |
| `pnpm test:fast` | Run deterministic, fast unit tests without external API calls (1.5s runtime) |
| `pnpm db:up` | Launch local PostgreSQL 16 container via Docker Compose |
| `pnpm db:down` | Stop local PostgreSQL container |
| `pnpm db:reset` | Run fresh Drizzle migrations and seed baseline symbols & portfolios |
| `pnpm db:audit` | Run automated contract & spec drift audit (`spec-audit.test.ts`) |
| `pnpm bench:dual`| Run matching engine throughput comparison benchmark (Naive vs Baseline vs Optimized) |
| `pnpm replay:l3` | Run deterministic Level 3 (L3) order book replay for TSLA |

### Auth Gate & Cloudflare Turnstile (Browser Verification Rules)
- The frontend dashboard (`packages/client/src/components/AuthGate.tsx`) enforces **Firebase Authentication** paired with **Cloudflare Turnstile** (`POST /api/verify-turnstile` in `packages/server/src/index.ts`).
- Local development uses Cloudflare's always-passing test keys in `.env.example` (`VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA` and `TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA`).
- **Agent Rule:** Automated/browser agents inspecting `http://localhost:5173` MUST NOT attempt to solve, click through, compute, or bypass Cloudflare Turnstile or auth checks. When the browser lands on `AuthGate`, stop and ask the user to sign in and complete verification in the browser pane before resuming UI inspection.

---

## 🚀 6. Multi-Chat Protocol: How to Work on a Feature

When starting a chat session to implement any feature card:

### Step 1: Identify the Feature & Specification
1. Open [`docs/ROADMAP.md`](docs/ROADMAP.md) and the corresponding sprint file in [`docs/sprints/`](docs/sprints/):
   - **Sprint 2:** [`docs/sprints/sprint-2-dbms-engine.md`](docs/sprints/sprint-2-dbms-engine.md) (`S2-01` to `S2-05`)
   - **Sprint 3:** [`docs/sprints/sprint-3-agentic-ai-ui.md`](docs/sprints/sprint-3-agentic-ai-ui.md) (`S3-01` to `S3-04`)
   - **Sprint 4:** [`docs/sprints/sprint-4-durability-telemetry.md`](docs/sprints/sprint-4-durability-telemetry.md) (`S4-01` to `S4-04`)
2. Read the **Acceptance Criteria**, **Files Involved**, and **Dependencies**.

### Step 2: Git Branching
Check the active branch. If starting a new feature, checkout the dedicated branch:
```bash
git checkout -b feat/<FEATURE-ID>-<short-description>
# Examples:
# git checkout -b feat/S2-05-atomic-settlement
# git checkout -b feat/S3-01-gemini-ai-tutor
```

### Step 3: Implement via Atomic Commits
Follow the PEV cycle. For each logical sub-step, make an atomic commit. Enforce all ACID and ledger invariants.

### Step 4: Verification Before Marking Done
1. Run `pnpm db:audit` (ensure no schema or contract drift).
2. Run `pnpm test:fast` or targeted test suite.
3. If frontend was modified, verify client builds: `pnpm --filter @orderbook/client build`.
4. Verify every single Acceptance Criterion in the sprint task card.

### Step 5: Update Progress Tracking & Mark ALL Checkboxes (CRITICAL)

> **⚠️ MANDATORY CHECKBOX PROTOCOL:**
> Every AI assistant completing a feature **MUST explicitly update every checkbox** related to that feature before ending the session. Do not just update the status row—every completed item within the task card must be checked off. Never leave unchecked `[ ]` boxes on a completed feature!

Follow this exact completion checklist across both documents:
1. **In the corresponding sprint file (`docs/sprints/sprint-X-*.md`):**
   - **Feature Card Header:** Update to `### Feature Card: [x] <ID> — <Title>`
   - **Status Line:** Change `- Status: [ ] PENDING` to `- Status: [x] COMPLETED`
   - **Scope Details:** Mark every item in `Scope & Implementation Details` with `[x]` (e.g., `- [x] 1. ...`, `- [x] 2. ...`).
   - **Files Involved:** Mark all file lists with `[x]` (e.g., `- [x] Created: ...`, `- [x] Modified: ...`).
   - **Acceptance Criteria (Definition of Done):** Change every single criterion checkbox from `- [ ]` to `- [x]` once verified.
2. **In the master roadmap (`docs/ROADMAP.md`):**
   - Locate the feature row in the progress table and change `[ ]` to `[x]` (e.g., `| S2-03 | ... | [x] |`).
3. **Self-Verification Check:**
   - Run `git diff docs/` to verify that **NO unchecked `[ ]` boxes** remain for that completed feature card.
4. **Final Checklist Commit:**
   - Stage the updated docs: `git add docs/`
   - Commit: `git commit -m "docs(roadmap): mark <FEATURE-ID> completed and update checkboxes"`

---

## 📂 7. Monorepo Structure

```
stock-order-book/
├── packages/
│   ├── client/               # React 18 + Tailwind + Zustand + Socket.io frontend
│   ├── server/               # Node.js + Express + tRPC + Socket.io + PostgreSQL settlement
│   ├── shared/               # Shared TypeScript schemas, types, and Zod validators
│   └── matching-engine-go/   # Go matching engine benchmark
├── docs/                     # Specifications, architecture, and sprint roadmaps
│   ├── GLASS_BOX_PROJECT_SPECIFICATION.md
│   ├── ROADMAP.md            # MASTER PROGRESS DASHBOARD
│   ├── sprints/              # GRANULAR TASK SPECIFICATIONS FOR CHATS
│   │   ├── sprint-1-baseline.md
│   │   ├── sprint-2-dbms-engine.md
│   │   ├── sprint-3-agentic-ai-ui.md
│   │   └── sprint-4-durability-telemetry.md
│   └── ...
├── docker/                   # PostgreSQL initialization scripts
├── docker-compose.yml        # PostgreSQL 16 container configuration
├── archive/                  # Old semester archives (do not touch)
└── AGENTS.md                 # THIS FILE (Operational blueprint read by every agent)
```
