import React, { useMemo, useState } from 'react';
import {
  Gauge,
  HeartPulse,
  Plus,
  TrendingDown,
  TrendingUp,
  Users,
  UserCheck,
} from 'lucide-react';
import type { Player, TrainingSessionLog } from '../types';
import {
  buildWeeklyProgressSeries,
  type WeeklyProgressBucket,
} from '../utils/weeklyProgress';

type SpeedMetricMode = 'sprint_20m' | 'shuttle_split' | 'beat_cap';

interface WeeklyProgressChartsProps {
  trainingLogs: TrainingSessionLog[];
  connectedPlayer: Player | null;
  teamName?: string;
  onQuickLogSprint?: (params: {
    seconds: number;
    date: string;
    player: Player | null;
  }) => void;
}

const CHART_W = 540;
const CHART_H = 196;
const PAD_L = 44;
const PAD_R = 18;
const PAD_T = 20;
const PAD_B = 34;
const PLOT_W = CHART_W - PAD_L - PAD_R;
const PLOT_H = CHART_H - PAD_T - PAD_B;

function mapX(idx: number, count: number): number {
  if (count <= 1) return PAD_L + PLOT_W / 2;
  return PAD_L + (idx / (count - 1)) * PLOT_W;
}

function mapY(value: number, min: number, max: number): number {
  const span = Math.max(1e-6, max - min);
  const ratio = Math.min(1, Math.max(0, (value - min) / span));
  return PAD_T + PLOT_H - ratio * PLOT_H;
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  return points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
}

