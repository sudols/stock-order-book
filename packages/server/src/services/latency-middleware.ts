import type {
  JitterDistribution,
  LatencyInjectionConfig,
} from '@orderbook/shared';

export interface DelayBreakdown {
  totalDelayMs: number;
  wireMs: number;
  jitterMs: number;
  speedBumpAppliedMs: number;
}

/**
 * Synthetic Latency & Wire Delay Middleware (NR-08 / S4-05)
 *
 * Simulates physical exchange network mechanics:
 *   - Configurable wire delay (0ms to 250ms)
 *   - Uniform or Gaussian (Box-Muller) stochastic packet jitter
 *   - Asymmetric IEX-style speed bump on aggressive crossing orders
 *   - Simulated PostgreSQL fsync / disk commit stall (0ms to 50ms)
 */
export class LatencyMiddleware {
  private config: LatencyInjectionConfig;

  constructor(initial?: Partial<LatencyInjectionConfig>) {
    this.config = {
      wireDelayMs: initial?.wireDelayMs ?? 0,
      jitterMs: initial?.jitterMs ?? 0,
      jitterDistribution: initial?.jitterDistribution ?? 'NONE',
      speedBumpEnabled: initial?.speedBumpEnabled ?? false,
      speedBumpMs: initial?.speedBumpMs ?? 10,
      diskStallMs: initial?.diskStallMs ?? 0,
    };
  }

  public getConfig(): LatencyInjectionConfig {
    return { ...this.config };
  }

  public updateConfig(next: Partial<LatencyInjectionConfig>): LatencyInjectionConfig {
    this.config = {
      ...this.config,
      ...next,
      wireDelayMs: clamp(next.wireDelayMs ?? this.config.wireDelayMs, 0, 250),
      jitterMs: clamp(next.jitterMs ?? this.config.jitterMs, 0, 100),
      speedBumpMs: clamp(next.speedBumpMs ?? this.config.speedBumpMs, 0, 100),
      diskStallMs: clamp(next.diskStallMs ?? this.config.diskStallMs, 0, 50),
    };
    return this.getConfig();
  }

  public sampleJitterMs(
    maxJitterMs: number = this.config.jitterMs,
    dist: JitterDistribution = this.config.jitterDistribution,
  ): number {
    if (maxJitterMs <= 0 || dist === 'NONE') return 0;

    if (dist === 'UNIFORM') {
      return Number((Math.random() * maxJitterMs).toFixed(2));
    }

    // Box-Muller transform truncated to [0, maxJitterMs] around mean maxJitterMs / 2
    const u1 = Math.max(1e-7, Math.random());
    const u2 = Math.random();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    const mean = maxJitterMs / 2;
    const std = maxJitterMs / 4;
    return Number(clamp(mean + z * std, 0, maxJitterMs).toFixed(2));
  }

  public computeOrderDelay(isAggressiveOrder: boolean): DelayBreakdown {
    const wireMs = this.config.wireDelayMs;
    const jitterMs = this.sampleJitterMs();
    const speedBumpAppliedMs =
      this.config.speedBumpEnabled && isAggressiveOrder
        ? this.config.speedBumpMs
        : 0;
    const totalDelayMs = Number((wireMs + jitterMs + speedBumpAppliedMs).toFixed(2));
    return { totalDelayMs, wireMs, jitterMs, speedBumpAppliedMs };
  }

  public async applyWireAndSpeedBumpDelay(
    isAggressiveOrder: boolean,
  ): Promise<DelayBreakdown> {
    const breakdown = this.computeOrderDelay(isAggressiveOrder);
    if (breakdown.totalDelayMs > 0) {
      await sleepMs(breakdown.totalDelayMs);
    }
    return breakdown;
  }

  public async applyDiskStall(): Promise<number> {
    const stall = this.config.diskStallMs;
    if (stall > 0) {
      await sleepMs(stall);
    }
    return stall;
  }
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
