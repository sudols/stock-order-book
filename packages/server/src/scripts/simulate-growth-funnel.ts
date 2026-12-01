import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v4 as uuidv4 } from 'uuid';
import type { GrowthEventRecord, GrowthStage } from '@orderbook/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_JSONL_PATH = path.resolve(__dirname, '../../data/growth-events.jsonl');

export type OutputMode = 'dry-run' | 'jsonl' | 'api';

export interface FunnelProbabilities {
  /** acquisition_view -> activation_interact */
  acquisition_to_interact: number;
  /** activation_interact -> activation_auth_open */
  interact_to_auth_open: number;
  /** activation_auth_open -> activation_signup */
  auth_open_to_signup: number;
  /** activation_signup -> activation_first_trade */
  signup_to_first_trade: number;
  /** activation_first_trade -> retention_replay */
  first_trade_to_replay: number;
}

export interface UtmChannelConfig {
  utmSource: string;
  utmMedium: string;
  utmCampaign?: string;
  referrer?: string;
  weight: number;
}

export interface LandingPathConfig {
  path: string;
  symbol?: string;
  weight: number;
}

/**
 * ============================================================================
 * SIMULATION_CONFIG — Edit values below before running your final simulation.
 * ============================================================================
 */
export const SIMULATION_CONFIG = {
  /** Deterministic PRNG seed (set to null for non-deterministic Math.random) */
  seed: 20261201 as number | null,

  /** Number of synthetic sessions per cohort */
  baselineSessions: 50,
  afterSessions: 50,

  /**
   * Output mode:
   *  - 'dry-run': Preview Markdown table in terminal only (does not touch disk/server)
   *  - 'jsonl'  : Append (or overwrite with --reset) to packages/server/data/growth-events.jsonl
   *  - 'api'    : POST events to running server's /api/growth/event endpoint
   */
  outputMode: 'dry-run' as OutputMode,

  /** Target JSONL file when outputMode === 'jsonl' */
  jsonlPath: DEFAULT_JSONL_PATH,

  /** Target API endpoint when outputMode === 'api' */
  apiUrl: 'http://localhost:3001/api/growth/event',

  /** Stage-to-stage conversion probabilities (0.0 to 1.0) */
  probabilities: {
    /** Baseline: Old AuthGate (immediate login wall, no Learn Hub) */
    baseline: {
      acquisition_to_interact: 0.36,
      interact_to_auth_open: 0.50,
      auth_open_to_signup: 0.44,
      signup_to_first_trade: 0.50,
      first_trade_to_replay: 0.25,
    } satisfies FunnelProbabilities,

    /** After Change: PLG + Learn Hub (interactive preview before AuthGate) */
    after: {
      acquisition_to_interact: 0.72,
      interact_to_auth_open: 0.67,
      auth_open_to_signup: 0.67,
      signup_to_first_trade: 0.75,
      first_trade_to_replay: 0.50,
    } satisfies FunnelProbabilities,
  },

  /** Landing paths with relative weights (easy to extend with new pages) */
  landingPaths: [
    { path: '/', weight: 30 },
    { path: '/market/TSLA', symbol: 'TSLA', weight: 25 },
    { path: '/market/TCS', symbol: 'TCS', weight: 15 },
    { path: '/learn', weight: 12 },
    { path: '/learn/order-book-imbalance', symbol: 'TSLA', weight: 10 },
    { path: '/learn/price-time-priority-matching', symbol: 'TSLA', weight: 8 },
  ] satisfies LandingPathConfig[],

  /** UTM acquisition channels with relative weights */
  utmChannels: [
    { utmSource: 'google', utmMedium: 'organic', referrer: 'https://www.google.com/', weight: 40 },
    { utmSource: 'github', utmMedium: 'referral', referrer: 'https://github.com/', weight: 25 },
    { utmSource: 'direct', utmMedium: 'none', weight: 20 },
    { utmSource: 'linkedin', utmMedium: 'social', utmCampaign: 'plg_launch', referrer: 'https://www.linkedin.com/', weight: 15 },
  ] satisfies UtmChannelConfig[],

  /** Fallback symbols for trade/replay events when landing path has no symbol */
  symbols: ['TSLA', 'TCS', 'INFY', 'RELIANCE'],
};

