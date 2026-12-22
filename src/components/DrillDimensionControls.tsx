import React from 'react';
import { FieldViewMode } from '../types';
import {
  Maximize2,
  Minimize2,
  Sliders,
  Ruler,
  Compass,
  CheckCircle2,
  Layers,
  Sparkles,
  RotateCcw,
  Zap,
  Activity
} from 'lucide-react';

interface DrillDimensionControlsProps {
  fieldView: FieldViewMode;
  onFieldViewChange: (view: FieldViewMode) => void;
  lengthM: number;
  onLengthChange: (length: number) => void;
  widthM: number;
  onWidthChange: (width: number) => void;
  showDimensionLines: boolean;
  onToggleDimensionLines: (show: boolean) => void;
  scalePlayers: boolean;
  onToggleScalePlayers: (scale: boolean) => void;
  playerCount?: number;
}

export interface DimensionPreset {
  id: string;
  name: string;
  badge: string;
  lengthM: number;
  widthM: number;
  fieldView: FieldViewMode;
  desc: string;
}

export const AFL_DIMENSION_PRESETS: DimensionPreset[] = [
  {
    id: 'handball_box',
    name: '20m × 20m Handball Box',
    badge: '📦 Congestion',
    lengthM: 20,
    widthM: 20,
    fieldView: 'centre_square',
    desc: 'High-density congestion, rapid 1-touch hands, tackling pressure.',
  },
  {
    id: 'corridor_spread',
    name: '35m × 20m Corridor',
    badge: '🏃 Overlap Run',
    lengthM: 35,
    widthM: 20,
    fieldView: 'centre_square',
    desc: 'Spread & carry, give-and-go handballs, second-effort running.',
  },
  {
    id: 'centre_square',
    name: '50m × 50m Centre Square',
    badge: '🎯 AFL Stoppage',
    lengthM: 50,
    widthM: 50,
    fieldView: 'centre_square',
    desc: 'Official 50m AFL Centre Square for centre bounce clearances & ruck taps.',
  },
  {
    id: 'half_forward',
    name: '75m × 60m Half Forward',
    badge: '⚡ Inside 50',
    lengthM: 75,
    widthM: 60,
    fieldView: 'half',
    desc: 'Forward 50 entries, leading patterns, crumb recovery, and rebound 50s.',
  },
  {
    id: 'full_ground',
    name: '160m × 135m Full Ground',
    badge: '🏟️ Match Sim',
    lengthM: 160,
    widthM: 135,
    fieldView: 'full',
    desc: 'Full AFL oval match simulation, kick-ins, zone defense, end-to-end movement.',
  },
];

