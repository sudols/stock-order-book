import { useMemo } from 'react';
import { Activity, Cpu, Database, Wifi } from 'lucide-react';
import {
	Bar,
	BarChart,
	CartesianGrid,
	Cell,
	XAxis,
	YAxis,
} from 'recharts';
import { useStore } from '../store';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
	ChartConfig,
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from '@/components/ui/chart';

const chartConfig = {
	logScore: {
		label: 'Log Scale (µs)',
		color: 'hsl(var(--primary))',
	},
} satisfies ChartConfig;

/**
 * Dual-Engine Latency Telemetry Cockpit (NR-04 / S4-03)
 *
 * Contrasts nanosecond/microsecond in-memory RAM matching against millisecond
 * PostgreSQL ACID settlement and WebSocket network transport latency.
 */
export function LatencyCockpit() {
	const telemetrySamples = useStore((s) => s.telemetrySamples);
	const activeSymbol = useStore((s) => s.activeSymbol);
	const latestSocketRttMs = useStore((s) => s.latestSocketRttMs);

	const stats = useMemo(() => {
		const symbolSamples = telemetrySamples.filter((s) => s.symbol === activeSymbol);
		const pool = symbolSamples.length > 0 ? symbolSamples : telemetrySamples;
		if (pool.length === 0) {
			return {
				count: 0,
				avgMatchUs: 0,
				avgDbMs: 0,
				avgNetMs: latestSocketRttMs !== null ? Number((latestSocketRttMs / 2).toFixed(2)) : 0,
				lastMatchUs: 0,
				lastDbMs: 0,
				lastNetMs: 0,
				slowdownFactor: 0,
			};
		}

		const count = pool.length;
		const sumMatchUs = pool.reduce((acc, s) => acc + s.matchingLatencyUs, 0);
		const sumDbMs = pool.reduce((acc, s) => acc + s.dbSettlementLatencyMs, 0);
		const sumNetMs = pool.reduce((acc, s) => acc + (s.networkLatencyMs ?? 0), 0);

		const avgMatchUs = Number((sumMatchUs / count).toFixed(2));
		const avgDbMs = Number((sumDbMs / count).toFixed(2));
		const avgNetMs = Number((sumNetMs / count).toFixed(2));

		const matchMs = avgMatchUs / 1000;
		const slowdownFactor = matchMs > 0 && avgDbMs > 0 ? Math.round(avgDbMs / matchMs) : 0;

		return {
			count,
			avgMatchUs,
			avgDbMs,
			avgNetMs,
			lastMatchUs: pool[0].matchingLatencyUs,
			lastDbMs: pool[0].dbSettlementLatencyMs,
			lastNetMs: pool[0].networkLatencyMs ?? 0,
			slowdownFactor,
		};
	}, [telemetrySamples, activeSymbol, latestSocketRttMs]);

	const chartData = useMemo(() => {
		const ramUs = Math.max(0.1, stats.avgMatchUs);
		const dbUs = Math.max(0.1, stats.avgDbMs * 1000);
		const netUs = Math.max(0.1, stats.avgNetMs * 1000);
		return [
			{
				stage: 'RAM Match',
				rawLabel: `${stats.avgMatchUs.toFixed(2)} µs`,
				logScore: Number(Math.log10(ramUs + 1).toFixed(2)),
				fill: '#10b981',
			},
			{
				stage: 'DB ACID',
				rawLabel: `${stats.avgDbMs.toFixed(2)} ms`,
				logScore: Number(Math.log10(dbUs + 1).toFixed(2)),
				fill: '#f59e0b',
			},
			{
				stage: 'Network',
				rawLabel: `${stats.avgNetMs.toFixed(2)} ms`,
				logScore: Number(Math.log10(netUs + 1).toFixed(2)),
				fill: '#3b82f6',
			},
		];
	}, [stats]);

	return (
		<Card>
			<CardHeader className="pb-2">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div className="flex items-center gap-2">
						<Activity className="h-4 w-4 text-primary" />
						<CardTitle className="text-sm font-semibold">
							Dual-Engine Latency Cockpit
						</CardTitle>
					</div>
					<Badge variant="outline" className="font-mono text-[11px] tabular-nums">
						{stats.count} {stats.count === 1 ? 'trade' : 'trades'} sampled
					</Badge>
				</div>
			</CardHeader>
			<CardContent className="space-y-3">
				<div className="grid grid-cols-3 gap-2">
					<div className="rounded-md border bg-emerald-500/5 p-2">
						<div className="flex items-center gap-1 text-[11px] text-muted-foreground">
							<Cpu className="h-3 w-3 text-emerald-600" />
							<span>RAM Match</span>
						</div>
						<div className="mt-1 font-mono text-sm font-semibold tabular-nums text-emerald-600">
							{stats.avgMatchUs.toFixed(2)} µs
						</div>
						<div className="font-mono text-[10px] text-muted-foreground tabular-nums">
							Last: {stats.lastMatchUs.toFixed(2)} µs
						</div>
					</div>

					<div className="rounded-md border bg-amber-500/5 p-2">
						<div className="flex items-center gap-1 text-[11px] text-muted-foreground">
							<Database className="h-3 w-3 text-amber-600" />
							<span>DB Commit</span>
						</div>
						<div className="mt-1 font-mono text-sm font-semibold tabular-nums text-amber-600">
							{stats.avgDbMs.toFixed(2)} ms
						</div>
						<div className="font-mono text-[10px] text-muted-foreground tabular-nums">
							Last: {stats.lastDbMs.toFixed(2)} ms
						</div>
					</div>

					<div className="rounded-md border bg-blue-500/5 p-2">
						<div className="flex items-center gap-1 text-[11px] text-muted-foreground">
							<Wifi className="h-3 w-3 text-blue-600" />
							<span>WS Transit</span>
						</div>
						<div className="mt-1 font-mono text-sm font-semibold tabular-nums text-blue-600">
							{stats.avgNetMs.toFixed(2)} ms
						</div>
						<div className="font-mono text-[10px] text-muted-foreground tabular-nums">
							Last: {stats.lastNetMs.toFixed(2)} ms
						</div>
					</div>
				</div>

				<div className="rounded-md border bg-muted/20 p-2">
					<div className="mb-1 flex items-center justify-between text-[11px] text-muted-foreground">
						<span>Log₁₀ Latency Contrast (µs scale)</span>
						{stats.slowdownFactor > 0 && (
							<span className="font-mono font-medium text-foreground">
								ACID DB is ~{stats.slowdownFactor.toLocaleString()}× slower than RAM
							</span>
						)}
					</div>
					<ChartContainer config={chartConfig} className="h-28 w-full">
						<BarChart
							data={chartData}
							layout="vertical"
							margin={{ left: 6, right: 16, top: 4, bottom: 4 }}
						>
							<CartesianGrid horizontal={false} strokeDasharray="3 3" opacity={0.4} />
							<XAxis type="number" domain={[0, 5]} hide />
							<YAxis
								type="category"
								dataKey="stage"
								tickLine={false}
								axisLine={false}
								width={72}
								tick={{ fontSize: 11 }}
							/>
							<ChartTooltip
								cursor={false}
								content={
									<ChartTooltipContent
										formatter={(_value, _name, item) => (
											<span className="font-mono text-xs">
												{item?.payload?.rawLabel}
											</span>
										)}
									/>
								}
							/>
							<Bar dataKey="logScore" radius={[0, 4, 4, 0]} isAnimationActive={false}>
								{chartData.map((entry) => (
									<Cell key={entry.stage} fill={entry.fill} />
								))}
							</Bar>
						</BarChart>
					</ChartContainer>
				</div>
			</CardContent>
		</Card>
	);
}