/** Mulberry32 deterministic PRNG */
function createRng(seed: number | null): () => number {
  if (seed === null) return () => Math.random();
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted<T extends { weight: number }>(items: T[], rng: () => number): T {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let r = rng() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

interface CohortResult {
  sessions: number;
  counts: Record<GrowthStage, number>;
  events: GrowthEventRecord[];
}

function simulateCohort(
  cohortName: 'baseline' | 'after',
  sessions: number,
  probs: FunnelProbabilities,
  rng: () => number,
  baseTimestamp: number,
): CohortResult {
  const counts: Record<GrowthStage, number> = {
    acquisition_view: 0,
    activation_interact: 0,
    activation_auth_open: 0,
    activation_signup: 0,
    activation_first_trade: 0,
    retention_replay: 0,
  };
  const events: GrowthEventRecord[] = [];

  const transitions: Array<{ stage: GrowthStage; prob: number }> = [
    { stage: 'activation_interact', prob: probs.acquisition_to_interact },
    { stage: 'activation_auth_open', prob: probs.interact_to_auth_open },
    { stage: 'activation_signup', prob: probs.auth_open_to_signup },
    { stage: 'activation_first_trade', prob: probs.signup_to_first_trade },
    { stage: 'retention_replay', prob: probs.first_trade_to_replay },
  ];

  for (let i = 0; i < sessions; i++) {
    const sessionId = `sim-${cohortName}-${String(i + 1).padStart(4, '0')}`;
    const landing = pickWeighted(SIMULATION_CONFIG.landingPaths, rng);
    const channel = pickWeighted(SIMULATION_CONFIG.utmChannels, rng);
    const symbol =
      landing.symbol ??
      SIMULATION_CONFIG.symbols[Math.floor(rng() * SIMULATION_CONFIG.symbols.length)];

    let ts = baseTimestamp + i * 60_000;

    const emit = (stage: GrowthStage) => {
      counts[stage] += 1;
      ts += Math.floor(rng() * 15_000) + 2_000;
      events.push({
        id: uuidv4(),
        timestamp: ts,
        stage,
        path: landing.path,
        symbol,
        utmSource: channel.utmSource,
        utmMedium: channel.utmMedium,
        ...(channel.utmCampaign ? { utmCampaign: channel.utmCampaign } : {}),
        ...(channel.referrer ? { referrer: channel.referrer } : {}),
        sessionId,
        meta: {
          simulated: true,
          cohort: cohortName,
        },
      });
    };

    emit('acquisition_view');
    for (const step of transitions) {
      if (rng() <= step.prob) {
        emit(step.stage);
      } else {
        break;
      }
    }
  }

  return { sessions, counts, events };
}

function fmtRatio(num: number, den: number): string {
  if (den <= 0) return `0 / 0 = 0.0%`;
  const pct = ((num / den) * 100).toFixed(1);
  return `${num} / ${den} = ${pct}%`;
}

function fmtDiff(bNum: number, bDen: number, aNum: number, aDen: number): string {
  const bPct = bDen > 0 ? (bNum / bDen) * 100 : 0;
  const aPct = aDen > 0 ? (aNum / aDen) * 100 : 0;
  const diff = aPct - bPct;
  const sign = diff >= 0 ? '+' : '';
  return `${sign}${diff.toFixed(1)} pp`;
}

function printMarkdownReport(baseline: CohortResult, after: CohortResult): void {
  const rows: Array<{
    label: string;
    bNum: number;
    bDen: number;
    aNum: number;
    aDen: number;
  }> = [
    {
      label: 'Acquisition (`acquisition_view`)',
      bNum: baseline.counts.acquisition_view,
      bDen: baseline.sessions,
      aNum: after.counts.acquisition_view,
      aDen: after.sessions,
    },
    {
      label: 'View → Interact (`activation_interact`)',
      bNum: baseline.counts.activation_interact,
      bDen: baseline.counts.acquisition_view,
      aNum: after.counts.activation_interact,
      aDen: after.counts.acquisition_view,
    },
    {
      label: 'Interact → Auth Open (`activation_auth_open`)',
      bNum: baseline.counts.activation_auth_open,
      bDen: baseline.counts.activation_interact,
      aNum: after.counts.activation_auth_open,
      aDen: after.counts.activation_interact,
    },
    {
      label: 'Auth Open → Signup (`activation_signup`)',
      bNum: baseline.counts.activation_signup,
      bDen: baseline.counts.activation_auth_open,
      aNum: after.counts.activation_signup,
      aDen: after.counts.activation_auth_open,
    },
    {
      label: 'Signup → First Trade (`activation_first_trade`)',
      bNum: baseline.counts.activation_first_trade,
      bDen: baseline.counts.activation_signup,
      aNum: after.counts.activation_first_trade,
      aDen: after.counts.activation_signup,
    },
    {
      label: 'First Trade → Replay (`retention_replay`)',
      bNum: baseline.counts.retention_replay,
      bDen: baseline.counts.activation_first_trade,
      aNum: after.counts.retention_replay,
      aDen: after.counts.activation_first_trade,
    },
    {
      label: '**Overall: View → Signup**',
      bNum: baseline.counts.activation_signup,
      bDen: baseline.counts.acquisition_view,
      aNum: after.counts.activation_signup,
      aDen: after.counts.acquisition_view,
    },
    {
      label: '**Overall: View → Retention Replay**',
      bNum: baseline.counts.retention_replay,
      bDen: baseline.counts.acquisition_view,
      aNum: after.counts.retention_replay,
      aDen: after.counts.acquisition_view,
    },
  ];

  console.log('\n### AARRR Growth Funnel Simulation (Simulated)\n');
  console.log(
    `Seed: \`${SIMULATION_CONFIG.seed ?? 'random'}\` | Baseline Sessions: \`${baseline.sessions}\` | After Sessions: \`${after.sessions}\`\n`,
  );
  console.log(
    '| Funnel Stage / Metric | Baseline (Simulated) | After Change (Simulated) | Difference |',
  );
  console.log('| :--- | :--- | :--- | :--- |');
  for (const r of rows) {
    console.log(
      `| ${r.label} | ${fmtRatio(r.bNum, r.bDen)} | ${fmtRatio(r.aNum, r.aDen)} | ${fmtDiff(r.bNum, r.bDen, r.aNum, r.aDen)} |`,
    );
  }
  console.log('');
}

function parseCliArgs(): {
  mode: OutputMode;
  reset: boolean;
  ifEmpty: boolean;
  apiUrl: string;
  sessions?: number;
  botSecret?: string;
} {
  const args = process.argv.slice(2);
  let mode: OutputMode = SIMULATION_CONFIG.outputMode;
  let reset = false;
  let ifEmpty = false;
  let apiUrl = SIMULATION_CONFIG.apiUrl;
  let sessions: number | undefined;
  let botSecret = process.env.BOT_SECRET_KEY;

  for (const arg of args) {
    if (arg === '--dry-run') mode = 'dry-run';
    else if (arg === '--jsonl') mode = 'jsonl';
    else if (arg === '--api') mode = 'api';
    else if (arg.startsWith('--mode=')) {
      const val = arg.slice('--mode='.length) as OutputMode;
      if (val === 'dry-run' || val === 'jsonl' || val === 'api') mode = val;
    } else if (arg === '--reset') {
      reset = true;
    } else if (arg === '--if-empty') {
      ifEmpty = true;
    } else if (arg.startsWith('--api-url=')) {
      apiUrl = arg.slice('--api-url='.length);
    } else if (arg.startsWith('--sessions=')) {
      const parsed = Number(arg.slice('--sessions='.length));
      if (Number.isFinite(parsed) && parsed > 0) sessions = Math.floor(parsed);
    } else if (arg.startsWith('--bot-secret=')) {
      botSecret = arg.slice('--bot-secret='.length);
    }
  }

  return { mode, reset, ifEmpty, apiUrl, sessions, botSecret };
}

async function persistEvents(
  events: GrowthEventRecord[],
  mode: OutputMode,
  reset: boolean,
  ifEmpty: boolean,
  apiUrl: string,
  botSecret?: string,
): Promise<void> {
  if (mode === 'dry-run') {
    console.log(
      `[dry-run] Generated ${events.length} events. No files or API endpoints were modified.`,
    );
    return;
  }

  if (mode === 'jsonl') {
    if (
      ifEmpty &&
      fs.existsSync(SIMULATION_CONFIG.jsonlPath) &&
      fs.statSync(SIMULATION_CONFIG.jsonlPath).size > 0
    ) {
      console.log(
        `[jsonl] Skipping seed because ${SIMULATION_CONFIG.jsonlPath} already has data.`,
      );
      return;
    }
    fs.mkdirSync(path.dirname(SIMULATION_CONFIG.jsonlPath), { recursive: true });
    const payload = events.map((e) => JSON.stringify(e)).join('\n') + '\n';
    if (reset) {
      fs.writeFileSync(SIMULATION_CONFIG.jsonlPath, payload, 'utf-8');
      console.log(`[jsonl] Reset and wrote ${events.length} events to ${SIMULATION_CONFIG.jsonlPath}`);
    } else {
      fs.appendFileSync(SIMULATION_CONFIG.jsonlPath, payload, 'utf-8');
      console.log(`[jsonl] Appended ${events.length} events to ${SIMULATION_CONFIG.jsonlPath}`);
    }
    return;
  }

  if (mode === 'api') {
    if (reset) {
      console.warn('[api] Warning: --reset is ignored in api mode (POST /api/growth/event is append-only).');
    }
    let ok = 0;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (botSecret) {
      headers['x-bot-secret'] = botSecret;
    }
    for (const ev of events) {
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          stage: ev.stage,
          path: ev.path,
          symbol: ev.symbol,
          utmSource: ev.utmSource,
          utmMedium: ev.utmMedium,
          utmCampaign: ev.utmCampaign,
          referrer: ev.referrer,
          sessionId: ev.sessionId,
          meta: ev.meta,
        }),
      });
      if (!res.ok) {
        throw new Error(`API POST failed (${res.status}): ${await res.text()}`);
      }
      ok += 1;
    }
    console.log(`[api] Posted ${ok} events to ${apiUrl}`);
  }
}

async function main(): Promise<void> {
  const { mode, reset, ifEmpty, apiUrl, sessions, botSecret } = parseCliArgs();
  const rng = createRng(SIMULATION_CONFIG.seed);
  const now = Date.now();
  const baselineSessions = sessions ?? SIMULATION_CONFIG.baselineSessions;
  const afterSessions = sessions ?? SIMULATION_CONFIG.afterSessions;

  const baseline = simulateCohort(
    'baseline',
    baselineSessions,
    SIMULATION_CONFIG.probabilities.baseline,
    rng,
    now - 7_200_000,
  );

  const after = simulateCohort(
    'after',
    afterSessions,
    SIMULATION_CONFIG.probabilities.after,
    rng,
    now - 3_600_000,
  );

  printMarkdownReport(baseline, after);
  await persistEvents([...baseline.events, ...after.events], mode, reset, ifEmpty, apiUrl, botSecret);
}

main().catch((err) => {
  console.error('Simulation failed:', err);
  process.exit(1);
});
