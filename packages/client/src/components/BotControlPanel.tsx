import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  BOT_PERSONA_META,
  DEFAULT_BOT_SIM_CONFIG,
  REGIME_PRESETS,
  type BotPersona,
  type BotPersonaConfig,
  type BotRuntimeState,
  type BotSimulationConfig,
  type MarketRegime,
} from '@orderbook/shared';
import { useStore } from '../store';
import { trpc } from '../trpc';
import { trackGrowthEvent } from '../lib/growth';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';

const PERSONA_ORDER: BotPersona[] = [
  'MARKET_MAKER',
  'WHALE',
  'MOMENTUM',
  'MEAN_REVERSION',
  'MEDIUM',
  'RETAIL',
  'NOISE',
];

const REGIME_LIST: MarketRegime[] = [
  'NORMAL',
  'BULL_RALLY',
  'BEAR_CRASH',
  'HIGH_VOLATILITY',
  'WHALE_ACCUMULATION',
  'SIDEWAYS_CHOP',
];

export function BotControlPanel() {
  const botPanelOpen = useStore((s) => s.botPanelOpen);
  const setBotPanelOpen = useStore((s) => s.setBotPanelOpen);
  const activeSymbol = useStore((s) => s.activeSymbol);
  const user = useStore((s) => s.user);
  const marketParams = useStore((s) => s.marketParams);

  const [runtime, setRuntime] = useState<BotRuntimeState | null>(null);
  const [draftConfig, setDraftConfig] = useState<BotSimulationConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fairValueInput, setFairValueInput] = useState('');

  type ConfigPatch = Parameters<typeof trpc.bots.updateConfig.mutate>[0] extends infer P
    ? Omit<P, 'token'>
    : never;
  const pendingPatchRef = useRef<ConfigPatch>({});
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cfg: BotSimulationConfig =
    draftConfig ?? runtime?.config ?? DEFAULT_BOT_SIM_CONFIG;

  useEffect(() => {
    if (!botPanelOpen) return;
    let cancelled = false;
    const fetchState = async () => {
      try {
        const s = await trpc.bots.getState.query();
        if (!cancelled) {
          setRuntime(s);
          // Only sync draft config when no slider/input edit is pending
          if (!debounceTimerRef.current) {
            setDraftConfig(s.config);
          }
          const fv = s.config.fairValueOverrides[activeSymbol];
          setFairValueInput(fv ? String(fv) : '');
          setErrorMsg(null);
        }
      } catch {
        // ignore transient polling failure
      }
    };
    fetchState();
    const id = setInterval(fetchState, 2000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [botPanelOpen, activeSymbol]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, []);

  if (!botPanelOpen) return null;

  const getToken = async () => {
    if (!user) {
      trackGrowthEvent('activation_auth_open', {
        symbol: activeSymbol,
        meta: { trigger: 'bot_controls' },
      });
      useStore
        .getState()
        .openAuthModal('Sign in to customize multi-agent bot regimes and market maker parameters.');
      throw new Error('Sign in required to modify bot simulator controls.');
    }
    return await user.getIdToken();
  };

  const applyPatchLocally = (
    base: BotSimulationConfig,
    patch: ConfigPatch,
  ): BotSimulationConfig => {
    const nextPersonas = { ...base.personas };
    if (patch.personas) {
      for (const [key, pPatch] of Object.entries(patch.personas)) {
        const k = key as BotPersona;
        if (pPatch && nextPersonas[k]) {
          nextPersonas[k] = { ...nextPersonas[k], ...pPatch };
        }
      }
    }
    return {
      ...base,
      ...patch,
      fairValueOverrides: {
        ...base.fairValueOverrides,
        ...(patch.fairValueOverrides ?? {}),
      },
      personas: nextPersonas,
    };
  };

  const flushConfigPatch = async () => {
    debounceTimerRef.current = null;
    const patchToSend = pendingPatchRef.current;
    pendingPatchRef.current = {};
    if (Object.keys(patchToSend).length === 0) return;

    try {
      setSaving(true);
      setErrorMsg(null);
      const token = await getToken();
      const next = await trpc.bots.updateConfig.mutate({ token, ...patchToSend });
      setRuntime(next);
      if (!debounceTimerRef.current && Object.keys(pendingPatchRef.current).length === 0) {
        setDraftConfig(next.config);
      }
    } catch (e: any) {
      console.error('Failed to update bot config:', e);
      setErrorMsg(e?.message || 'Failed to update bot config');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateConfig = (patch: ConfigPatch) => {
    setDraftConfig((prev) => applyPatchLocally(prev ?? cfg, patch));

    const existing = pendingPatchRef.current;
    const mergedPersonas = { ...(existing.personas ?? {}) };
    if (patch.personas) {
      for (const [k, v] of Object.entries(patch.personas)) {
        const personaKey = k as BotPersona;
        mergedPersonas[personaKey] = {
          ...(mergedPersonas[personaKey] ?? {}),
          ...v,
        };
      }
    }
    pendingPatchRef.current = {
      ...existing,
      ...patch,
      ...(patch.fairValueOverrides || existing.fairValueOverrides
        ? {
            fairValueOverrides: {
              ...(existing.fairValueOverrides ?? {}),
              ...(patch.fairValueOverrides ?? {}),
            },
          }
        : {}),
      ...(Object.keys(mergedPersonas).length > 0 ? { personas: mergedPersonas } : {}),
    };

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      void flushConfigPatch();
    }, 120);
  };

  const handleUpdatePersona = (
    persona: BotPersona,
    patch: Partial<BotPersonaConfig>,
  ) => {
    handleUpdateConfig({
      personas: { [persona]: patch },
    });
  };

  const handleApplyRegime = async (regime: MarketRegime) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    pendingPatchRef.current = {};
    try {
      setSaving(true);
      setErrorMsg(null);
      const token = await getToken();
      const next = await trpc.bots.applyRegime.mutate({ token, regime });
      setRuntime(next);
      setDraftConfig(next.config);
    } catch (e: any) {
      console.error('Failed to apply regime:', e);
      setErrorMsg(e?.message || 'Failed to apply regime');
    } finally {
      setSaving(false);
    }
  };

  const handleStart = async (durationMs = 3 * 60 * 1000) => {
    try {
      setSaving(true);
      setErrorMsg(null);
      const token = await getToken();
      await trpc.extendMarketMaker.mutate({ token, durationMs });
      const next = await trpc.bots.getState.query();
      setRuntime(next);
      if (!debounceTimerRef.current) {
        setDraftConfig(next.config);
      }
    } catch (e: any) {
      console.error('Failed to start bots:', e);
      setErrorMsg(e?.message || 'Failed to start bots');
    } finally {
      setSaving(false);
    }
  };

  const handlePause = async () => {
    try {
      setSaving(true);
      setErrorMsg(null);
      const token = await getToken();
      const next = await trpc.bots.pause.mutate({ token });
      setRuntime(next);
    } catch (e: any) {
      console.error('Failed to pause bots:', e);
      setErrorMsg(e?.message || 'Failed to pause bots');
    } finally {
      setSaving(false);
    }
  };

  const handleResetInventory = async () => {
    try {
      setSaving(true);
      setErrorMsg(null);
      const token = await getToken();
      const next = await trpc.bots.resetInventory.mutate({ token });
      setRuntime(next);
    } catch (e: any) {
      console.error('Failed to reset inventory:', e);
      setErrorMsg(e?.message || 'Failed to reset inventory');
    } finally {
      setSaving(false);
    }
  };

  const mmInventory = runtime?.mmInventoryBySymbol[activeSymbol] ?? 0;
  const remainingSec = Math.ceil((runtime?.remainingLeaseMs ?? 0) / 1000);
  const basePrice = marketParams[activeSymbol]?.basePrice ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border bg-background shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Bot className="h-5 w-5 text-primary" />
            <div>
              <h2 className="text-base font-semibold leading-none">
                Bot config
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={runtime?.isActive ? 'default' : 'secondary'} className="gap-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  runtime?.isActive ? 'bg-emerald-400 animate-pulse' : 'bg-muted-foreground'
                }`}
              />
              {runtime?.isActive ? `ACTIVE (${remainingSec}s)` : 'PAUSED'}
            </Badge>

            <Badge variant="outline" className="font-mono text-xs">
              MM Inv ({activeSymbol}): {mmInventory > 0 ? `+${mmInventory}` : mmInventory}
            </Badge>

            {runtime?.isActive ? (
              <Button size="sm" variant="outline" onClick={handlePause} disabled={saving}>
                <Pause className="mr-1 h-3.5 w-3.5" />
                Pause
              </Button>
            ) : (
              <Button size="sm" onClick={() => handleStart(3 * 60 * 1000)} disabled={saving}>
                <Play className="mr-1 h-3.5 w-3.5" />
                Start (3m)
              </Button>
            )}

            <Button
              size="sm"
              variant="secondary"
              onClick={() => handleStart(3 * 60 * 1000)}
              disabled={saving}
            >
              +3m Lease
            </Button>

            <Button
              size="sm"
              variant="ghost"
              onClick={handleResetInventory}
              disabled={saving}
              title="Reset tracked Market Maker inventory"
            >
              <RotateCcw className="mr-1 h-3.5 w-3.5" />
              Reset Inv
            </Button>

            <Button
              size="icon"
              variant="ghost"
              onClick={() => setBotPanelOpen(false)}
              aria-label="Close Bot Controls"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {!user && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
              <span>
                Guest preview mode: you can inspect active bot regimes, and sign in to apply changes.
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  trackGrowthEvent('activation_auth_open', {
                    symbol: activeSymbol,
                    meta: { trigger: 'bot_controls_banner' },
                  });
                  useStore
                    .getState()
                    .openAuthModal('Sign in to customize multi-agent bot regimes and liquidity parameters.');
                }}
              >
                Sign In to Edit
              </Button>
            </div>
          )}
          {errorMsg && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMsg}
            </div>
          )}
          {/* 1. Regime Presets */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Market Regime Presets
              </Label>
              <span className="text-xs text-muted-foreground">
                Total Bot Orders: <strong className="font-mono">{runtime?.totalOrdersPlaced ?? 0}</strong>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {REGIME_LIST.map((r) => {
                const preset = REGIME_PRESETS[r];
                const isSelected = cfg.regime === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => handleApplyRegime(r)}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      isSelected
                        ? 'border-primary bg-primary/10 ring-1 ring-primary'
                        : 'hover:border-muted-foreground/40 hover:bg-muted/40'
                    }`}
                  >
                    <div className="text-xs font-semibold">{preset.label}</div>
                    <div className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                      {preset.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <Separator />

          {/* 2. Global Pricing & Microstructure Sliders */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-primary" />
              <h3 className="text-sm font-semibold">Global Pricing &amp; Microstructure Dynamics</h3>
            </div>

            <div className="grid grid-cols-1 gap-4 rounded-lg border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-3">
              {/* Drift */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">Directional Drift (bps/tick)</span>
                  <span className="flex items-center gap-1 font-mono font-semibold">
                    {cfg.driftBpsPerTick > 0 ? (
                      <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
                    ) : cfg.driftBpsPerTick < 0 ? (
                      <TrendingDown className="h-3.5 w-3.5 text-rose-500" />
                    ) : null}
                    {cfg.driftBpsPerTick > 0 ? `+${cfg.driftBpsPerTick}` : cfg.driftBpsPerTick} bps
                  </span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  step={1}
                  value={cfg.driftBpsPerTick}
                  onChange={(e) =>
                    handleUpdateConfig({ driftBpsPerTick: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
                <div className="flex justify-between text-[10px] text-muted-foreground">
                  <span>-50 (Crash)</span>
                  <span>0 (Neutral)</span>
                  <span>+50 (Moon)</span>
                </div>
              </div>

              {/* Volatility */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">Volatility Multiplier</span>
                  <span className="font-mono font-semibold">{cfg.volatilityMultiplier.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={5.0}
                  step={0.1}
                  value={cfg.volatilityMultiplier}
                  onChange={(e) =>
                    handleUpdateConfig({ volatilityMultiplier: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
                <div className="flex justify-between text-[10px] text-muted-foreground">
                  <span>0.2x (Calm)</span>
                  <span>1.0x</span>
                  <span>5.0x (Wild)</span>
                </div>
              </div>

              {/* Spread */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">MM Base Spread (ticks)</span>
                  <span className="font-mono font-semibold">{cfg.spreadTicks} ticks</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={30}
                  step={1}
                  value={cfg.spreadTicks}
                  onChange={(e) => handleUpdateConfig({ spreadTicks: Number(e.target.value) })}
                  className="w-full accent-primary"
                />
                <div className="flex justify-between text-[10px] text-muted-foreground">
                  <span>1 (Tight)</span>
                  <span>15</span>
                  <span>30 (Wide)</span>
                </div>
              </div>

              {/* Inventory Skew */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">Inventory Skew Factor</span>
                  <span className="font-mono font-semibold">{cfg.inventorySkewFactor.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={cfg.inventorySkewFactor}
                  onChange={(e) =>
                    handleUpdateConfig({ inventorySkewFactor: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
                <div className="flex justify-between text-[10px] text-muted-foreground">
                  <span>0 (Ignore Inv)</span>
                  <span>1.0</span>
                  <span>2.0 (Aggressive Skew)</span>
                </div>
              </div>

              {/* Tick Speed */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">Simulation Speed (ms/tick)</span>
                  <span className="font-mono font-semibold">{cfg.intervalMs} ms</span>
                </div>
                <input
                  type="range"
                  min={150}
                  max={2500}
                  step={50}
                  value={cfg.intervalMs}
                  onChange={(e) => handleUpdateConfig({ intervalMs: Number(e.target.value) })}
                  className="w-full accent-primary"
                />
                <div className="flex justify-between text-[10px] text-muted-foreground">
                  <span>150ms (Fast)</span>
                  <span>1000ms</span>
                  <span>2500ms (Slow)</span>
                </div>
              </div>

              {/* Fair Value Override */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">Fair Value ({activeSymbol})</span>
                  <span className="font-mono text-muted-foreground">Base: {basePrice}</span>
                </div>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    step="0.05"
                    placeholder={`${basePrice}`}
                    value={fairValueInput}
                    onChange={(e) => setFairValueInput(e.target.value)}
                    className="h-8 text-xs font-mono"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-8 px-2.5 text-xs"
                    onClick={() => {
                      const val = Number(fairValueInput);
                      handleUpdateConfig({
                        fairValueOverrides: {
                          [activeSymbol]: Number.isFinite(val) && val > 0 ? val : 0,
                        },
                      });
                    }}
                  >
                    Set
                  </Button>
                </div>
              </div>
            </div>
          </section>

          <Separator />

          {/* 3. Per-Persona Controls */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">
              Bot Personas &amp; Fine Pricing Controls
            </h3>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {PERSONA_ORDER.map((personaId) => {
                const meta = BOT_PERSONA_META[personaId];
                const pCfg = cfg.personas[personaId];
                const count = runtime?.personaOrderCounts[personaId] ?? 0;

                return (
                  <div
                    key={personaId}
                    className={`rounded-lg border p-3.5 transition ${
                      pCfg.enabled ? 'bg-card' : 'bg-muted/30 opacity-70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold">{meta.label}</span>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {meta.userId}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {meta.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">
                          {count} ord
                        </span>
                        <Button
                          size="sm"
                          variant={pCfg.enabled ? 'default' : 'outline'}
                          className="h-7 px-2.5 text-xs"
                          onClick={() =>
                            handleUpdatePersona(personaId, { enabled: !pCfg.enabled })
                          }
                        >
                          {pCfg.enabled ? 'ON' : 'OFF'}
                        </Button>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                      {/* Activity Weight */}
                      <div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Activity</span>
                          <span className="font-mono">{pCfg.weight}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={pCfg.weight}
                          onChange={(e) =>
                            handleUpdatePersona(personaId, { weight: Number(e.target.value) })
                          }
                          className="w-full accent-primary"
                        />
                      </div>

                      {/* Buy/Sell Bias */}
                      <div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Buy / Sell Bias</span>
                          <span className="font-mono">
                            {pCfg.buyBiasPct}% Buy
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={pCfg.buyBiasPct}
                          onChange={(e) =>
                            handleUpdatePersona(personaId, {
                              buyBiasPct: Number(e.target.value),
                            })
                          }
                          className="w-full accent-primary"
                        />
                      </div>

                      {/* Aggression */}
                      <div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Aggression (Market %)</span>
                          <span className="font-mono">{pCfg.aggressionPct}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={pCfg.aggressionPct}
                          onChange={(e) =>
                            handleUpdatePersona(personaId, {
                              aggressionPct: Number(e.target.value),
                            })
                          }
                          className="w-full accent-primary"
                        />
                      </div>

                      {/* Price Offset */}
                      <div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Price Offset (ticks)</span>
                          <span className="font-mono">
                            {pCfg.priceOffsetTicks > 0
                              ? `+${pCfg.priceOffsetTicks}`
                              : pCfg.priceOffsetTicks}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-20}
                          max={20}
                          value={pCfg.priceOffsetTicks}
                          onChange={(e) =>
                            handleUpdatePersona(personaId, {
                              priceOffsetTicks: Number(e.target.value),
                            })
                          }
                          className="w-full accent-primary"
                        />
                      </div>

                      {/* Min/Max Qty */}
                      <div className="col-span-2 flex items-center gap-3 pt-1">
                        <span className="text-muted-foreground">Order Size (lots):</span>
                        <div className="flex items-center gap-1.5">
                          <Input
                            type="number"
                            min={1}
                            value={pCfg.minQty}
                            onChange={(e) =>
                              handleUpdatePersona(personaId, {
                                minQty: Math.max(1, Number(e.target.value)),
                              })
                            }
                            className="h-7 w-20 font-mono text-xs"
                          />
                          <span className="text-muted-foreground">to</span>
                          <Input
                            type="number"
                            min={1}
                            value={pCfg.maxQty}
                            onChange={(e) =>
                              handleUpdatePersona(personaId, {
                                maxQty: Math.max(pCfg.minQty, Number(e.target.value)),
                              })
                            }
                            className="h-7 w-20 font-mono text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. Live Bot Activity Tape */}
          {runtime && runtime.recentActions.length > 0 && (
            <>
              <Separator />
              <section className="space-y-2">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-primary" />
                  <h3 className="text-sm font-semibold">Recent Bot Orders</h3>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
                  {runtime.recentActions.slice(0, 8).map((a, idx) => (
                    <div
                      key={`${a.timestamp}-${idx}`}
                      className="flex items-center justify-between rounded border bg-muted/20 px-2.5 py-1.5 font-mono text-[11px]"
                    >
                      <span className="font-semibold">
                        {BOT_PERSONA_META[a.persona].shortLabel}
                      </span>
                      <span
                        className={
                          a.side === 'buy' ? 'text-emerald-500' : 'text-rose-500'
                        }
                      >
                        {a.side.toUpperCase()} {a.quantity}
                      </span>
                      <span className="text-muted-foreground">
                        {a.symbol} @{a.price.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
