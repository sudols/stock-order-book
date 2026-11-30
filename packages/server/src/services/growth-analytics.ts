import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type {
  GrowthEventInput,
  GrowthEventRecord,
  GrowthFunnelSummary,
  GrowthStage,
} from '@orderbook/shared';

const MAX_IN_MEMORY_EVENTS = 2000;

export const GrowthStageSchema = z.enum([
  'acquisition_view',
  'activation_interact',
  'activation_auth_open',
  'activation_signup',
  'activation_first_trade',
  'retention_replay',
]);

export const GrowthEventInputSchema = z.object({
  stage: GrowthStageSchema,
  path: z.string().min(1).max(300),
  symbol: z.string().max(24).optional(),
  utmSource: z.string().max(120).optional(),
  utmMedium: z.string().max(120).optional(),
  utmCampaign: z.string().max(120).optional(),
  referrer: z.string().max(500).optional(),
  sessionId: z.string().min(1).max(120),
  meta: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});

const ALL_STAGES: GrowthStage[] = [
  'acquisition_view',
  'activation_interact',
  'activation_auth_open',
  'activation_signup',
  'activation_first_trade',
  'retention_replay',
];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_JSONL_PATH = path.resolve(__dirname, '../../data/growth-events.jsonl');

function pct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Number(((numerator / denominator) * 100).toFixed(1));
}

export class GrowthAnalyticsService {
  private events: GrowthEventRecord[] = [];
  private readonly persistPath: string | null;

  constructor(persistPath: string | null = DEFAULT_JSONL_PATH) {
    this.persistPath = persistPath;
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!this.persistPath) return;
    try {
      if (!fs.existsSync(this.persistPath)) return;
      const lines = fs
        .readFileSync(this.persistPath, 'utf-8')
        .split('\n')
        .filter((line) => line.trim().length > 0);

      const parsed: GrowthEventRecord[] = [];
      for (const line of lines.slice(-MAX_IN_MEMORY_EVENTS)) {
        try {
          const obj = JSON.parse(line);
          if (obj && typeof obj.id === 'string' && typeof obj.timestamp === 'number') {
            parsed.push(obj as GrowthEventRecord);
          }
        } catch {
          // Ignore malformed log line
        }
      }
      this.events = parsed;
    } catch {
      // Non-fatal in read-only or ephemeral environments
    }
  }

  recordEvent(rawInput: GrowthEventInput): GrowthEventRecord {
    const validated = GrowthEventInputSchema.parse(rawInput);
    const record: GrowthEventRecord = {
      ...validated,
      id: uuidv4(),
      timestamp: Date.now(),
    };

    this.events.push(record);
    if (this.events.length > MAX_IN_MEMORY_EVENTS) {
      this.events.splice(0, this.events.length - MAX_IN_MEMORY_EVENTS);
    }

    if (this.persistPath) {
      try {
        fs.mkdirSync(path.dirname(this.persistPath), { recursive: true });
        fs.appendFileSync(this.persistPath, `${JSON.stringify(record)}\n`, 'utf-8');
      } catch {
        // Non-fatal if filesystem persistence is unavailable
      }
    }

    return record;
  }

  getSummary(): GrowthFunnelSummary {
    const stageCounts: Record<GrowthStage, number> = {
      acquisition_view: 0,
      activation_interact: 0,
      activation_auth_open: 0,
      activation_signup: 0,
      activation_first_trade: 0,
      retention_replay: 0,
    };

    const sessionsByStage: Record<GrowthStage, Set<string>> = {
      acquisition_view: new Set(),
      activation_interact: new Set(),
      activation_auth_open: new Set(),
      activation_signup: new Set(),
      activation_first_trade: new Set(),
      retention_replay: new Set(),
    };

    const allSessions = new Set<string>();
    const utmMap = new Map<
      string,
      { source: string; medium: string; sessions: Set<string>; signups: Set<string> }
    >();
    const landingCounts = new Map<string, number>();

    for (const ev of this.events) {
      allSessions.add(ev.sessionId);
      if (ALL_STAGES.includes(ev.stage)) {
        stageCounts[ev.stage] += 1;
        sessionsByStage[ev.stage].add(ev.sessionId);
      }

      if (ev.stage === 'acquisition_view') {
        const cleanPath = ev.path.split('?')[0] || '/';
        landingCounts.set(cleanPath, (landingCounts.get(cleanPath) ?? 0) + 1);
      }

      const source = ev.utmSource?.trim() || 'direct';
      const medium = ev.utmMedium?.trim() || 'none';
      const key = `${source}::${medium}`;
      let entry = utmMap.get(key);
      if (!entry) {
        entry = { source, medium, sessions: new Set(), signups: new Set() };
        utmMap.set(key, entry);
      }
      entry.sessions.add(ev.sessionId);
      if (ev.stage === 'activation_signup') {
        entry.signups.add(ev.sessionId);
      }
    }

    const totalSessions = allSessions.size;
    const visitorBase = sessionsByStage.acquisition_view.size || totalSessions;

    const topUtmSources = Array.from(utmMap.values())
      .map((entry) => ({
        source: entry.source,
        medium: entry.medium,
        sessions: entry.sessions.size,
        signups: entry.signups.size,
      }))
      .sort((a, b) => b.sessions - a.sessions)
      .slice(0, 10);

    const topLandingPaths = Array.from(landingCounts.entries())
      .map(([landingPath, views]) => ({ path: landingPath, views }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 10);

    return {
      totalSessions,
      stageCounts,
      conversionRates: {
        visitorToInteractPct: pct(sessionsByStage.activation_interact.size, visitorBase),
        visitorToSignupPct: pct(sessionsByStage.activation_signup.size, visitorBase),
        signupToFirstTradePct: pct(
          sessionsByStage.activation_first_trade.size,
          sessionsByStage.activation_signup.size,
        ),
        visitorToReplayPct: pct(sessionsByStage.retention_replay.size, visitorBase),
      },
      topUtmSources,
      topLandingPaths,
      recentEvents: [...this.events].slice(-25).reverse(),
    };
  }
}

export const growthAnalyticsService = new GrowthAnalyticsService();
