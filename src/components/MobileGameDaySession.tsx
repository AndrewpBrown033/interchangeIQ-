import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  Layers,
  Minus,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Watch,
  X,
} from 'lucide-react';
import type { GameInfo, Player, Rotation, Score, TeamProfile } from '../types';
import {
  getPositionGroupsForTemplate,
  getPositionsForTemplate,
  PLAYING_TEMPLATES,
  POSITION_FULL_NAMES,
} from '../constants';
import type { RotationSuggestionItem } from './GameDayScreen';

export type GameDayScreenStep = 'setup' | 'live' | 'fulltime';

interface MobileGameDaySessionProps {
  players: Player[];
  lineup: Record<string, string>;
  score: Score;
  gameInfo: GameInfo;
  activeTeamProfile?: TeamProfile;
  clockRemaining: number;
  clockRunning: boolean;
  quarterLengthMins: number;
  onUpdateQuarterLengthMins: (mins: number) => void;
  onUpdateGameInfo: (info: GameInfo) => void;
  onUpdateLineup: (lineup: Record<string, string>) => void;
  onAutoFillFairLineup: () => number;
  onToggleClock: () => void;
  onStartClock: () => void;
  onPauseClock: () => void;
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
  initialScreen?: GameDayScreenStep;
}

function fmtClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

function shortPlayerName(p: Player): string {
  return p.nick || p.name.split(' ')[0] || p.name;
}

function getFullPosName(slot: string): string {
  return POSITION_FULL_NAMES[slot] || slot;
}

