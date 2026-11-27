import { useMemo } from "react";
import { Settings2 } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import { DEFAULT_ENGINE_LAB_CONFIG } from "@orderbook/shared";
import { useStore } from "../store";
import { formatInstrumentPrice, getCurrencySymbol } from "../lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";

const chartConfig = {
  price: {
    label: "Price",
    color: "hsl(var(--primary))",
  },
} satisfies ChartConfig;

function formatPrecisionTime(timestamp?: number, fallback?: string): string {
  if (!timestamp || !Number.isFinite(timestamp)) return fallback ?? "";
  const d = new Date(timestamp);
  const base = d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const ms = String(d.getMilliseconds()).padStart(3, "0");
  return `${base}.${ms}`;
}

export function PriceChart() {
  const priceHistory = useStore((s) => s.priceHistory);
  const activeSymbol = useStore((s) => s.activeSymbol);
  const feedConfig = useStore(
    (s) => s.engineLabConfig.feed ?? DEFAULT_ENGINE_LAB_CONFIG.feed,
  );
  const openEngineLab = useStore((s) => s.openEngineLab);
  const currency = getCurrencySymbol(activeSymbol);

  const windowSize = feedConfig.chartWindowSize;
  const broadcastIntervalMs = feedConfig.broadcastIntervalMs;

  const chartData = useMemo(() => {
    const sliced = (priceHistory ?? []).slice(-windowSize);
    return sliced.map((item, idx) => ({
      ...item,
      plotIndex: idx,
      preciseTime: formatPrecisionTime(item.timestamp, item.time),
    }));
  }, [priceHistory, windowSize]);

  const latestPoint = chartData[chartData.length - 1];
  const firstPoint = chartData[0];
  const windowDelta =
    latestPoint && firstPoint ? latestPoint.price - firstPoint.price : 0;
  const windowDeltaPct =
    latestPoint && firstPoint && firstPoint.price > 0
      ? (windowDelta / firstPoint.price) * 100
      : 0;

  return (
    <div className="mb-4 border-b pb-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
          {latestPoint ? (
            <>
              <span className="font-semibold text-foreground">
                {formatInstrumentPrice(latestPoint.price, activeSymbol)}
              </span>
              <span
                className={
                  windowDelta > 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : windowDelta < 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-muted-foreground"
                }
              >
                {windowDelta >= 0 ? "+" : ""}
                {windowDelta.toFixed(2)} ({windowDeltaPct >= 0 ? "+" : ""}
                {windowDeltaPct.toFixed(2)}%)
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">
              {activeSymbol} Trading Window
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
            Window: {chartData.length}/{windowSize} pts
          </Badge>
          <Badge variant="secondary" className="font-mono text-[10px] tabular-nums">
            Feed: {broadcastIntervalMs}ms
          </Badge>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => openEngineLab("feed")}
            className="h-6 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
            title="Configure chart window & WebSocket feed interval"
          >
            <Settings2 className="h-3 w-3" />
            Settings
          </Button>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">
          Waiting for {activeSymbol} trades...
        </div>
      ) : (
        <ChartContainer config={chartConfig} className="h-48 w-full">
          <AreaChart
            data={chartData}
            margin={{
              left: 0,
              right: 8,
              top: 10,
              bottom: 0,
            }}
          >
            <defs>
              <linearGradient id="fillPrice" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="5%"
                  stopColor="var(--color-price)"
                  stopOpacity={0.3}
                />
                <stop
                  offset="95%"
                  stopColor="var(--color-price)"
                  stopOpacity={0}
                />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.5} />
            <XAxis
              type="number"
              dataKey="plotIndex"
              domain={[0, Math.max(windowSize - 1, 1)]}
              allowDataOverflow
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={32}
              tickFormatter={(idx) => chartData[Math.round(Number(idx))]?.time ?? ""}
            />
            <YAxis
              domain={["auto", "auto"]}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              width={56}
              tickFormatter={(value) => `${currency}${value}`}
            />
            {latestPoint && (
              <ReferenceLine
                y={latestPoint.price}
                stroke="var(--color-price)"
                strokeDasharray="3 3"
                strokeOpacity={0.55}
              />
            )}
            <ChartTooltip
              cursor={false}
              content={
                <ChartTooltipContent
                  indicator="line"
                  labelFormatter={(_label, payload) => {
                    const pt = payload?.[0]?.payload as
                      | { preciseTime?: string; time?: string }
                      | undefined;
                    return pt?.preciseTime || pt?.time || "";
                  }}
                  formatter={(value) => (
                    <div className="flex w-full items-center justify-between gap-3">
                      <span className="text-muted-foreground">Price</span>
                      <span className="font-mono font-medium tabular-nums text-foreground">
                        {formatInstrumentPrice(Number(value), activeSymbol)}
                      </span>
                    </div>
                  )}
                />
              }
            />
            <Area
              type="linear"
              dataKey="price"
              stroke="var(--color-price)"
              fill="url(#fillPrice)"
              strokeWidth={2}
              dot={chartData.length <= 2 ? { r: 3 } : false}
              isAnimationActive={false}
            />
          </AreaChart>
        </ChartContainer>
      )}
    </div>
  );
}