export default function WeeklyProgressCharts({
  trainingLogs,
  connectedPlayer,
  teamName,
  onQuickLogSprint,
}: WeeklyProgressChartsProps) {
  const [scope, setScope] = useState<'player' | 'team'>(() =>
    connectedPlayer ? 'player' : 'team'
  );
  const [weeksCount, setWeeksCount] = useState<6 | 8 | 12>(8);
  const [selectedSpeedMode, setSelectedSpeedMode] = useState<SpeedMetricMode | null>(null);
  const [hoveredWeekIdx, setHoveredWeekIdx] = useState<number | null>(null);

  // Quick 20m Sprint entry state (real coach measurement input)
  const [sprintInput, setSprintInput] = useState<string>('');
  const [sprintDate, setSprintDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );

  const effectiveScope: 'player' | 'team' =
    scope === 'player' && connectedPlayer ? 'player' : 'team';

  const series = useMemo(
    () =>
      buildWeeklyProgressSeries({
        trainingLogs,
        playerId: effectiveScope === 'player' ? connectedPlayer?.id : null,
        weeksCount,
      }),
    [trainingLogs, effectiveScope, connectedPlayer?.id, weeksCount]
  );

  // Auto-select the speed series that currently has recorded data unless user explicitly clicked a mode
  const resolvedSpeedMode: SpeedMetricMode = useMemo(() => {
    if (selectedSpeedMode) return selectedSpeedMode;
    const hasSprint = series.buckets.some((b) => b.bestSprint20mSec !== null);
    if (hasSprint) return 'sprint_20m';
    const hasShuttle = series.buckets.some((b) => b.avgShuttleSec !== null);
    if (hasShuttle) return 'shuttle_split';
    const hasBeatCap = series.buckets.some((b) => b.beatCapPct !== null);
    if (hasBeatCap) return 'beat_cap';
    return 'sprint_20m';
  }, [selectedSpeedMode, series.buckets]);

  const activeHoverIdx =
    hoveredWeekIdx !== null && hoveredWeekIdx >= 0 && hoveredWeekIdx < series.buckets.length
      ? hoveredWeekIdx
      : null;

  const activeWeek: WeeklyProgressBucket | null =
    activeHoverIdx !== null
      ? series.buckets[activeHoverIdx]
      : series.delta.latestWeek || series.buckets[series.buckets.length - 1] || null;

  // --- Heart Rate SVG Scaling ---
  const hrBounds = useMemo(() => {
    const vals: number[] = [];
    series.buckets.forEach((b) => {
      if (b.avgHrBpm !== null) vals.push(b.avgHrBpm);
      if (b.peakHrBpm !== null) vals.push(b.peakHrBpm);
      if (b.restAvgHrBpm !== null) vals.push(b.restAvgHrBpm);
    });
    if (vals.length === 0) return { min: 100, max: 200 };
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const paddedMin = Math.max(50, Math.floor((rawMin - 12) / 10) * 10);
    const paddedMax = Math.min(220, Math.ceil((rawMax + 12) / 10) * 10);
    return paddedMax - paddedMin < 30
      ? { min: Math.max(50, paddedMin - 15), max: Math.min(220, paddedMax + 15) }
      : { min: paddedMin, max: paddedMax };
  }, [series.buckets]);

  const hrAvgPts = useMemo(
    () =>
      series.buckets
        .map((b, i) =>
          b.avgHrBpm !== null
            ? {
                idx: i,
                x: mapX(i, series.buckets.length),
                y: mapY(b.avgHrBpm, hrBounds.min, hrBounds.max),
                val: b.avgHrBpm,
                bucket: b,
              }
            : null
        )
        .filter((p): p is NonNullable<typeof p> => p !== null),
    [series.buckets, hrBounds]
  );

  const hrPeakPts = useMemo(
    () =>
      series.buckets
        .map((b, i) =>
          b.peakHrBpm !== null
            ? {
                idx: i,
                x: mapX(i, series.buckets.length),
                y: mapY(b.peakHrBpm, hrBounds.min, hrBounds.max),
                val: b.peakHrBpm,
              }
            : null
        )
        .filter((p): p is NonNullable<typeof p> => p !== null),
    [series.buckets, hrBounds]
  );

  const hrRestPts = useMemo(
    () =>
      series.buckets
        .map((b, i) =>
          b.restAvgHrBpm !== null
            ? {
                idx: i,
                x: mapX(i, series.buckets.length),
                y: mapY(b.restAvgHrBpm, hrBounds.min, hrBounds.max),
                val: b.restAvgHrBpm,
              }
            : null
        )
        .filter((p): p is NonNullable<typeof p> => p !== null),
    [series.buckets, hrBounds]
  );

  const hrAvgPath = buildSmoothPath(hrAvgPts);
  const hrPeakPath = buildSmoothPath(hrPeakPts);
  const hrAreaPath =
    hrAvgPts.length >= 2
      ? `${hrAvgPath} L ${hrAvgPts[hrAvgPts.length - 1].x.toFixed(1)} ${PAD_T + PLOT_H} L ${hrAvgPts[0].x.toFixed(1)} ${PAD_T + PLOT_H} Z`
      : '';

  // --- Speed / Shuttle Scaling ---
  const speedPointsRaw = useMemo(
    () =>
      series.buckets.map((b, i) => {
        const value =
          resolvedSpeedMode === 'sprint_20m'
            ? b.bestSprint20mSec
            : resolvedSpeedMode === 'shuttle_split'
              ? b.avgShuttleSec
              : b.beatCapPct;
        return { idx: i, value, bucket: b };
      }),
    [series.buckets, resolvedSpeedMode]
  );

  const speedBounds = useMemo(() => {
    if (resolvedSpeedMode === 'beat_cap') return { min: 0, max: 100 };
    const vals = speedPointsRaw
      .map((p) => p.value)
      .filter((v): v is number => v !== null);
    if (vals.length === 0) {
      return resolvedSpeedMode === 'sprint_20m'
        ? { min: 2.8, max: 4.2 }
        : { min: 20, max: 70 };
    }
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const step = resolvedSpeedMode === 'sprint_20m' ? 0.2 : 5;
    const min = Math.max(0, Math.floor((rawMin - step) / step) * step);
    const max = Math.ceil((rawMax + step) / step) * step;
    return max - min < step * 2 ? { min, max: min + step * 2 } : { min, max };
  }, [speedPointsRaw, resolvedSpeedMode]);

  const speedPts = useMemo(
    () =>
      speedPointsRaw
        .filter((p): p is { idx: number; value: number; bucket: WeeklyProgressBucket } => p.value !== null)
        .map((p) => ({
          idx: p.idx,
          x: mapX(p.idx, series.buckets.length),
          y: mapY(p.value, speedBounds.min, speedBounds.max),
          val: p.value,
          bucket: p.bucket,
        })),
    [speedPointsRaw, series.buckets.length, speedBounds]
  );

  const speedLinePath = buildSmoothPath(speedPts);
  const speedAreaPath =
    speedPts.length >= 2
      ? `${speedLinePath} L ${speedPts[speedPts.length - 1].x.toFixed(1)} ${PAD_T + PLOT_H} L ${speedPts[0].x.toFixed(1)} ${PAD_T + PLOT_H} Z`
      : '';

  const latestSpeedVal = speedPts.length > 0 ? speedPts[speedPts.length - 1].val : null;
  const prevSpeedVal = speedPts.length >= 2 ? speedPts[speedPts.length - 2].val : null;
  const speedDelta =
    latestSpeedVal !== null && prevSpeedVal !== null
      ? Number((latestSpeedVal - prevSpeedVal).toFixed(resolvedSpeedMode === 'sprint_20m' ? 2 : 1))
      : null;

  const formatSpeedVal = (val: number | null) => {
    if (val === null) return '--';
    if (resolvedSpeedMode === 'sprint_20m') return `${val.toFixed(2)}s`;
    if (resolvedSpeedMode === 'shuttle_split') return `${val.toFixed(1)}s`;
    return `${Math.round(val)}%`;
  };

  const handleCommitQuickSprint = () => {
    if (!onQuickLogSprint) return;
    const parsed = parseFloat(sprintInput);
    if (!Number.isFinite(parsed) || parsed < 1.8 || parsed > 12.0) return;
    onQuickLogSprint({
      seconds: Number(parsed.toFixed(2)),
      date: sprintDate || new Date().toISOString().slice(0, 10),
      player: effectiveScope === 'player' ? connectedPlayer : null,
    });
    setSprintInput('');
  };

  const xAxisTickStep = weeksCount >= 12 ? 2 : 1;

  return (
    <section
      id="week-on-week-progress"
      className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-5"
    >
      {/* Top Header & Scope / Time Window Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-500 flex items-center gap-2">
            <span>Weekly Athlete Progression</span>
            <span aria-hidden="true">·</span>
            <span>Heart Rate &amp; Speed</span>
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5">
            Week-on-Week Progress Graphs
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Player vs Squad Switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              disabled={!connectedPlayer}
              onClick={() => setScope('player')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap ${
                effectiveScope === 'player'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>
                {connectedPlayer
                  ? `#${connectedPlayer.number} ${connectedPlayer.name}`
                  : 'No Player'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setScope('team')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                effectiveScope === 'team'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{teamName || 'Squad'} Average</span>
            </button>
          </div>

          {/* Week Window Selector */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {([6, 8, 12] as const).map((wk) => (
              <button
                key={wk}
                type="button"
                onClick={() => setWeeksCount(wk)}
                className={`min-h-[36px] px-2.5 rounded-lg text-xs font-mono tabular-nums font-bold transition cursor-pointer whitespace-nowrap ${
                  weeksCount === wk
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {wk}W
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Quick 20m Sprint / Speed Entry Strip */}
      {onQuickLogSprint && (
        <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-700">
            <span className="font-extrabold text-slate-900">Record Speed Split:</span>{' '}
            <span>
              Log a timed 20m sprint (seconds) to chart speed improvement week on week alongside Apple Watch heart rates.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <input
              type="date"
              value={sprintDate}
              onChange={(e) => setSprintDate(e.target.value)}
              aria-label="Speed check date"
              className="min-h-[38px] px-2.5 rounded-xl bg-white border border-slate-200 text-xs font-mono font-bold text-slate-800"
            />
            <input
              type="number"
              step="0.01"
              min="1.80"
              max="12.00"
              value={sprintInput}
              onChange={(e) => setSprintInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCommitQuickSprint();
                }
              }}
              placeholder="20m sec (e.g. 3.18)"
              aria-label="20m Sprint Time in seconds"
              className="w-36 min-h-[38px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-mono tabular-nums font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
            <button
              type="button"
              onClick={handleCommitQuickSprint}
              disabled={
                !sprintInput ||
                Number.isNaN(parseFloat(sprintInput)) ||
                parseFloat(sprintInput) < 1.8 ||
                parseFloat(sprintInput) > 12.0
              }
              className="min-h-[38px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Speed</span>
            </button>
          </div>
        </div>
      )}

      {/* Dual Week-on-Week Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* CHART 1: HEART RATE PROGRESS (WEEK ON WEEK) */}
        <div className="rounded-2xl bg-slate-950 text-white p-5 border border-slate-800 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-rose-400">
                <HeartPulse className="w-4 h-4 shrink-0" />
                <span>Heart Rate Progress (Week on Week)</span>
              </div>
              <div className="flex items-baseline gap-3 mt-1.5 flex-wrap">
                <span className="font-mono tabular-nums text-2xl font-black text-white">
                  {activeWeek?.avgHrBpm != null ? `${activeWeek.avgHrBpm} BPM` : '-- BPM'}
                </span>
                <span className="font-mono tabular-nums text-xs text-rose-300 font-bold">
                  Peak {activeWeek?.peakHrBpm != null ? `${activeWeek.peakHrBpm}` : '--'}
                </span>
                {series.delta.hrAvgDelta !== null && (
                  <span
                    className={`inline-flex items-center gap-1 font-mono tabular-nums text-xs font-bold ${
                      series.delta.hrAvgDelta <= 0 ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {series.delta.hrAvgDelta <= 0 ? (
                      <TrendingDown className="w-3.5 h-3.5" />
                    ) : (
                      <TrendingUp className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {series.delta.hrAvgDelta > 0 ? '+' : ''}
                      {series.delta.hrAvgDelta} bpm WoW
                    </span>
                  </span>
                )}
              </div>
            </div>

            <div className="text-right text-[11px] font-mono tabular-nums text-slate-400 space-y-0.5 shrink-0">
              <div className="flex items-center justify-end gap-1.5">
                <span className="w-2.5 h-0.5 bg-rose-500 inline-block" />
                <span>Avg</span>
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <span className="w-2.5 h-0.5 bg-rose-300 inline-block border-t border-dashed border-rose-300" />
                <span>Peak</span>
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                <span>Rest Avg</span>
              </div>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${CHART_W} ${CHART_H}`}
              className="w-full h-52 block select-none"
              role="img"
              aria-label="Week on week heart rate progress graph"
            >
              <defs>
                <linearGradient id="iiqWeeklyHrArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#F43F5E" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Y-Axis Gridlines */}
              {[0, 0.33, 0.66, 1].map((frac, gIdx) => {
                const tickVal = Math.round(
                  hrBounds.min + frac * (hrBounds.max - hrBounds.min)
                );
                const y = mapY(tickVal, hrBounds.min, hrBounds.max);
                return (
                  <g key={gIdx}>
                    <line
                      x1={PAD_L}
                      y1={y}
                      x2={CHART_W - PAD_R}
                      y2={y}
                      stroke="rgba(148,163,184,0.14)"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={PAD_L - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="#94A3B8"
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      {tickVal}
                    </text>
                  </g>
                );
              })}

              {/* Hover Vertical Indicator */}
              {activeHoverIdx !== null && (
                <line
                  x1={mapX(activeHoverIdx, series.buckets.length)}
                  y1={PAD_T}
                  x2={mapX(activeHoverIdx, series.buckets.length)}
                  y2={PAD_T + PLOT_H}
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="1.5"
                />
              )}

              {/* Area & Lines */}
              {hrAreaPath && <path d={hrAreaPath} fill="url(#iiqWeeklyHrArea)" />}
              {hrPeakPath && (
                <path
                  d={hrPeakPath}
                  fill="none"
                  stroke="#FDA4AF"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                />
              )}
              {hrAvgPath && (
                <path
                  d={hrAvgPath}
                  fill="none"
                  stroke="#F43F5E"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Week X-Axis Labels + Interactive Columns */}
              {series.buckets.map((bucket, idx) => {
                const x = mapX(idx, series.buckets.length);
                const showLabel =
                  idx % xAxisTickStep === 0 || idx === series.buckets.length - 1;
                const isSelected = activeHoverIdx === idx;
                return (
                  <g
                    key={bucket.weekStart}
                    onMouseEnter={() => setHoveredWeekIdx(idx)}
                    onMouseLeave={() => setHoveredWeekIdx(null)}
                    onClick={() =>
                      setHoveredWeekIdx((cur) => (cur === idx ? null : idx))
                    }
                    className="cursor-pointer"
                  >
                    <rect
                      x={x - PLOT_W / (series.buckets.length * 2)}
                      y={PAD_T}
                      width={PLOT_W / series.buckets.length}
                      height={PLOT_H + 22}
                      fill="transparent"
                    />
                    {showLabel && (
                      <text
                        x={x}
                        y={CHART_H - 10}
                        textAnchor="middle"
                        fill={isSelected ? '#FFFFFF' : '#94A3B8'}
                        fontSize="10"
                        fontWeight={isSelected ? '800' : '600'}
                        fontFamily="monospace"
                      >
                        {bucket.weekLabel}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Peak Dots */}
              {hrPeakPts.map((pt) => (
                <circle
                  key={`pk-${pt.idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={activeHoverIdx === pt.idx ? 5 : 3.5}
                  fill="#020617"
                  stroke="#FDA4AF"
                  strokeWidth="2"
                  pointerEvents="none"
                />
              ))}

              {/* Rest Recovery HR Dots */}
              {hrRestPts.map((pt) => (
                <circle
                  key={`rst-${pt.idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={activeHoverIdx === pt.idx ? 5 : 3.5}
                  fill="#34D399"
                  stroke="#020617"
                  strokeWidth="1.5"
                  pointerEvents="none"
                />
              ))}

              {/* Avg HR Dots + Callouts */}
              {hrAvgPts.map((pt) => (
                <g key={`avg-${pt.idx}`} pointerEvents="none">
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={activeHoverIdx === pt.idx ? 6.5 : 4.5}
                    fill="#F43F5E"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                  <text
                    x={pt.x}
                    y={pt.y - 10}
                    textAnchor="middle"
                    fill="#FECDD3"
                    fontSize="10"
                    fontWeight="800"
                    fontFamily="monospace"
                  >
                    {pt.val}
                  </text>
                </g>
              ))}

              {/* Empty State Overlay */}
              {hrAvgPts.length === 0 && (
                <text
                  x={CHART_W / 2}
                  y={CHART_H / 2 - 4}
                  textAnchor="middle"
                  fill="#94A3B8"
                  fontSize="12"
                  fontWeight="700"
                >
                  No heart rate sessions logged in this {weeksCount}-week window yet
                </text>
              )}
            </svg>
          </div>
        </div>

        {/* CHART 2: SPEED & SHUTTLE PROGRESS (WEEK ON WEEK) */}
        <div className="rounded-2xl bg-slate-950 text-white p-5 border border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-400">
                <Gauge className="w-4 h-4 shrink-0" />
                <span>
                  Speed Progress (Week on Week) ·{' '}
                  {resolvedSpeedMode === 'beat_cap' ? 'Higher = Better' : 'Lower = Faster'}
                </span>
              </div>
              <div className="flex items-baseline gap-3 mt-1.5 flex-wrap">
                <span className="font-mono tabular-nums text-2xl font-black text-white">
                  {formatSpeedVal(
                    activeWeek
                      ? resolvedSpeedMode === 'sprint_20m'
                        ? activeWeek.bestSprint20mSec
                        : resolvedSpeedMode === 'shuttle_split'
                          ? activeWeek.avgShuttleSec
                          : activeWeek.beatCapPct
                      : latestSpeedVal
                  )}
                </span>
                {speedDelta !== null && (
                  <span
                    className={`inline-flex items-center gap-1 font-mono tabular-nums text-xs font-bold ${
                      (resolvedSpeedMode === 'beat_cap' ? speedDelta >= 0 : speedDelta <= 0)
                        ? 'text-emerald-400'
                        : 'text-amber-300'
                    }`}
                  >
                    {(resolvedSpeedMode === 'beat_cap' ? speedDelta >= 0 : speedDelta <= 0) ? (
                      <TrendingUp className="w-3.5 h-3.5" />
                    ) : (
                      <TrendingDown className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {speedDelta > 0 ? '+' : ''}
                      {resolvedSpeedMode === 'beat_cap' ? `${speedDelta}%` : `${speedDelta}s`} WoW
                    </span>
                  </span>
                )}
              </div>
            </div>

            {/* Metric Sub-Mode Switcher */}
            <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-xl shrink-0">
              {(
                [
                  { id: 'sprint_20m', label: '20m Sprint' },
                  { id: 'shuttle_split', label: 'Shuttle Avg' },
                  { id: 'beat_cap', label: 'Cap %' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedSpeedMode(m.id)}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                    resolvedSpeedMode === m.id
                      ? 'bg-cyan-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${CHART_W} ${CHART_H}`}
              className="w-full h-52 block select-none"
              role="img"
              aria-label="Week on week speed progress graph"
            >
              <defs>
                <linearGradient id="iiqWeeklySpeedArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Y-Axis Gridlines */}
              {[0, 0.33, 0.66, 1].map((frac, gIdx) => {
                const rawTick = speedBounds.min + frac * (speedBounds.max - speedBounds.min);
                const label =
                  resolvedSpeedMode === 'sprint_20m'
                    ? `${rawTick.toFixed(1)}s`
                    : resolvedSpeedMode === 'shuttle_split'
                      ? `${Math.round(rawTick)}s`
                      : `${Math.round(rawTick)}%`;
                const y = mapY(rawTick, speedBounds.min, speedBounds.max);
                return (
                  <g key={gIdx}>
                    <line
                      x1={PAD_L}
                      y1={y}
                      x2={CHART_W - PAD_R}
                      y2={y}
                      stroke="rgba(148,163,184,0.14)"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={PAD_L - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="#94A3B8"
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      {label}
                    </text>
                  </g>
                );
              })}

              {/* Hover Vertical Indicator */}
              {activeHoverIdx !== null && (
                <line
                  x1={mapX(activeHoverIdx, series.buckets.length)}
                  y1={PAD_T}
                  x2={mapX(activeHoverIdx, series.buckets.length)}
                  y2={PAD_T + PLOT_H}
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="1.5"
                />
              )}

              {/* Area & Curve */}
              {speedAreaPath && <path d={speedAreaPath} fill="url(#iiqWeeklySpeedArea)" />}
              {speedLinePath && (
                <path
                  d={speedLinePath}
                  fill="none"
                  stroke="#22D3EE"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Week X-Axis Labels + Interactive Columns */}
              {series.buckets.map((bucket, idx) => {
                const x = mapX(idx, series.buckets.length);
                const showLabel =
                  idx % xAxisTickStep === 0 || idx === series.buckets.length - 1;
                const isSelected = activeHoverIdx === idx;
                return (
                  <g
                    key={bucket.weekStart}
                    onMouseEnter={() => setHoveredWeekIdx(idx)}
                    onMouseLeave={() => setHoveredWeekIdx(null)}
                    onClick={() =>
                      setHoveredWeekIdx((cur) => (cur === idx ? null : idx))
                    }
                    className="cursor-pointer"
                  >
                    <rect
                      x={x - PLOT_W / (series.buckets.length * 2)}
                      y={PAD_T}
                      width={PLOT_W / series.buckets.length}
                      height={PLOT_H + 22}
                      fill="transparent"
                    />
                    {showLabel && (
                      <text
                        x={x}
                        y={CHART_H - 10}
                        textAnchor="middle"
                        fill={isSelected ? '#FFFFFF' : '#94A3B8'}
                        fontSize="10"
                        fontWeight={isSelected ? '800' : '600'}
                        fontFamily="monospace"
                      >
                        {bucket.weekLabel}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Speed Points + Callouts */}
              {speedPts.map((pt) => (
                <g key={`spd-${pt.idx}`} pointerEvents="none">
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={activeHoverIdx === pt.idx ? 6.5 : 4.5}
                    fill="#22D3EE"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                  <text
                    x={pt.x}
                    y={pt.y - 10}
                    textAnchor="middle"
                    fill="#A5F3FC"
                    fontSize="10"
                    fontWeight="800"
                    fontFamily="monospace"
                  >
                    {formatSpeedVal(pt.val)}
                  </text>
                </g>
              ))}

              {/* Empty State Overlay */}
              {speedPts.length === 0 && (
                <text
                  x={CHART_W / 2}
                  y={CHART_H / 2 - 4}
                  textAnchor="middle"
                  fill="#94A3B8"
                  fontSize="12"
                  fontWeight="700"
                >
                  Log a 20m sprint or shuttle split above to chart weekly speed
                </text>
              )}
            </svg>
          </div>
        </div>
      </div>

      {/* Week-by-Week Tabular Breakdown */}
      <div className="overflow-x-auto border border-slate-200 rounded-2xl">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
              <th className="py-2.5 px-3.5 whitespace-nowrap">Week Starting</th>
              <th className="py-2.5 px-3.5 whitespace-nowrap">Avg HR</th>
              <th className="py-2.5 px-3.5 whitespace-nowrap">Peak HR</th>
              <th className="py-2.5 px-3.5 whitespace-nowrap">Work / Rest HR</th>
              <th className="py-2.5 px-3.5 whitespace-nowrap">Best 20m Sprint</th>
              <th className="py-2.5 px-3.5 whitespace-nowrap">Avg Shuttle Split</th>
              <th className="py-2.5 px-3.5 whitespace-nowrap">Beat-Cap %</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
            {[...series.buckets].reverse().map((wk) => {
              const hasAny = wk.hrSessionCount > 0 || wk.speedEntryCount > 0;
              return (
                <tr
                  key={wk.weekStart}
                  className={hasAny ? 'bg-white text-slate-900' : 'bg-slate-50/50 text-slate-400'}
                >
                  <td className="py-2.5 px-3.5 font-sans font-bold whitespace-nowrap">
                    {wk.weekLabel}
                  </td>
                  <td className="py-2.5 px-3.5 font-extrabold text-rose-600">
                    {wk.avgHrBpm != null ? `${wk.avgHrBpm} bpm` : '—'}
                  </td>
                  <td className="py-2.5 px-3.5">
                    {wk.peakHrBpm != null ? `${wk.peakHrBpm} bpm` : '—'}
                  </td>
                  <td className="py-2.5 px-3.5">
                    {wk.workAvgHrBpm != null || wk.restAvgHrBpm != null
                      ? `${wk.workAvgHrBpm ?? '--'} / ${wk.restAvgHrBpm ?? '--'}`
                      : '—'}
                  </td>
                  <td className="py-2.5 px-3.5 font-extrabold text-cyan-700">
                    {wk.bestSprint20mSec != null ? `${wk.bestSprint20mSec.toFixed(2)}s` : '—'}
                  </td>
                  <td className="py-2.5 px-3.5 font-bold text-emerald-700">
                    {wk.avgShuttleSec != null ? `${wk.avgShuttleSec.toFixed(1)}s` : '—'}
                  </td>
                  <td className="py-2.5 px-3.5">
                    {wk.beatCapPct != null ? `${wk.beatCapPct}%` : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
