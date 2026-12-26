import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Ban,
  Camera,
  Check,
  Clock,
  Home,
  Layers,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Users,
  Watch,
  X,
  Zap,
} from 'lucide-react';
import type { GameInfo, Player, Rotation, Score, TeamProfile } from '../types';
import { getPositionGroupsForTemplate, getPositionsForTemplate, PLAYING_TEMPLATES } from '../constants';
import type { RotationSuggestionItem } from './GameDayScreen';

interface MobileGameDaySessionProps {
  players: Player[];
  lineup: Record<string, string>;
  score: Score;
  gameInfo: GameInfo;
  activeTeamProfile?: TeamProfile;
  clockRemaining: number;
  clockRunning: boolean;
  onToggleClock: () => void;
  onResetClock: () => void;
  onSetQuarter: (q: number) => void;
  onScore: (side: 'home' | 'away', type: 'goal' | 'behind' | 'undoGoal' | 'undoBehind') => void;
  dueRotations: Rotation[];
  untimedPlannedRotations: Rotation[];
  nextRotation: Rotation | null;
  suggestionsList: RotationSuggestionItem[];
  is5MinMarkReached: boolean;
  onApplyRotation: (rotId: string) => void;
  onApplySuggestionItem: (item: RotationSuggestionItem) => void;
  onIgnoreSuggestionItem: (item: RotationSuggestionItem) => void;
  onSwapPlayers: (playerAId: string, playerBId: string) => void;
  onMovePlayerToSlot: (playerId: string, targetSlot: string) => void;
  onBenchPlayer: (playerId: string) => void;
  onSetPlayerStatus: (playerId: string, status: 'available' | 'injured' | 'away' | 'other_team') => void;
  onOpenQuickPlanSub: () => void;
  onOpenScanSheet: () => void;
  onOpenVisualPlan: () => void;
  onSaveGameToHistory: () => void;
  onCompleteGame: () => void;
  onNavigateHome: () => void;
  onSwitchToFullView: () => void;
  lockScreenSupported: boolean;
  watchMirrorEnabled: boolean;
  onToggleWatchMirror: () => void;
}

function fmtClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function MobileGameDaySession({
  players,
  lineup,
  score,
  gameInfo,
  activeTeamProfile,
  clockRemaining,
  clockRunning,
  onToggleClock,
  onResetClock,
  onSetQuarter,
  onScore,
  dueRotations,
  untimedPlannedRotations,
  nextRotation,
  suggestionsList,
  is5MinMarkReached,
  onApplyRotation,
  onApplySuggestionItem,
  onIgnoreSuggestionItem,
  onSwapPlayers,
  onMovePlayerToSlot,
  onBenchPlayer,
  onSetPlayerStatus,
  onOpenQuickPlanSub,
  onOpenScanSheet,
  onOpenVisualPlan,
  onSaveGameToHistory,
  onCompleteGame,
  onNavigateHome,
  onSwitchToFullView,
  lockScreenSupported,
  watchMirrorEnabled,
  onToggleWatchMirror,
}: MobileGameDaySessionProps) {
  const [tab, setTab] = useState<'clock' | 'field' | 'score'>('clock');
  const [rosterFilter, setRosterFilter] = useState<'bench' | 'field' | 'out'>('bench');
  const [selectedSwapPlayerId, setSelectedSwapPlayerId] = useState<string | null>(null);
  const [assigningSlot, setAssigningSlot] = useState<string | null>(null);

  const templateId =
    gameInfo.playingTemplateId || activeTeamProfile?.defaultPlayingTemplateId || '18-a-side';
  const positionGroups = useMemo(() => getPositionGroupsForTemplate(templateId), [templateId]);
  const allPositions = useMemo(() => getPositionsForTemplate(templateId), [templateId]);
  const templateInfo = PLAYING_TEMPLATES[templateId] || PLAYING_TEMPLATES['18-a-side'];

  const activeFieldIds = useMemo(() => new Set(Object.values(lineup).filter(Boolean)), [lineup]);
  const availablePlayers = useMemo(
    () => players.filter((p) => p.status === 'available'),
    [players]
  );
  const benchPlayers = useMemo(
    () =>
      availablePlayers
        .filter((p) => !activeFieldIds.has(p.id))
        .sort((a, b) => b.bench - a.bench),
    [availablePlayers, activeFieldIds]
  );
  const unavailablePlayers = useMemo(
    () => players.filter((p) => p.status !== 'available'),
    [players]
  );

  const homePoints = score.home.goals * 6 + score.home.behinds;
  const awayPoints = score.away.goals * 6 + score.away.behinds;
  const elapsedSecs = Math.max(0, 15 * 60 - clockRemaining);

  const pendingSwapPlayer = selectedSwapPlayerId
    ? players.find((p) => p.id === selectedSwapPlayerId) || null
    : null;

  const handlePlayerTapForSwap = (pid: string) => {
    if (!selectedSwapPlayerId) {
      setSelectedSwapPlayerId(pid);
      const isOnField = activeFieldIds.has(pid);
      // Guide coach straight to the opposite list for 2-tap interchange
      setRosterFilter(isOnField ? 'bench' : 'field');
      return;
    }
    if (selectedSwapPlayerId === pid) {
      setSelectedSwapPlayerId(null);
      return;
    }
    onSwapPlayers(selectedSwapPlayerId, pid);
    setSelectedSwapPlayerId(null);
  };

  const totalActionAlerts = dueRotations.length + untimedPlannedRotations.length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Compact Sticky Mobile Top Bar (<= 56px) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onNavigateHome}
          className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
          title="Back to Match Home"
          aria-label="Back to Match Home"
        >
          <Home className="w-4 h-4" />
        </button>

        <div className="min-w-0 text-center flex-1">
          <div className="text-[11px] font-bold text-blue-700 truncate">
            {gameInfo.round || 'Match Day'} · {gameInfo.opponent ? `vs ${gameInfo.opponent}` : templateInfo.shortLabel}
          </div>
          <div className="text-xs font-mono tabular-nums font-extrabold text-slate-900">
            Q{score.quarter} · {fmtClock(clockRemaining)} · {homePoints}–{awayPoints}
          </div>
        </div>

        <button
          type="button"
          onClick={onSwitchToFullView}
          className="h-10 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-extrabold flex items-center gap-1 shrink-0 cursor-pointer"
          title="Switch to Oval & Desktop Layout"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Oval</span>
        </button>
      </header>

      {/* Scrollable Body */}
      <main className="flex-1 px-4 py-4 pb-24 max-w-md w-full mx-auto space-y-4">
        {/* TAB 1: CLOCK & SUBS */}
        {tab === 'clock' && (
          <>
            {/* Quarter Clock Focal Instrument Card */}
            <section className="rounded-3xl bg-slate-900 text-white p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="grid grid-cols-4 gap-1 bg-slate-800 p-1 rounded-xl">
                  {[1, 2, 3, 4].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onSetQuarter(q)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-black transition cursor-pointer ${
                        score.quarter === q
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Q{q}
                    </button>
                  ))}
                </div>

                {lockScreenSupported && (
                  <button
                    type="button"
                    onClick={onToggleWatchMirror}
                    className={`min-h-[34px] px-2.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition ${
                      watchMirrorEnabled
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    <Watch className="w-3.5 h-3.5" />
                    <span>{watchMirrorEnabled ? 'Watch Synced' : 'Watch Off'}</span>
                  </button>
                )}
              </div>

              <div className="text-center py-1">
                <div className="text-6xl font-black font-mono tabular-nums tracking-tight text-white">
                  {fmtClock(clockRemaining)}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-400 mt-1">
                  {fmtClock(elapsedSecs)} elapsed · {is5MinMarkReached ? '5m rest check active' : '5m check pending'}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleClock}
                  className={`flex-1 min-h-[50px] rounded-2xl text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer active:scale-[0.99] ${
                    clockRunning
                      ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  }`}
                >
                  {clockRunning ? (
                    <>
                      <Pause className="w-4 h-4 fill-current" />
                      <span>Pause Clock</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>Start Quarter</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onResetClock}
                  className="w-12 min-h-[50px] rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
                  title="Reset 15:00 Clock"
                  aria-label="Reset 15:00 Clock"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </section>

            {/* Quick Live Score Bar */}
            <button
              type="button"
              onClick={() => setTab('score')}
              className="w-full bg-white rounded-2xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:border-blue-300 transition"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Live Score · Q{score.quarter}
                </div>
                <div className="text-sm font-extrabold text-slate-900 truncate mt-0.5">
                  {gameInfo.team || activeTeamProfile?.name || 'Us'} vs {gameInfo.opponent || 'Opponent'}
                </div>
              </div>
              <div className="text-right shrink-0 font-mono tabular-nums">
                <div className="text-xl font-black text-slate-900">
                  <span className="text-blue-700">{homePoints}</span>
                  <span className="text-slate-300 mx-1">–</span>
                  <span className="text-rose-600">{awayPoints}</span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {score.home.goals}.{score.home.behinds} to {score.away.goals}.{score.away.behinds}
                </div>
              </div>
            </button>

            {/* Next Interchange / Due & Planned Queue */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black text-slate-900">Interchange Queue</h2>
                  <p className="text-xs text-slate-500">
                    {totalActionAlerts > 0
                      ? `${totalActionAlerts} change${totalActionAlerts === 1 ? '' : 's'} queued for Q${score.quarter}`
                      : nextRotation
                        ? `Next timed sub @ ${nextRotation.minute}:00`
                        : 'No scheduled subs queued'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenQuickPlanSub}
                  className="min-h-[38px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-extrabold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Plan Sub</span>
                </button>
              </div>

              {/* Due Timed Rotations */}
              {dueRotations.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-xs font-extrabold text-rose-800">
                    <span>Rotation Due · {r.minute}:00</span>
                    <span>Q{r.quarter}</span>
                  </div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {r.out} <ArrowRight className="w-3.5 h-3.5 inline mx-1 text-slate-400" /> {r.inn}
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplyRotation(r.id)}
                    className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5 fill-current" />
                    <span>Execute Interchange</span>
                  </button>
                </div>
              ))}

              {/* Untimed Ready-on-Call Subs */}
              {untimedPlannedRotations.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-indigo-700">
                      Ready on Call · Q{r.quarter || score.quarter}
                    </div>
                    <div className="text-xs font-extrabold text-slate-900 truncate mt-0.5">
                      {r.out} → {r.inn}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplyRotation(r.id)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black shrink-0 cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              ))}

              {/* Next Upcoming Timed Rotation */}
              {nextRotation && dueRotations.length === 0 && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono tabular-nums font-bold text-slate-500">
                      Scheduled @ {nextRotation.minute}:00
                    </div>
                    <div className="text-xs font-extrabold text-slate-900 truncate">
                      {nextRotation.out} → {nextRotation.inn}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplyRotation(nextRotation.id)}
                    className="min-h-[36px] px-3 rounded-lg bg-white border border-slate-200 text-slate-800 text-xs font-bold shrink-0 cursor-pointer"
                  >
                    Run Early
                  </button>
                </div>
              )}

              {/* Fresh Legs Suggestions (Top 2) */}
              {suggestionsList.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-blue-600" />
                      <span>Fresh Legs Suggested</span>
                    </span>
                  </div>
                  {suggestionsList.slice(0, 2).map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl bg-blue-50/70 border border-blue-200/80 p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-blue-800">
                          {item.priorityLabel}
                        </div>
                        <div className="text-xs font-extrabold text-slate-900 truncate">
                          OUT #{item.outPlayer.number} {item.outPlayer.nick || item.outPlayer.name} → IN #{item.inPlayer.number} {item.inPlayer.nick || item.inPlayer.name}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onIgnoreSuggestionItem(item)}
                          className="w-9 h-9 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center cursor-pointer"
                          title="Skip suggestion"
                        >
                          <X className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onApplySuggestionItem(item)}
                          className="min-h-[38px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black cursor-pointer"
                        >
                          Swap
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Quick Coach Shortcuts */}
            <section className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 px-4">
              <button
                type="button"
                onClick={onOpenVisualPlan}
                className="w-full py-3.5 flex items-center justify-between text-left cursor-pointer min-h-[52px]"
              >
                <div className="flex items-center gap-3">
                  <Layers className="w-4 h-4 text-amber-600" />
                  <span className="text-sm font-extrabold text-slate-900">Visual Quarter Plan</span>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>
              <button
                type="button"
                onClick={onOpenScanSheet}
                className="w-full py-3.5 flex items-center justify-between text-left cursor-pointer min-h-[52px]"
              >
                <div className="flex items-center gap-3">
                  <Camera className="w-4 h-4 text-emerald-600" />
                  <span className="text-sm font-extrabold text-slate-900">Scan Team Sheet</span>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>
            </section>
          </>
        )}

        {/* TAB 2: FIELD & BENCH */}
        {tab === 'field' && (
          <>
            {/* Pending 2-tap swap banner */}
            {pendingSwapPlayer && (
              <div className="rounded-2xl bg-blue-600 text-white p-3.5 flex items-center justify-between gap-2 shadow-sm">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-blue-100">Tap player or slot to swap</div>
                  <div className="text-sm font-black truncate">
                    #{pendingSwapPlayer.number} {pendingSwapPlayer.nick || pendingSwapPlayer.name}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSwapPlayerId(null)}
                  className="min-h-[36px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer shrink-0"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* Sub-tab Segmented Control */}
            <div className="grid grid-cols-3 gap-1 bg-slate-200/70 p-1 rounded-2xl">
              {[
                { id: 'bench', label: `Bench (${benchPlayers.length})` },
                { id: 'field', label: `Field (${activeFieldIds.size})` },
                { id: 'out', label: `Out (${unavailablePlayers.length})` },
              ].map((seg) => (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => setRosterFilter(seg.id as 'bench' | 'field' | 'out')}
                  className={`min-h-[40px] rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    rosterFilter === seg.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {seg.label}
                </button>
              ))}
            </div>

            {rosterFilter === 'bench' && (
              <section className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
                {benchPlayers.map((p) => {
                  const isSelected = selectedSwapPlayerId === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`p-3.5 flex items-center justify-between gap-3 ${
                        isSelected ? 'bg-blue-50' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handlePlayerTapForSwap(p.id)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl bg-slate-900 text-white font-black font-mono text-sm flex items-center justify-center shrink-0">
                          {p.number}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold text-slate-900 truncate">
                            {p.nick || p.name}
                          </div>
                          <div className="text-xs text-slate-500 font-mono tabular-nums truncate">
                            {fmtClock(p.bench)} bench · {(p.positions && p.positions[0]) || p.primaryZone}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handlePlayerTapForSwap(p.id)}
                          className={`min-h-[40px] px-3 rounded-xl text-xs font-black cursor-pointer ${
                            isSelected
                              ? 'bg-blue-600 text-white'
                              : selectedSwapPlayerId
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-900'
                          }`}
                        >
                          {isSelected ? 'Selected' : selectedSwapPlayerId ? 'Swap Here' : 'Bring On'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onSetPlayerStatus(p.id, 'injured')}
                          className="w-10 h-10 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                          title="Mark Injured"
                        >
                          <Ban className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
                {benchPlayers.length === 0 && (
                  <div className="p-6 text-center text-xs font-semibold text-slate-500">
                    All available players are on the field.
                  </div>
                )}
              </section>
            )}

            {rosterFilter === 'field' && (
              <div className="space-y-3">
                {Object.entries(positionGroups).map(([groupKey, slotNames]) => (
                  <section
                    key={groupKey}
                    className="bg-white rounded-2xl border border-slate-200 overflow-hidden"
                  >
                    <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-black uppercase tracking-wider text-slate-600">
                      {groupKey === 'FWD'
                        ? 'Forwards'
                        : groupKey === 'MID'
                          ? 'Midfielders'
                          : groupKey === 'DEF'
                            ? 'Defenders'
                            : 'Followers / Ruck'}
                    </div>
                    <div className="divide-y divide-slate-100">
                      {slotNames.map((slotKey) => {
                        const posDef = allPositions.find(([sn]) => sn === slotKey);
                        const label = posDef ? posDef[1] : slotKey;
                        const pid = lineup[slotKey];
                        const p = pid ? players.find((x) => x.id === pid) : null;
                        const isSelected = Boolean(p && selectedSwapPlayerId === p.id);

                        return (
                          <div
                            key={slotKey}
                            className={`px-3.5 py-2.5 flex items-center justify-between gap-2 min-h-[56px] ${
                              isSelected ? 'bg-blue-50' : ''
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <span className="w-10 text-center text-[11px] font-black font-mono text-slate-500 shrink-0">
                                {label}
                              </span>
                              {p ? (
                                <button
                                  type="button"
                                  onClick={() => handlePlayerTapForSwap(p.id)}
                                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <span className="w-8 h-8 rounded-lg bg-blue-600 text-white font-black font-mono text-xs flex items-center justify-center shrink-0">
                                    {p.number}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-sm font-extrabold text-slate-900 truncate">
                                      {p.nick || p.name}
                                    </div>
                                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                      {fmtClock(p.active)} played
                                    </div>
                                  </div>
                                </button>
                              ) : (
                                <span className="text-xs font-semibold text-slate-400">
                                  Empty slot
                                </span>
                              )}
                            </div>

                            {p ? (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handlePlayerTapForSwap(p.id)}
                                  className={`min-h-[38px] px-3 rounded-xl text-xs font-extrabold cursor-pointer ${
                                    isSelected
                                      ? 'bg-blue-600 text-white'
                                      : selectedSwapPlayerId
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-slate-100 text-slate-800'
                                  }`}
                                >
                                  {isSelected ? 'Selected' : selectedSwapPlayerId ? 'Swap Here' : 'Swap'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onBenchPlayer(p.id)}
                                  className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                                  title="Move to Bench"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            ) : selectedSwapPlayerId ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onMovePlayerToSlot(selectedSwapPlayerId, slotKey);
                                  setSelectedSwapPlayerId(null);
                                }}
                                className="min-h-[38px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-black cursor-pointer"
                              >
                                Assign
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setAssigningSlot(slotKey)}
                                className="min-h-[38px] px-3 rounded-xl border border-dashed border-slate-300 text-slate-600 text-xs font-bold cursor-pointer"
                              >
                                + Place
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}

            {rosterFilter === 'out' && (
              <section className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
                {unavailablePlayers.map((p) => (
                  <div key={p.id} className="p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-slate-900 truncate">
                        #{p.number} {p.nick || p.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {p.status === 'other_team'
                          ? 'Playing for opponent'
                          : p.status === 'injured'
                            ? 'Injured'
                            : 'Away'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSetPlayerStatus(p.id, 'available')}
                      className="min-h-[40px] px-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-extrabold cursor-pointer shrink-0"
                    >
                      Return
                    </button>
                  </div>
                ))}
                {unavailablePlayers.length === 0 && (
                  <div className="p-6 text-center text-xs font-semibold text-slate-500">
                    No injured or away players.
                  </div>
                )}
              </section>
            )}
          </>
        )}

        {/* TAB 3: SCOREBOARD */}
        {tab === 'score' && (
          <div className="space-y-4">
            {/* Quarter Pills */}
            <div className="grid grid-cols-4 gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200">
              {[1, 2, 3, 4].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onSetQuarter(q)}
                  className={`min-h-[42px] rounded-xl text-xs font-black transition cursor-pointer ${
                    score.quarter === q
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Q{q}
                </button>
              ))}
            </div>

            {/* Our Team Score Card */}
            <section className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-baseline justify-between">
                <div>
                  <div className="text-xs font-extrabold uppercase tracking-wider text-blue-700">
                    {gameInfo.team || activeTeamProfile?.name || 'Our Team'}
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                    {score.home.goals} Goals · {score.home.behinds} Behinds
                  </div>
                </div>
                <div className="text-5xl font-black font-mono tabular-nums text-slate-900">
                  {homePoints}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onScore('home', 'goal')}
                  className="min-h-[52px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm cursor-pointer active:scale-[0.98]"
                >
                  +6 Goal
                </button>
                <button
                  type="button"
                  onClick={() => onScore('home', 'behind')}
                  className="min-h-[52px] rounded-2xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm cursor-pointer active:scale-[0.98]"
                >
                  +1 Behind
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onScore('home', 'undoGoal')}
                  className="min-h-[40px] rounded-xl bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                  <span>Goal</span>
                </button>
                <button
                  type="button"
                  onClick={() => onScore('home', 'undoBehind')}
                  className="min-h-[40px] rounded-xl bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                  <span>Behind</span>
                </button>
              </div>
            </section>

            {/* Opponent Score Card */}
            <section className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-baseline justify-between">
                <div>
                  <div className="text-xs font-extrabold uppercase tracking-wider text-rose-600">
                    {gameInfo.opponent || 'Opponent'}
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                    {score.away.goals} Goals · {score.away.behinds} Behinds
                  </div>
                </div>
                <div className="text-5xl font-black font-mono tabular-nums text-slate-900">
                  {awayPoints}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onScore('away', 'goal')}
                  className="min-h-[52px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-black text-sm cursor-pointer active:scale-[0.98]"
                >
                  +6 Goal
                </button>
                <button
                  type="button"
                  onClick={() => onScore('away', 'behind')}
                  className="min-h-[52px] rounded-2xl bg-slate-200 hover:bg-slate-300 text-slate-900 font-black text-sm cursor-pointer active:scale-[0.98]"
                >
                  +1 Behind
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onScore('away', 'undoGoal')}
                  className="min-h-[40px] rounded-xl bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                  <span>Goal</span>
                </button>
                <button
                  type="button"
                  onClick={() => onScore('away', 'undoBehind')}
                  className="min-h-[40px] rounded-xl bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                  <span>Behind</span>
                </button>
              </div>
            </section>

            {/* Match Save / Complete */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onSaveGameToHistory}
                className="min-h-[44px] rounded-2xl bg-white border border-slate-200 text-slate-800 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4 text-blue-600" />
                <span>Save Match</span>
              </button>
              <button
                type="button"
                onClick={onCompleteGame}
                className="min-h-[44px] rounded-2xl bg-emerald-600 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Complete Game</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Sheet for Assigning Empty Slot */}
      {assigningSlot && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end justify-center"
          onClick={() => setAssigningSlot(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-t-3xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 max-h-[75vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto" />
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">
                Assign {assigningSlot}
              </h3>
              <button
                type="button"
                onClick={() => setAssigningSlot(null)}
                className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto divide-y divide-slate-100">
              {benchPlayers.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onMovePlayerToSlot(p.id, assigningSlot);
                    setAssigningSlot(null);
                  }}
                  className="w-full py-3 flex items-center justify-between text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-8 h-8 rounded-lg bg-slate-900 text-white font-black font-mono text-xs flex items-center justify-center">
                      {p.number}
                    </span>
                    <span className="text-sm font-extrabold text-slate-900">{p.nick || p.name}</span>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {fmtClock(p.bench)} bench
                  </span>
                </button>
              ))}
              {benchPlayers.length === 0 && (
                <div className="py-6 text-center text-xs text-slate-500">
                  No players on the bench to assign.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3-Tab Simple Mobile Bottom Nav */}
      <nav
        aria-label="Match day navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-md mx-auto grid grid-cols-3 h-16">
          <button
            type="button"
            onClick={() => setTab('clock')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-extrabold cursor-pointer ${
              tab === 'clock' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <Clock className="w-5 h-5" />
            <span>Clock &amp; Subs</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('field')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-extrabold cursor-pointer ${
              tab === 'field' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <Users className="w-5 h-5" />
            <span>Field &amp; Bench</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('score')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-extrabold cursor-pointer ${
              tab === 'score' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <Trophy className="w-5 h-5" />
            <span>Scoreboard</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