export default function MobileGameDaySession({
  players,
  lineup,
  score,
  gameInfo,
  activeTeamProfile,
  clockRemaining,
  clockRunning,
  quarterLengthMins,
  onUpdateQuarterLengthMins,
  onUpdateGameInfo,
  onUpdateLineup,
  onAutoFillFairLineup,
  onToggleClock,
  onStartClock,
  onPauseClock,
  onResetClock,
  onSetQuarter,
  onScore,
  dueRotations,
  untimedPlannedRotations,
  suggestionsList,
  onApplyRotation,
  onApplySuggestionItem,
  onSwapPlayers,
  onMovePlayerToSlot,
  onBenchPlayer,
  onSetPlayerStatus,
  onOpenScanSheet,
  onOpenVisualPlan,
  onSaveGameToHistory,
  onCompleteGame,
  onNavigateHome,
  onSwitchToFullView,
  lockScreenSupported,
  watchMirrorEnabled,
  onToggleWatchMirror,
  initialScreen,
}: MobileGameDaySessionProps) {
  const hasMatchActivity =
    clockRunning ||
    score.home.goals > 0 ||
    score.home.behinds > 0 ||
    score.away.goals > 0 ||
    score.away.behinds > 0 ||
    score.quarter > 1 ||
    clockRemaining < quarterLengthMins * 60 ||
    Object.values(lineup).filter(Boolean).length > 0;

  const [screen, setScreen] = useState<GameDayScreenStep>(
    () => initialScreen || (hasMatchActivity ? 'live' : 'setup')
  );
  const [showHandLineupEditor, setShowHandLineupEditor] = useState(false);
  const [assigningSlot, setAssigningSlot] = useState<string | null>(null);
  const [swapOffTarget, setSwapOffTarget] = useState<{ player: Player; slot: string } | null>(null);
  const [showAllFullTimePlayers, setShowAllFullTimePlayers] = useState(false);
  const [setupNotice, setSetupNotice] = useState<string | null>(null);
  const [fullTimeNotice, setFullTimeNotice] = useState<string | null>(null);
  const [resultSaved, setResultSaved] = useState(false);
  const [showQuarterPicker, setShowQuarterPicker] = useState(false);
  const [showScoreUndo, setShowScoreUndo] = useState(false);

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
  const unavailablePlayers = useMemo(
    () => players.filter((p) => p.status !== 'available'),
    [players]
  );

  // On-ground list tied to lineup slots
  const onGroundEntries = useMemo(() => {
    const slotOrder = new Map<string, number>();
    allPositions.forEach(([key], i) => slotOrder.set(key, i));

    const rows: { player: Player; slot: string; label: string }[] = [];
    Object.entries(lineup).forEach(([slotKey, pid]) => {
      if (!pid) return;
      const p = players.find((x) => x.id === pid);
      if (!p) return;
      const def = allPositions.find(([sn]) => sn === slotKey);
      rows.push({ player: p, slot: slotKey, label: def ? def[1] : slotKey });
    });

    rows.sort((a, b) => (slotOrder.get(a.slot) ?? 99) - (slotOrder.get(b.slot) ?? 99));
    return rows;
  }, [lineup, players, allPositions]);

  // Bench list sorted by LEAST game time (active seconds ascending) for fair rotations
  const benchSortedByLeastTime = useMemo(
    () =>
      availablePlayers
        .filter((p) => !activeFieldIds.has(p.id))
        .sort((a, b) => a.active - b.active || b.bench - a.bench),
    [availablePlayers, activeFieldIds]
  );

  // Max played seconds used for proportional emerald minutes bars
  const maxActiveSeconds = useMemo(() => {
    const maxSec = players.reduce((max, p) => Math.max(max, p.active || 0), 0);
    return Math.max(maxSec, quarterLengthMins * 60, 60);
  }, [players, quarterLengthMins]);

  const homePoints = score.home.goals * 6 + score.home.behinds;
  const awayPoints = score.away.goals * 6 + score.away.behinds;

  // Determine active "Swap due" callout
  const activeSwapCue = useMemo(() => {
    if (dueRotations.length > 0) {
      const r = dueRotations[0];
      const outP = players.find((p) => p.id === r.outId);
      const inP = players.find((p) => p.id === r.inId);
      return {
        kind: 'rotation' as const,
        rot: r,
        outName: outP ? shortPlayerName(outP) : r.out,
        inName: inP ? shortPlayerName(inP) : r.inn,
      };
    }
    if (untimedPlannedRotations.length > 0) {
      const r = untimedPlannedRotations[0];
      const outP = players.find((p) => p.id === r.outId);
      const inP = players.find((p) => p.id === r.inId);
      return {
        kind: 'rotation' as const,
        rot: r,
        outName: outP ? shortPlayerName(outP) : r.out,
        inName: inP ? shortPlayerName(inP) : r.inn,
      };
    }
    if (suggestionsList.length > 0) {
      const item = suggestionsList[0];
      return {
        kind: 'suggestion' as const,
        item,
        outName: shortPlayerName(item.outPlayer),
        inName: shortPlayerName(item.inPlayer),
      };
    }
    return null;
  }, [dueRotations, untimedPlannedRotations, suggestionsList, players]);

  const handleDoSwapCue = () => {
    if (!activeSwapCue) return;
    if (activeSwapCue.kind === 'rotation') {
      onApplyRotation(activeSwapCue.rot.id);
    } else {
      onApplySuggestionItem(activeSwapCue.item);
    }
  };

  // Full time fairness sorted descending by game time
  const fullTimePlayers = useMemo(() => {
    const eligible = players.filter((p) => p.status === 'available' || p.active > 0);
    return [...eligible].sort((a, b) => b.active - a.active);
  }, [players]);

  const minPlayedMins = useMemo(() => {
    if (fullTimePlayers.length === 0) return 0;
    return Math.round(Math.min(...fullTimePlayers.map((p) => p.active || 0)) / 60);
  }, [fullTimePlayers]);

  const maxPlayedMins = useMemo(() => {
    if (fullTimePlayers.length === 0) return 0;
    return Math.round(Math.max(...fullTimePlayers.map((p) => p.active || 0)) / 60);
  }, [fullTimePlayers]);

  const handleStartGameFromSetup = () => {
    if (Object.values(lineup).filter(Boolean).length === 0 && availablePlayers.length > 0) {
      onAutoFillFairLineup();
    }
    setScreen('live');
    if (!clockRunning && clockRemaining === quarterLengthMins * 60) {
      onStartClock();
    }
  };

  const handleShareSummary = async () => {
    const opponent = gameInfo.opponent || 'Opponent';
    const round = gameInfo.round || 'Match Day';
    const diff = homePoints - awayPoints;
    const verdict = diff > 0 ? `Won by ${diff}` : diff < 0 ? `Lost by ${Math.abs(diff)}` : 'Draw';
    const summaryText = [
      `${gameInfo.team || activeTeamProfile?.name || 'Our Team'} vs ${opponent} (${round})`,
      `${verdict}: ${score.home.goals}.${score.home.behinds} (${homePoints}) – ${score.away.goals}.${score.away.behinds} (${awayPoints})`,
      `Game time fairness: Everyone played ${minPlayedMins} to ${maxPlayedMins} min.`,
    ].join('\n');

    try {
      if (navigator.share) {
        await navigator.share({ title: `${round} vs ${opponent}`, text: summaryText });
        setFullTimeNotice('Summary shared');
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summaryText);
        setFullTimeNotice('Summary copied to clipboard');
      }
    } catch {
      try {
        await navigator.clipboard.writeText(summaryText);
        setFullTimeNotice('Summary copied to clipboard');
      } catch {
        setFullTimeNotice('Summary ready');
      }
    }
    window.setTimeout(() => setFullTimeNotice(null), 2600);
  };

  // =========================================================================
  // SCREEN 1: GAME SETUP
  // =========================================================================
  if (screen === 'setup') {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        <div className="flex-1 w-full max-w-2xl mx-auto px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-32 space-y-4">
          {/* Header */}
          <header className="flex items-center justify-between gap-3 pb-1">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={hasMatchActivity ? () => setScreen('live') : onNavigateHome}
                aria-label="Back"
                className="w-11 h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-900 shrink-0 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-[22px] font-extrabold text-slate-900 tracking-tight leading-tight">
                  Game day
                </h1>
                <p className="text-[13px] font-semibold text-slate-600">
                  Set up in under a minute
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onSwitchToFullView}
              className="h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Oval</span>
            </button>
          </header>

          {/* Opponent + Round + Quarter */}
          <div className="space-y-3.5">
            <label className="block">
              <span className="text-[13px] font-bold text-slate-600">Opponent</span>
              <input
                type="text"
                value={gameInfo.opponent || ''}
                onChange={(e) => onUpdateGameInfo({ ...gameInfo, opponent: e.target.value })}
                placeholder="Rovers"
                className="mt-1.5 block w-full h-12 rounded-xl border border-slate-300 bg-white px-3.5 text-base font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-[13px] font-bold text-slate-600">Round</span>
                <input
                  type="text"
                  value={gameInfo.round || ''}
                  onChange={(e) => onUpdateGameInfo({ ...gameInfo, round: e.target.value })}
                  placeholder="Round 4"
                  className="mt-1.5 block w-full h-12 rounded-xl border border-slate-300 bg-white px-3.5 text-base font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>

              <label className="block">
                <span className="text-[13px] font-bold text-slate-600">Quarter (min)</span>
                <input
                  type="number"
                  min={5}
                  max={30}
                  value={quarterLengthMins}
                  onChange={(e) =>
                    onUpdateQuarterLengthMins(Math.max(5, Math.min(30, parseInt(e.target.value, 10) || 15)))
                  }
                  className="mt-1.5 block w-full h-12 rounded-xl border border-slate-300 bg-white px-3.5 text-base font-semibold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>
            </div>
          </div>

          {/* Lineup Card */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-extrabold text-slate-900">Lineup</h2>
                <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
                  {availablePlayers.length} available · {unavailablePlayers.length} marked away
                  {onGroundEntries.length > 0 ? ` · ${onGroundEntries.length} on ground` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenScanSheet}
                className="h-10 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Scan sheet</span>
              </button>
            </div>

            {setupNotice && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{setupNotice}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                const count = onAutoFillFairLineup();
                setSetupNotice(
                  count > 0
                    ? `Fair lineup ready · ${count} players placed on ground`
                    : 'All positions already filled fairly'
                );
                window.setTimeout(() => setSetupNotice(null), 2800);
              }}
              className="w-full h-[54px] rounded-[14px] bg-slate-900 hover:bg-slate-800 text-white text-base font-extrabold cursor-pointer transition"
            >
              Auto-fill a fair lineup
            </button>

            <button
              type="button"
              onClick={() => setShowHandLineupEditor((v) => !v)}
              className="w-full h-12 rounded-[14px] border border-slate-300 bg-white hover:bg-slate-100 text-blue-700 text-[15px] font-bold cursor-pointer transition"
            >
              {showHandLineupEditor ? 'Hide lineup editor' : 'Edit lineup by hand'}
            </button>

            {/* Optional Hand Lineup Editor */}
            {showHandLineupEditor && (
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    {templateInfo.shortLabel} Positions
                  </span>
                  <button
                    type="button"
                    onClick={onOpenVisualPlan}
                    className="text-xs font-bold text-blue-700 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Visual oval</span>
                  </button>
                </div>

                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {Object.entries(positionGroups).map(([groupKey, slotNames]) => (
                    <div key={groupKey} className="space-y-1">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                        {groupKey}
                      </div>
                      {slotNames.map((slotKey) => {
                        const pid = lineup[slotKey];
                        const p = pid ? players.find((x) => x.id === pid) : null;
                        return (
                          <div
                            key={slotKey}
                            className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100"
                          >
                            <span className="text-xs font-bold text-slate-500 w-12 shrink-0">
                              {slotKey}
                            </span>
                            <button
                              type="button"
                              onClick={() => setAssigningSlot(slotKey)}
                              className="flex-1 text-left text-sm font-bold text-slate-900 truncate cursor-pointer hover:text-blue-700"
                            >
                              {p ? `#${p.number} ${p.nick || p.name}` : 'Assign player...'}
                            </button>
                            {p && (
                              <button
                                type="button"
                                onClick={() => {
                                  const next = { ...lineup };
                                  delete next[slotKey];
                                  onUpdateLineup(next);
                                }}
                                aria-label={`Clear ${slotKey}`}
                                className="w-8 h-8 rounded-lg bg-slate-100 text-slate-500 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>

                {/* Quick Availability Toggle */}
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    Squad Availability (Tap to mark away / available)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {players.map((p) => {
                      const avail = p.status === 'available';
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onSetPlayerStatus(p.id, avail ? 'away' : 'available')}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                            avail
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-slate-100 border-slate-200 text-slate-500 line-through'
                          }`}
                        >
                          {shortPlayerName(p)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Fair Rotation Promise Callout */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-[14px] px-3.5 py-3 text-sm font-semibold text-emerald-800">
            Rotations are planned automatically so everyone gets equal game time.
          </div>
        </div>

        {/* Sticky Start Game Footer */}
        <footer className="fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="max-w-2xl mx-auto">
            <button
              type="button"
              onClick={handleStartGameFromSetup}
              className="w-full h-[54px] rounded-[14px] bg-emerald-600 hover:bg-emerald-700 text-white text-base font-extrabold cursor-pointer transition"
            >
              Start game
            </button>
          </div>
        </footer>

        {/* Slot Assignment Sheet */}
        {assigningSlot && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/45 flex items-end justify-center"
            onClick={() => setAssigningSlot(null)}
          >
            <div
              className="bg-white w-full max-w-lg rounded-t-[24px] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-3 max-h-[75vh] flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    Assign {getFullPosName(assigningSlot)}
                  </h3>
                  <p className="text-xs text-slate-500 font-semibold">Sorted by least game time</p>
                </div>
                <button
                  type="button"
                  onClick={() => setAssigningSlot(null)}
                  className="h-11 px-3 text-sm font-bold text-blue-700 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="overflow-y-auto space-y-2">
                {benchSortedByLeastTime.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onMovePlayerToSlot(p.id, assigningSlot);
                      setAssigningSlot(null);
                    }}
                    className="w-full border border-slate-200 rounded-[14px] p-3 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
                  >
                    <div>
                      <div className="text-base font-bold text-slate-900">
                        #{p.number} {shortPlayerName(p)}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {Math.round(p.active / 60)} min played so far
                      </div>
                    </div>
                    <span className="text-sm font-extrabold text-blue-700">Place</span>
                  </button>
                ))}
                {benchSortedByLeastTime.length === 0 && (
                  <p className="py-6 text-center text-sm text-slate-500">
                    No bench players left to assign.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // SCREEN 4: FULL TIME REPORT
  // =========================================================================
  if (screen === 'fulltime') {
    const margin = homePoints - awayPoints;
    const verdict =
      margin > 0 ? `WON BY ${margin}` : margin < 0 ? `LOST BY ${Math.abs(margin)}` : 'DRAW';
    const maxPlayerSec = Math.max(1, ...fullTimePlayers.map((p) => p.active || 0));
    const visibleFullTime = showAllFullTimePlayers
      ? fullTimePlayers
      : fullTimePlayers.slice(0, 4);
    const remainingCount = Math.max(0, fullTimePlayers.length - visibleFullTime.length);

    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        <div className="flex-1 w-full max-w-2xl mx-auto px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-40 space-y-4">
          {/* Header */}
          <header className="flex items-center justify-between gap-3 pb-1">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setScreen('live')}
                aria-label="Back to live game"
                className="w-11 h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-900 shrink-0 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-[22px] font-extrabold text-slate-900 tracking-tight leading-tight">
                  Full time
                </h1>
                <p className="text-[13px] font-semibold text-slate-600 truncate">
                  {gameInfo.round || 'Match Day'} vs {gameInfo.opponent || 'Opponent'}
                </p>
              </div>
            </div>
          </header>

          {/* Dark Result Card */}
          <section className="rounded-[18px] bg-slate-900 text-white p-5 text-center space-y-1">
            <div className="text-sm font-bold text-slate-300 tracking-wide">{verdict}</div>
            <div className="text-3xl sm:text-4xl font-extrabold tabular-nums">
              {score.home.goals}.{score.home.behinds} ({homePoints}) – {score.away.goals}.
              {score.away.behinds} ({awayPoints})
            </div>
          </section>

          {/* Game Time Fairness Card */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <div>
              <h2 className="text-[17px] font-extrabold text-slate-900">Game time</h2>
              <p className="text-sm font-bold text-emerald-700 mt-0.5 tabular-nums">
                Everyone played {minPlayedMins} to {maxPlayedMins} min
              </p>
            </div>

            <div className="divide-y divide-slate-100">
              {visibleFullTime.map((p) => {
                const mins = Math.round((p.active || 0) / 60);
                const pct = Math.max(8, Math.round(((p.active || 0) / maxPlayerSec) * 100));
                return (
                  <div key={p.id} className="flex items-center gap-3 h-10">
                    <div className="w-24 truncate text-sm font-bold text-slate-900">
                      {shortPlayerName(p)}
                    </div>
                    <div className="flex-1 h-2.5 bg-slate-200 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="w-14 text-right text-sm font-bold text-slate-800 tabular-nums">
                      {mins} min
                    </div>
                  </div>
                );
              })}
            </div>

            {remainingCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAllFullTimePlayers(true)}
                className="text-[13px] font-bold text-blue-700 hover:underline pt-1 cursor-pointer"
              >
                + {remainingCount} more player{remainingCount === 1 ? '' : 's'}
              </button>
            )}
            {showAllFullTimePlayers && fullTimePlayers.length > 4 && (
              <button
                type="button"
                onClick={() => setShowAllFullTimePlayers(false)}
                className="text-[13px] font-bold text-slate-500 hover:underline pt-1 cursor-pointer"
              >
                Show fewer players
              </button>
            )}
          </section>

          {fullTimeNotice && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-sm font-bold text-emerald-800 flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{fullTimeNotice}</span>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <footer className="fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="max-w-2xl mx-auto space-y-2.5">
            {!resultSaved ? (
              <button
                type="button"
                onClick={() => {
                  onPauseClock();
                  onSaveGameToHistory();
                  setResultSaved(true);
                  setFullTimeNotice('Result saved to match history');
                }}
                className="w-full h-[54px] rounded-[14px] bg-blue-600 hover:bg-blue-700 text-white text-base font-extrabold cursor-pointer transition"
              >
                Save result
              </button>
            ) : (
              <button
                type="button"
                onClick={onCompleteGame}
                className="w-full h-[54px] rounded-[14px] bg-emerald-600 hover:bg-emerald-700 text-white text-base font-extrabold cursor-pointer transition"
              >
                Start new match
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleShareSummary()}
              className="w-full h-12 rounded-[14px] border border-slate-300 bg-white hover:bg-slate-100 text-blue-700 text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <Share2 className="w-4 h-4" />
              <span>Share summary</span>
            </button>
          </div>
        </footer>
      </div>
    );
  }

  // =========================================================================
  // SCREEN 2 & SCREEN 3: LIVE GAME + SWAP PLAYERS SHEET
  // =========================================================================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col relative">
      {/* Compact Header Navigation */}
      <header className="sticky top-0 z-20 bg-slate-50/95 backdrop-blur-md border-b border-slate-200 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setScreen('setup')}
            className="h-11 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-extrabold text-slate-800 flex items-center gap-1 cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Setup</span>
          </button>

          <div className="min-w-0 text-center flex-1">
            <div className="text-xs font-extrabold text-slate-900 truncate">
              {gameInfo.round || 'Match Day'} · vs {gameInfo.opponent || 'Opponent'}
            </div>
            {lockScreenSupported && (
              <button
                type="button"
                onClick={onToggleWatchMirror}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <Watch className={`w-3 h-3 ${watchMirrorEnabled ? 'text-emerald-600' : 'text-slate-400'}`} />
                <span>{watchMirrorEnabled ? 'Watch synced' : 'Watch off'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setScreen('fulltime')}
              className="h-11 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-extrabold text-blue-700 cursor-pointer"
            >
              Full time
            </button>
            <button
              type="button"
              onClick={onSwitchToFullView}
              aria-label="Open Oval Board"
              className="h-11 px-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Oval</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Live Body */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-5 py-4 pb-20 space-y-3">
        {/* Giant Quarter + Clock + Pause Circle */}
        <section className="flex items-center justify-between gap-4 pt-1">
          <div>
            <button
              type="button"
              onClick={() => setShowQuarterPicker((v) => !v)}
              className="text-[13px] font-extrabold uppercase tracking-wider text-slate-600 hover:text-blue-700 cursor-pointer"
            >
              QUARTER {score.quarter} ▾
            </button>
            <div className="text-[52px] leading-none font-extrabold tabular-nums text-slate-900 tracking-tight mt-0.5">
              {fmtClock(clockRemaining)}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!clockRunning && clockRemaining < quarterLengthMins * 60 && (
              <button
                type="button"
                onClick={onResetClock}
                aria-label="Reset quarter clock"
                className="w-11 h-11 rounded-full border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleClock}
              aria-label={clockRunning ? 'Pause clock' : 'Start clock'}
              className={`w-16 h-16 rounded-full text-[15px] font-extrabold flex items-center justify-center cursor-pointer transition ${
                clockRunning
                  ? 'bg-slate-900 hover:bg-slate-800 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              {clockRunning ? (
                <span>Pause</span>
              ) : (
                <span className="flex items-center gap-1">
                  <Play className="w-4 h-4 fill-current" />
                </span>
              )}
            </button>
          </div>
        </section>

        {showQuarterPicker && (
          <div className="grid grid-cols-4 gap-2 bg-white border border-slate-200 rounded-2xl p-1.5">
            {[1, 2, 3, 4].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => {
                  onSetQuarter(q);
                  setShowQuarterPicker(false);
                }}
                className={`h-10 rounded-xl text-xs font-extrabold cursor-pointer ${
                  score.quarter === q ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Q{q}
              </button>
            ))}
          </div>
        )}

        {/* Side-by-side Scoreboard Cards */}
        <section className="flex gap-2.5 items-stretch">
          {/* Us Card */}
          <div className="flex-1 bg-white border border-slate-200 rounded-[14px] px-3 py-2.5 flex flex-col justify-between">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] font-bold text-slate-600 truncate">
                {gameInfo.team || 'Us'}
              </span>
              <button
                type="button"
                onClick={() => setShowScoreUndo((v) => !v)}
                className="text-[11px] font-bold text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showScoreUndo ? 'Done' : 'Edit'}
              </button>
            </div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {score.home.goals}.{score.home.behinds}{' '}
              <span className="text-base font-bold text-slate-600">({homePoints})</span>
            </div>
            <div className="flex gap-2 mt-2">
              <button
                type="button"
                onClick={() => onScore('home', 'goal')}
                className="flex-1 h-11 rounded-[10px] bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold cursor-pointer active:scale-[0.98]"
              >
                + Goal
              </button>
              <button
                type="button"
                onClick={() => onScore('home', 'behind')}
                className="flex-1 h-11 rounded-[10px] border border-slate-300 bg-white hover:bg-slate-50 text-blue-700 text-sm font-extrabold cursor-pointer active:scale-[0.98]"
              >
                + Behind
              </button>
            </div>
            {showScoreUndo && (
              <div className="flex gap-2 mt-1.5">
                <button
                  type="button"
                  onClick={() => onScore('home', 'undoGoal')}
                  className="flex-1 h-8 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Minus className="w-3 h-3" /> Goal
                </button>
                <button
                  type="button"
                  onClick={() => onScore('home', 'undoBehind')}
                  className="flex-1 h-8 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Minus className="w-3 h-3" /> Behind
                </button>
              </div>
            )}
          </div>

          {/* Opponent Card */}
          <div className="w-[132px] sm:w-[168px] bg-white border border-slate-200 rounded-[14px] px-3 py-2.5 flex flex-col justify-between shrink-0">
            <div className="text-[13px] font-bold text-slate-600 truncate">
              {gameInfo.opponent || 'Opponent'}
            </div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {score.away.goals}.{score.away.behinds}{' '}
              <span className="text-base font-bold text-slate-600">({awayPoints})</span>
            </div>
            <div className="flex gap-1.5 mt-2">
              <button
                type="button"
                onClick={() => onScore('away', 'goal')}
                className="flex-1 h-11 rounded-[10px] bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer active:scale-[0.98]"
              >
                +G
              </button>
              <button
                type="button"
                onClick={() => onScore('away', 'behind')}
                className="flex-1 h-11 rounded-[10px] border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-extrabold cursor-pointer active:scale-[0.98]"
              >
                +B
              </button>
            </div>
            {showScoreUndo && (
              <div className="flex gap-1.5 mt-1.5">
                <button
                  type="button"
                  onClick={() => onScore('away', 'undoGoal')}
                  className="flex-1 h-8 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer"
                >
                  -G
                </button>
                <button
                  type="button"
                  onClick={() => onScore('away', 'undoBehind')}
                  className="flex-1 h-8 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer"
                >
                  -B
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Warm Orange Swap Due Callout */}
        {activeSwapCue && (
          <section className="bg-orange-50 border border-orange-300 rounded-[14px] p-3 flex items-center gap-3">
            <div className="flex-1 min-w-0 text-sm">
              <div className="font-extrabold text-orange-800">Swap due</div>
              <div className="font-semibold text-orange-950 truncate">
                {activeSwapCue.outName} off · {activeSwapCue.inName} on
              </div>
            </div>
            <button
              type="button"
              onClick={handleDoSwapCue}
              className="h-11 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-[15px] font-extrabold shrink-0 cursor-pointer"
            >
              Do swap
            </button>
          </section>
        )}

        {/* ON GROUND LIST */}
        <section className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-extrabold uppercase tracking-wider text-slate-600">
              On ground ({onGroundEntries.length})
            </h2>
            <span className="text-xs font-semibold text-slate-500">Tap player to swap</span>
          </div>

          {onGroundEntries.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-xl p-5 text-center space-y-2">
              <p className="text-sm font-bold text-slate-700">No players on the ground yet</p>
              <button
                type="button"
                onClick={onAutoFillFairLineup}
                className="px-4 h-10 rounded-xl bg-slate-900 text-white text-xs font-extrabold cursor-pointer"
              >
                Auto-fill fair lineup
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {onGroundEntries.map(({ player: p, slot, label }) => {
                const mins = Math.round((p.active || 0) / 60);
                const pct = Math.min(100, Math.max(8, Math.round(((p.active || 0) / maxActiveSeconds) * 100)));
                return (
                  <button
                    key={`${slot}-${p.id}`}
                    type="button"
                    onClick={() => setSwapOffTarget({ player: p, slot })}
                    className="w-full h-[46px] bg-white border border-slate-200 hover:border-blue-300 rounded-xl px-3 flex items-center gap-2.5 text-left cursor-pointer transition"
                  >
                    <div className="flex-1 min-w-0 text-[15px] font-bold text-slate-900 truncate">
                      {shortPlayerName(p)}{' '}
                      <span className="font-semibold text-slate-500 text-[13px]">{label}</span>
                    </div>
                    <div className="w-16 h-2 bg-slate-200 rounded-full overflow-hidden shrink-0">
                      <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="w-12 text-right text-[13px] font-bold text-slate-700 tabular-nums shrink-0">
                      {mins} min
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* BENCH LIST (Sorted by fewest minutes first) */}
        <section className="space-y-2 pt-1">
          <h2 className="text-[13px] font-extrabold uppercase tracking-wider text-slate-600">
            Bench ({benchSortedByLeastTime.length})
          </h2>

          {benchSortedByLeastTime.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl px-3 py-3 text-xs font-semibold text-slate-500">
              All available players are on the ground.
            </div>
          ) : (
            <div className="space-y-2">
              {benchSortedByLeastTime.map((p) => {
                const mins = Math.round((p.active || 0) / 60);
                const pct = Math.min(100, Math.max(6, Math.round(((p.active || 0) / maxActiveSeconds) * 100)));
                return (
                  <div
                    key={p.id}
                    className="h-[46px] bg-white border border-slate-200 rounded-xl px-3 flex items-center gap-2.5"
                  >
                    <div className="flex-1 min-w-0 text-[15px] font-bold text-slate-900 truncate">
                      {shortPlayerName(p)}
                    </div>
                    <div className="w-16 h-2 bg-slate-200 rounded-full overflow-hidden shrink-0">
                      <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="w-12 text-right text-[13px] font-bold text-slate-700 tabular-nums shrink-0">
                      {mins} min
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* SCREEN 3: SWAP PLAYERS BOTTOM SHEET */}
      {swapOffTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 flex flex-col justify-between"
          onClick={() => setSwapOffTarget(null)}
        >
          {/* Dimmed quarter clock peek matching mockup */}
          <div className="px-5 pt-[max(2.5rem,env(safe-area-inset-top))] max-w-2xl w-full mx-auto text-white/90 pointer-events-none">
            <div className="text-[13px] font-extrabold uppercase tracking-wider text-white/70">
              QUARTER {score.quarter}
            </div>
            <div className="text-[44px] leading-none font-extrabold tabular-nums text-white/75">
              {fmtClock(clockRemaining)}
            </div>
          </div>

          <div
            className="bg-white w-full max-w-lg mx-auto rounded-t-[24px] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl space-y-2.5 max-h-[76vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 pb-1">
              <div>
                <h3 className="text-xl font-extrabold text-slate-900 leading-tight">
                  Swap {shortPlayerName(swapOffTarget.player)} off
                </h3>
                <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
                  {getFullPosName(swapOffTarget.slot)} ·{' '}
                  {Math.round((swapOffTarget.player.active || 0) / 60)} min on ground
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwapOffTarget(null)}
                className="h-11 px-3 text-[15px] font-bold text-blue-700 cursor-pointer shrink-0"
              >
                Cancel
              </button>
            </div>

            <div className="overflow-y-auto space-y-2.5">
              {benchSortedByLeastTime.map((candidate, idx) => {
                const candidateMins = Math.round((candidate.active || 0) / 60);
                const isSuggested = idx === 0;
                return (
                  <div
                    key={candidate.id}
                    className="bg-white border border-slate-200 rounded-[14px] px-3.5 py-3 flex items-center gap-3"
                  >
                    <div className="flex-1 min-w-0">
                      {isSuggested && (
                        <div className="text-xs font-extrabold text-emerald-700">
                          Fewest minutes - suggested
                        </div>
                      )}
                      <div className="text-base font-bold text-slate-900 truncate">
                        {shortPlayerName(candidate)}
                      </div>
                      <div className="text-[13px] text-slate-600 tabular-nums">
                        {candidateMins} min played so far
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onSwapPlayers(swapOffTarget.player.id, candidate.id);
                        setSwapOffTarget(null);
                      }}
                      className={`min-w-[88px] h-11 px-4 rounded-xl text-[15px] font-extrabold cursor-pointer shrink-0 transition ${
                        isSuggested
                          ? 'bg-blue-600 hover:bg-blue-700 text-white'
                          : 'border border-slate-300 bg-white hover:bg-slate-50 text-blue-700'
                      }`}
                    >
                      Swap in
                    </button>
                  </div>
                );
              })}

              {benchSortedByLeastTime.length === 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center text-sm text-slate-600">
                  No players currently on the bench.
                </div>
              )}
            </div>

            <div className="pt-1 flex items-center justify-between gap-2 text-[13px] text-slate-600">
              <span>Sorted by least game time, so rotations stay fair.</span>
              <button
                type="button"
                onClick={() => {
                  onBenchPlayer(swapOffTarget.player.id);
                  setSwapOffTarget(null);
                }}
                className="text-xs font-bold text-rose-600 hover:underline shrink-0 cursor-pointer"
              >
                Move to bench
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