export default function DrillDimensionControls({
  fieldView,
  onFieldViewChange,
  lengthM,
  onLengthChange,
  widthM,
  onWidthChange,
  showDimensionLines,
  onToggleDimensionLines,
  scalePlayers,
  onToggleScalePlayers,
  playerCount = 6,
}: DrillDimensionControlsProps) {
  const areaM2 = lengthM * widthM;
  const densityM2 = Math.round(areaM2 / Math.max(1, playerCount));

  // Determine skill & workload profile
  const deliveryType =
    lengthM <= 22 && widthM <= 22
      ? 'Short Quick Hands in Traffic (<12m)'
      : lengthM <= 45
      ? 'Medium Run & Spread Handballs (15–25m)'
      : lengthM <= 85
      ? 'Kicking & Leading into Space (30–45m)'
      : 'End-to-End Territory & Rebound Kicking (50m+)';

  const workloadProfile =
    densityM2 < 80
      ? 'High Anaerobic / Agility & Rapid Change of Direction'
      : densityM2 < 200
      ? 'Repeated High-Speed Running (HSR) & Acceleration'
      : 'Aerobic Capacity / High Workload & Long Transitions';

  const handleApplyPreset = (preset: DimensionPreset) => {
    onLengthChange(preset.lengthM);
    onWidthChange(preset.widthM);
    onFieldViewChange(preset.fieldView);
  };

  return (
    <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[var(--line)] shadow-sm space-y-5">
      {/* Header & Presets Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-sky-100 text-sky-800 rounded-xl">
            <Ruler className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-black text-slate-900 leading-tight">
              Drill Dimensions & Pitch Framing
            </h4>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Interactive AFL Pitch Scaling
            </span>
          </div>
        </div>

        {/* Dimension Lines Toggle */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleDimensionLines(!showDimensionLines)}
            className={`px-3 py-2.5 lg:py-1.5 text-xs font-black rounded-xl transition flex items-center gap-1.5 cursor-pointer touch-manipulation ${
              showDimensionLines
                ? 'bg-sky-500 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>{showDimensionLines ? 'Dimensions: On' : 'Dimensions: Off'}</span>
          </button>
        </div>
      </div>

      {/* Field View Selector (Full, Half, Centre Square, Grid) */}
      <div className="space-y-1.5">
        <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block">
          Field View Perspective
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => onFieldViewChange('centre_square')}
            className={`p-3 lg:p-2.5 rounded-xl border text-xs font-black transition flex flex-col items-center gap-1 text-center cursor-pointer touch-manipulation min-h-[64px] justify-center ${
              fieldView === 'centre_square'
                ? 'border-amber-400 bg-amber-50/80 text-amber-950 ring-2 ring-amber-400/40 shadow-xs'
                : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span className="text-base">🎯</span>
            <span>Centre Square</span>
            <span className="text-[11px] font-bold font-mono tabular-nums text-slate-600">50m × 50m</span>
          </button>

          <button
            type="button"
            onClick={() => onFieldViewChange('half')}
            className={`p-3 lg:p-2.5 rounded-xl border text-xs font-black transition flex flex-col items-center gap-1 text-center cursor-pointer touch-manipulation min-h-[64px] justify-center ${
              fieldView === 'half'
                ? 'border-sky-400 bg-sky-50/80 text-sky-950 ring-2 ring-sky-400/40 shadow-xs'
                : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span className="text-base">⚡</span>
            <span>Half Field</span>
            <span className="text-[11px] font-bold font-mono tabular-nums text-slate-600">85m × 120m</span>
          </button>

          <button
            type="button"
            onClick={() => onFieldViewChange('full')}
            className={`p-3 lg:p-2.5 rounded-xl border text-xs font-black transition flex flex-col items-center gap-1 text-center cursor-pointer touch-manipulation min-h-[64px] justify-center ${
              fieldView === 'full'
                ? 'border-emerald-500 bg-emerald-50/80 text-emerald-950 ring-2 ring-emerald-400/40 shadow-xs'
                : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span className="text-base">🏟️</span>
            <span>Full Ground</span>
            <span className="text-[11px] font-bold font-mono tabular-nums text-slate-600">160m × 135m</span>
          </button>

          <button
            type="button"
            onClick={() => onFieldViewChange('grid')}
            className={`p-3 lg:p-2.5 rounded-xl border text-xs font-black transition flex flex-col items-center gap-1 text-center cursor-pointer touch-manipulation min-h-[64px] justify-center ${
              fieldView === 'grid'
                ? 'border-indigo-400 bg-indigo-50/80 text-indigo-950 ring-2 ring-indigo-400/40 shadow-xs'
                : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span className="text-base">📐</span>
            <span>Tactical Grid</span>
            <span className="text-[11px] font-bold text-slate-600">Metric Grid</span>
          </button>
        </div>
      </div>

      {/* Quick Tactical Presets Pills */}
      <div className="space-y-1.5">
        <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block">
          Quick Tactical AFL Presets
        </label>
        <div className="flex flex-wrap gap-1.5">
          {AFL_DIMENSION_PRESETS.map((p) => {
            const isMatch = lengthM === p.lengthM && widthM === p.widthM && fieldView === p.fieldView;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleApplyPreset(p)}
                className={`px-3 py-2 lg:py-1.5 text-xs font-black rounded-xl transition cursor-pointer touch-manipulation flex items-center gap-1.5 ${
                  isMatch
                    ? 'bg-slate-900 text-amber-400 shadow-sm ring-1 ring-amber-400'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
                title={p.desc}
              >
                <span>{p.badge}</span>
                <span>{p.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sliders & Direct Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
        {/* Length Control */}
        <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-slate-700 flex items-center gap-1.5">
              <span className="text-sky-600 font-extrabold">↔</span>
              <span>Drill Length</span>
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onLengthChange(Math.max(10, lengthM - 5))}
                className="w-9 h-9 lg:w-7 lg:h-7 shrink-0 bg-white border border-slate-300 rounded-lg text-sm lg:text-xs font-black text-slate-700 hover:bg-slate-100 active:bg-slate-200 cursor-pointer touch-manipulation"
              >
                -
              </button>
              <span className="px-2 py-1 sm:py-0.5 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums font-black text-sky-700 min-w-[54px] text-center">
                {lengthM}m
              </span>
              <button
                type="button"
                onClick={() => onLengthChange(Math.min(160, lengthM + 5))}
                className="w-9 h-9 lg:w-7 lg:h-7 shrink-0 bg-white border border-slate-300 rounded-lg text-sm lg:text-xs font-black text-slate-700 hover:bg-slate-100 active:bg-slate-200 cursor-pointer touch-manipulation"
              >
                +
              </button>
            </div>
          </div>
          <input
            type="range"
            min="10"
            max="160"
            step="1"
            value={lengthM}
            onChange={(e) => onLengthChange(parseInt(e.target.value, 10) || 30)}
            className="w-full accent-sky-500 cursor-pointer h-2 bg-slate-200 rounded-lg"
          />
          <div className="flex justify-between text-[11px] font-semibold text-slate-600">
            <span>10m (Tight)</span>
            <span>50m (Centre Sq)</span>
            <span>160m (Full)</span>
          </div>
        </div>

        {/* Width Control */}
        <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-slate-700 flex items-center gap-1.5">
              <span className="text-sky-600 font-extrabold">↕</span>
              <span>Drill Width</span>
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onWidthChange(Math.max(10, widthM - 5))}
                className="w-9 h-9 lg:w-7 lg:h-7 shrink-0 bg-white border border-slate-300 rounded-lg text-sm lg:text-xs font-black text-slate-700 hover:bg-slate-100 active:bg-slate-200 cursor-pointer touch-manipulation"
              >
                -
              </button>
              <span className="px-2 py-1 sm:py-0.5 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums font-black text-sky-700 min-w-[54px] text-center">
                {widthM}m
              </span>
              <button
                type="button"
                onClick={() => onWidthChange(Math.min(135, widthM + 5))}
                className="w-9 h-9 lg:w-7 lg:h-7 shrink-0 bg-white border border-slate-300 rounded-lg text-sm lg:text-xs font-black text-slate-700 hover:bg-slate-100 active:bg-slate-200 cursor-pointer touch-manipulation"
              >
                +
              </button>
            </div>
          </div>
          <input
            type="range"
            min="10"
            max="135"
            step="1"
            value={widthM}
            onChange={(e) => onWidthChange(parseInt(e.target.value, 10) || 20)}
            className="w-full accent-sky-500 cursor-pointer h-2 bg-slate-200 rounded-lg"
          />
          <div className="flex justify-between text-[11px] font-semibold text-slate-600">
            <span>10m (Grid)</span>
            <span>50m (Square)</span>
            <span>135m (Full Oval)</span>
          </div>
        </div>
      </div>

      {/* Scaling Toggle */}
      <div className="flex items-center justify-between p-3 bg-sky-50/60 border border-sky-200/60 rounded-2xl">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-sky-600" />
          <span className="text-xs font-black text-sky-950">
            Scale Station Spacing with Dimensions
          </span>
        </div>
        <button
          type="button"
          onClick={() => onToggleScalePlayers(!scalePlayers)}
          className={`px-3 py-2 lg:py-1 text-xs font-black rounded-lg transition cursor-pointer touch-manipulation ${
            scalePlayers
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-300'
          }`}
        >
          {scalePlayers ? 'Active' : 'Fixed Stations'}
        </button>
      </div>

      {/* Real-time AFL Tactical & Workload Analytics */}
      <div className="p-4 bg-gradient-to-br from-slate-900 to-slate-950 text-white rounded-2xl space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-black uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5" />
            <span>AFL Spatial & Skill Analysis</span>
          </span>
          <span className="text-[11px] font-mono tabular-nums font-black text-sky-300">
            {lengthM}m × {widthM}m ({areaM2.toLocaleString()} m²)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="p-2.5 bg-slate-800/80 rounded-xl">
            <span className="text-[11px] font-bold text-slate-300 block">Density / Player</span>
            <b className="text-amber-300 font-mono tabular-nums font-black">{densityM2} m² / player</b>
          </div>
          <div className="p-2.5 bg-slate-800/80 rounded-xl">
            <span className="text-[11px] font-bold text-slate-300 block">Primary Skill Mode</span>
            <b className="text-sky-300 font-black truncate block">{deliveryType}</b>
          </div>
        </div>

        <p className="text-[11px] font-semibold text-slate-200 leading-relaxed border-t border-slate-800 pt-2">
          <span className="text-white font-bold">Coaching Cue:</span> {workloadProfile}.
        </p>
      </div>
    </div>
  );
}
