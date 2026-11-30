import { useEffect, useId, useRef, useState } from 'react';
import {
	Film,
	History,
	Pause,
	Play,
	Radio,
	RefreshCw,
	SkipBack,
	SkipForward,
} from 'lucide-react';
import { useStore } from '../store';
import { API_URL } from '../trpc';
import { trackGrowthEvent } from '../lib/growth';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const SPEED_OPTIONS = [0.25, 0.5, 1, 2] as const;

/**
 * Deterministic Time-Travel Replay ("Market Flight Recorder") (NR-03 / S4-02)
 *
 * Uses a native <input type="range"> slider styled per modern-web-guidance (`slider`)
 * with synced `--attr-min`, `--attr-max`, `--control-value` and `aria-valuetext`.
 */
export function TimeTravelScrubber() {
	const activeSymbol = useStore((s) => s.activeSymbol);
	const isPlaybackMode = useStore((s) => s.isPlaybackMode);
	const isPlaying = useStore((s) => s.isPlaying);
	const playbackSpeed = useStore((s) => s.playbackSpeed);
	const replayEvents = useStore((s) => s.replayEvents);
	const replayIndex = useStore((s) => s.replayIndex);
	const replaySummary = useStore((s) => s.replaySummary);
	const enterPlaybackMode = useStore((s) => s.enterPlaybackMode);
	const exitPlaybackMode = useStore((s) => s.exitPlaybackMode);
	const seekReplayIndex = useStore((s) => s.seekReplayIndex);
	const stepReplay = useStore((s) => s.stepReplay);
	const setIsPlaying = useStore((s) => s.setIsPlaying);
	const setPlaybackSpeed = useStore((s) => s.setPlaybackSpeed);

	const [loading, setLoading] = useState(false);
	const [fetchError, setFetchError] = useState<string | null>(null);
	const sliderRef = useRef<HTMLInputElement>(null);
	const sliderId = useId();

	const currentEvent = replayEvents[replayIndex] ?? null;
	const maxIndex = Math.max(0, replayEvents.length - 1);

	// Sync CSS custom properties for native range track fill (WebKit/Blink + Safari fallback)
	useEffect(() => {
		const el = sliderRef.current;
		if (!el) return;
		el.style.setProperty('--attr-min', '0');
		el.style.setProperty('--attr-max', String(maxIndex));
		el.style.setProperty('--control-value', String(replayIndex));
	}, [replayIndex, maxIndex, isPlaybackMode]);

	// Playback loop at selected speed multiplier (0.25x, 0.5x, 1.0x, 2.0x)
	useEffect(() => {
		if (!isPlaybackMode || !isPlaying) return;
		const intervalMs = Math.round(600 / playbackSpeed);
		const timer = setInterval(() => {
			const { replayIndex: idx, replayEvents: evs } = useStore.getState();
			if (idx >= evs.length - 1) {
				setIsPlaying(false);
				return;
			}
			stepReplay(1);
		}, intervalMs);
		return () => clearInterval(timer);
	}, [isPlaybackMode, isPlaying, playbackSpeed, stepReplay, setIsPlaying]);

	const loadReplayStream = async () => {
		setLoading(true);
		setFetchError(null);
		try {
			const res = await fetch(
				`${API_URL}/api/replay/events?symbol=${encodeURIComponent(activeSymbol)}&limit=500`,
			);
			if (!res.ok) {
				throw new Error(`HTTP ${res.status}`);
			}
			const data = await res.json();
			const events = Array.isArray(data.events) ? data.events : [];
			const initialOrders = Array.isArray(data.initialOrders) ? data.initialOrders : [];
			enterPlaybackMode(events, initialOrders);
			trackGrowthEvent('retention_replay', {
				symbol: activeSymbol,
				meta: { eventCount: events.length },
			});
		} catch (err: any) {
			setFetchError(err?.message || 'Failed to load WAL events');
		} finally {
			setLoading(false);
		}
	};

	return (
		<section
			aria-label="Market Flight Recorder Time-Travel Replay"
			className="sticky bottom-0 z-20 border-t bg-background/95 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-background/85"
		>
			{/* Playback Mode Indicator Banner */}
			{isPlaybackMode && (
				<div className="border-b bg-amber-500/15 px-4 py-1.5 text-xs text-amber-900 dark:text-amber-200">
					<div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
						<div className="flex items-center gap-2 font-medium">
							<Film className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
							<span>
								PLAYBACK MODE — Live feed paused for {activeSymbol}
							</span>
							{currentEvent && (
								<Badge variant="outline" className="font-mono text-[11px]">
									Seq #{currentEvent.sequenceNo} · {currentEvent.eventType}
								</Badge>
							)}
						</div>
						<Button
							type="button"
							size="sm"
							variant="outline"
							onClick={exitPlaybackMode}
							className="h-6 gap-1 px-2 text-xs"
						>
							<Radio className="h-3 w-3 text-emerald-500" />
							Resume Live
						</Button>
					</div>
				</div>
			)}

			<div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-2.5">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div className="flex items-center gap-2">
						<History className="h-4 w-4 text-muted-foreground" />
						<span className="text-xs font-semibold tracking-tight">
							Flight Recorder ({activeSymbol})
						</span>
						{!isPlaybackMode ? (
							<Button
								type="button"
								size="sm"
								variant="secondary"
								onClick={loadReplayStream}
								disabled={loading}
								className="h-7 gap-1.5 px-2.5 text-xs"
							>
								<Pause className="h-3 w-3" />
								{loading ? 'Loading WAL…' : 'Pause & Enter Replay'}
							</Button>
						) : (
							<Button
								type="button"
								size="sm"
								variant="ghost"
								onClick={loadReplayStream}
								disabled={loading}
								className="h-7 gap-1 px-2 text-xs"
								title="Reload latest WAL events"
							>
								<RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
								Refresh
							</Button>
						)}
						{fetchError && (
							<span className="text-xs text-destructive">{fetchError}</span>
						)}
					</div>

					{isPlaybackMode && (
						<div className="flex flex-wrap items-center gap-1.5">
							<Button
								type="button"
								size="sm"
								variant="outline"
								onClick={() => {
									setIsPlaying(false);
									stepReplay(-1);
								}}
								disabled={replayIndex <= 0 || replayEvents.length === 0}
								className="h-7 w-7 p-0"
								aria-label="Step backward one event"
							>
								<SkipBack className="h-3.5 w-3.5" />
							</Button>
							<Button
								type="button"
								size="sm"
								variant="default"
								onClick={() => {
									if (replayEvents.length === 0) return;
									if (!isPlaying && replayIndex >= replayEvents.length - 1) {
										seekReplayIndex(0);
									}
									setIsPlaying(!isPlaying);
								}}
								disabled={replayEvents.length === 0}
								className="h-7 gap-1 px-2.5 text-xs"
								aria-label={isPlaying ? 'Pause replay' : 'Play replay'}
							>
								{isPlaying ? (
									<>
										<Pause className="h-3.5 w-3.5" />
										Pause
									</>
								) : (
									<>
										<Play className="h-3.5 w-3.5" />
										Play
									</>
								)}
							</Button>
							<Button
								type="button"
								size="sm"
								variant="outline"
								onClick={() => {
									setIsPlaying(false);
									stepReplay(1);
								}}
								disabled={
									replayEvents.length === 0 ||
									replayIndex >= replayEvents.length - 1
								}
								className="h-7 w-7 p-0"
								aria-label="Step forward one event"
							>
								<SkipForward className="h-3.5 w-3.5" />
							</Button>

							<div
								role="group"
								aria-label="Playback speed"
								className="ml-2 flex items-center rounded-md border bg-muted/40 p-0.5"
							>
								{SPEED_OPTIONS.map((spd) => (
									<button
										key={spd}
										type="button"
										onClick={() => setPlaybackSpeed(spd)}
										className={`rounded px-1.5 py-0.5 font-mono text-[11px] transition-colors ${
											playbackSpeed === spd
												? 'bg-primary text-primary-foreground'
												: 'text-muted-foreground hover:text-foreground'
										}`}
									>
										{spd === 1 ? '1.0x' : spd === 2 ? '2.0x' : `${spd}x`}
									</button>
								))}
							</div>
						</div>
					)}
				</div>

				{isPlaybackMode && (
					<div className="flex flex-col gap-1">
						{replayEvents.length === 0 ? (
							<p className="py-1 text-xs text-muted-foreground">
								No WAL events recorded yet for {activeSymbol}. Place or cancel orders to populate the Flight Recorder stream.
							</p>
						) : (
							<>
								<div className="flex items-center gap-3">
									<label
										htmlFor={sliderId}
										className="sr-only"
									>
										Replay timeline sequence scrubber
									</label>
									<input
										ref={sliderRef}
										id={sliderId}
										type="range"
										min={0}
										max={maxIndex}
										step={1}
										value={replayIndex}
										aria-valuetext={
											currentEvent
												? `Sequence ${currentEvent.sequenceNo}, ${currentEvent.eventType}: ${replaySummary}`
												: 'No events'
										}
										onInput={(e) => {
											const target = e.currentTarget;
											target.style.setProperty('--control-value', target.value);
											setIsPlaying(false);
											seekReplayIndex(Number(target.value));
										}}
										onChange={(e) => {
											setIsPlaying(false);
											seekReplayIndex(Number(e.currentTarget.value));
										}}
										className="time-travel-slider flex-1"
									/>
									<span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
										{replayIndex + 1} / {replayEvents.length}
									</span>
								</div>
								<div className="flex flex-wrap items-center justify-between gap-2 text-xs">
									<span className="font-mono text-muted-foreground">
										{replaySummary}
									</span>
									{currentEvent?.createdAt && (
										<span className="font-mono text-[11px] text-muted-foreground">
											{new Date(currentEvent.createdAt).toLocaleTimeString()}
										</span>
									)}
								</div>
							</>
						)}
					</div>
				)}
			</div>
		</section>
	);
}
