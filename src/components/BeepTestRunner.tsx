import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Flag,
  Pause,
  Play,
  RotateCcw,
  Save,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  BEEP_TEST_LEVELS,
  estimateBeepVo2Max,
  formatBeepScore,
  getBeepLevelSpec,
  getTotalCompletedShuttles,
} from '../data/beepTestLevels';
import {
  playBeepTestCue,
  speakBeepCue,
  stopBeepVoice,
  unlockBeepAudio,
} from '../utils/beepTestAudio';
import type { LiveActivityMetricEntry, Player, TrainingSessionLog } from '../types';

export interface BeepTestRecordedResult {
  id: string;
  playerId?: string;
  playerName: string;
  playerNumber?: string;
  level: number;
  shuttle: number;
  scoreLabel: string;
  distanceMeters: number;
  vo2Max: number;
  recordedAt: number;
}

interface BeepTestRunnerProps {
  players: Player[];
  connectedPlayer: Player | null;
  teamId?: string;
  teamName?: string;
  coachName?: string;
  planId: string;
  planName: string;
  trainingLogs: TrainingSessionLog[];
  onSaveTrainingLogs?: (nextLogs: TrainingSessionLog[]) => void;
  onNotify?: (msg: string) => void;
}

type RunnerPhase = 'idle' | 'countdown' | 'running' | 'paused' | 'finished';

interface ParticipantState {
  warnings: number;
  finished?: BeepTestRecordedResult;
}

export default function BeepTestRunner({
  players,
  connectedPlayer,
  teamId,
  teamName,
  coachName,
  planId,
  planName,
  trainingLogs,
  onSaveTrainingLogs,
  onNotify,
}: BeepTestRunnerProps) {
  // Audio & Setup configuration
  const [muted, setMuted] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [volume, setVolume] = useState(0.85);
  const [startLevel, setStartLevel] = useState(1);
  const [coneDistanceM, setConeDistanceM] = useState<20 | 15>(20);
  const [showInstructions, setShowInstructions] = useState(true);
  const [showLevelTable, setShowLevelTable] = useState(false);

  // Runner clock state
  const [phase, setPhase] = useState<RunnerPhase>('idle');
  const [countdownSec, setCountdownSec] = useState(5);
  const [currentLevel, setCurrentLevel] = useState(1);
  const [currentShuttle, setCurrentShuttle] = useState(1); // 1-based shuttle currently being run
  const [shuttleRemainingMs, setShuttleRemainingMs] = useState<number>(() =>
    Math.round(getBeepLevelSpec(1).shuttleSeconds * 1000)
  );
  const [beepFlash, setBeepFlash] = useState<'none' | 'shuttle' | 'level'>('none');

  // Squad tracking
  const availableSquad = useMemo(
    () =>
      [...players]
        .filter((p) => p.status === 'available')
        .sort((a, b) => {
          const na = parseInt(a.number, 10);
          const nb = parseInt(b.number, 10);
          if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
          return a.name.localeCompare(b.name);
        }),
    [players]
  );

  const [selectedRunnerIds, setSelectedRunnerIds] = useState<string[]>(() =>
    connectedPlayer ? [connectedPlayer.id] : []
  );

  useEffect(() => {
    if (connectedPlayer && phase === 'idle' && selectedRunnerIds.length === 0) {
      setSelectedRunnerIds([connectedPlayer.id]);
    }
  }, [connectedPlayer, phase, selectedRunnerIds.length]);

  const [participantStates, setParticipantStates] = useState<Record<string, ParticipantState>>({});
  const [soloResult, setSoloResult] = useState<BeepTestRecordedResult | null>(null);
  const [savedToLogs, setSavedToLogs] = useState(false);

  // Timing refs for drift-free shuttle transitions
  const deadlineMsRef = useRef<number>(0);
  const countdownDeadlineRef = useRef<number>(0);
  const lastCountdownSpokenRef = useRef<number>(-1);
  const flashTimerRef = useRef<number | null>(null);

  const activeLevelSpec = useMemo(() => getBeepLevelSpec(currentLevel), [currentLevel]);

  // Scale shuttle time if using 15m junior cones? Actually keeping 20m cadence at 20m or scaling 15/20 keeps effort realistic
  const shuttleDurationMs = useMemo(() => {
    const baseMs = activeLevelSpec.shuttleSeconds * 1000;
    return coneDistanceM === 15 ? Math.round(baseMs * 0.78) : Math.round(baseMs);
  }, [activeLevelSpec.shuttleSeconds, coneDistanceM]);

  // Last completed shuttle score (before the shuttle currently in flight finishes)
  const lastCompletedScore = useMemo(() => {
    if (phase === 'idle' || phase === 'countdown') {
      return { level: startLevel, shuttle: 0 };
    }
    if (currentShuttle > 1) {
      return { level: currentLevel, shuttle: currentShuttle - 1 };
    }
    if (currentLevel > startLevel) {
      const prevSpec = getBeepLevelSpec(currentLevel - 1);
      return { level: currentLevel - 1, shuttle: prevSpec.shuttles };
    }
    return { level: startLevel, shuttle: 0 };
  }, [phase, startLevel, currentLevel, currentShuttle]);

  const completedShuttlesTotal = useMemo(
    () =>
      getTotalCompletedShuttles(
        lastCompletedScore.level,
        lastCompletedScore.shuttle,
        startLevel
      ),
    [lastCompletedScore, startLevel]
  );

  const totalDistanceMeters = completedShuttlesTotal * coneDistanceM;
  const currentVo2Max = useMemo(
    () => estimateBeepVo2Max(lastCompletedScore.level, lastCompletedScore.shuttle),
    [lastCompletedScore]
  );

  const triggerFlash = useCallback((kind: 'shuttle' | 'level') => {
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    setBeepFlash(kind);
    flashTimerRef.current = window.setTimeout(() => setBeepFlash('none'), 420);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      stopBeepVoice();
    };
  }, []);

  // Keep idle clock aligned with startLevel & coneDistanceM before start
  useEffect(() => {
    if (phase !== 'idle') return;
    setCurrentLevel(startLevel);
    setCurrentShuttle(1);
    const spec = getBeepLevelSpec(startLevel);
    const dur = coneDistanceM === 15 ? Math.round(spec.shuttleSeconds * 780) : Math.round(spec.shuttleSeconds * 1000);
    setShuttleRemainingMs(dur);
  }, [startLevel, coneDistanceM, phase]);

  const beginLevelOne = useCallback(() => {
    const spec = getBeepLevelSpec(startLevel);
    const durMs = coneDistanceM === 15 ? Math.round(spec.shuttleSeconds * 780) : Math.round(spec.shuttleSeconds * 1000);
    setCurrentLevel(startLevel);
    setCurrentShuttle(1);
    setShuttleRemainingMs(durMs);
    deadlineMsRef.current = performance.now() + durMs;
    setPhase('running');
    triggerFlash('level');
    playBeepTestCue('level_up', {
      muted,
      volume,
      voiceEnabled,
      level: startLevel,
    });
  }, [startLevel, coneDistanceM, muted, volume, voiceEnabled, triggerFlash]);

  const handleStartTest = () => {
    unlockBeepAudio();
    setSavedToLogs(false);
    setSoloResult(null);
    setParticipantStates({});
    setCountdownSec(5);
    lastCountdownSpokenRef.current = -1;
    countdownDeadlineRef.current = performance.now() + 5000;
    setPhase('countdown');
    if (voiceEnabled && !muted) {
      speakBeepCue(`20 metre beep test starting in 5 seconds. Line up at A.`, true, volume);
    }
  };

  const handlePause = () => {
    if (phase === 'countdown') {
      stopBeepVoice();
      setPhase('idle');
      return;
    }
    if (phase !== 'running') return;
    const rem = Math.max(0, Math.round(deadlineMsRef.current - performance.now()));
    setShuttleRemainingMs(rem);
    stopBeepVoice();
    setPhase('paused');
  };

  const handleResume = () => {
    if (phase !== 'paused') return;
    unlockBeepAudio();
    deadlineMsRef.current = performance.now() + Math.max(150, shuttleRemainingMs);
    setPhase('running');
  };

  const handleFinishTest = useCallback(() => {
    stopBeepVoice();
    setPhase('finished');
    playBeepTestCue('complete', { muted, volume, voiceEnabled });

    const finalScore = lastCompletedScore;
    const shuttlesDone = getTotalCompletedShuttles(finalScore.level, finalScore.shuttle, startLevel);
    const dist = shuttlesDone * coneDistanceM;
    const vo2 = estimateBeepVo2Max(finalScore.level, finalScore.shuttle);

    // Auto-record any still-running selected players at the test finish mark
    setParticipantStates((prev) => {
      const next = { ...prev };
      selectedRunnerIds.forEach((pid) => {
        if (!next[pid]?.finished) {
          const p = availableSquad.find((x) => x.id === pid);
          if (p) {
            next[pid] = {
              ...(next[pid] || { warnings: 0 }),
              finished: {
                id: `beep-${pid}-${Date.now()}`,
                playerId: p.id,
                playerName: p.name,
                playerNumber: p.number,
                level: finalScore.level,
                shuttle: finalScore.shuttle,
                scoreLabel: formatBeepScore(finalScore.level, finalScore.shuttle),
                distanceMeters: dist,
                vo2Max: vo2,
                recordedAt: Date.now(),
              },
            };
          }
        }
      });
      return next;
    });

    if (selectedRunnerIds.length === 0) {
      setSoloResult({
        id: `beep-solo-${Date.now()}`,
        playerId: connectedPlayer?.id,
        playerName: connectedPlayer ? connectedPlayer.name : teamName || 'Squad Runner',
        playerNumber: connectedPlayer?.number,
        level: finalScore.level,
        shuttle: finalScore.shuttle,
        scoreLabel: formatBeepScore(finalScore.level, finalScore.shuttle),
        distanceMeters: dist,
        vo2Max: vo2,
        recordedAt: Date.now(),
      });
    }
  }, [
    muted,
    volume,
    voiceEnabled,
    lastCompletedScore,
    startLevel,
    coneDistanceM,
    selectedRunnerIds,
    availableSquad,
    connectedPlayer,
    teamName,
  ]);

  const handleReset = () => {
    stopBeepVoice();
    setPhase('idle');
    setCurrentLevel(startLevel);
    setCurrentShuttle(1);
    const spec = getBeepLevelSpec(startLevel);
    const dur = coneDistanceM === 15 ? Math.round(spec.shuttleSeconds * 780) : Math.round(spec.shuttleSeconds * 1000);
    setShuttleRemainingMs(dur);
    setParticipantStates({});
    setSoloResult(null);
    setSavedToLogs(false);
  };

  // High-precision countdown tick
  useEffect(() => {
    if (phase !== 'countdown') return;
    const timer = window.setInterval(() => {
      const remMs = countdownDeadlineRef.current - performance.now();
      const remSec = Math.max(0, Math.ceil(remMs / 1000));
      setCountdownSec(remSec);

      if (remSec > 0 && remSec <= 3 && lastCountdownSpokenRef.current !== remSec) {
        lastCountdownSpokenRef.current = remSec;
        playBeepTestCue('countdown', { muted, volume });
      }

      if (remMs <= 0) {
        window.clearInterval(timer);
        beginLevelOne();
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [phase, muted, volume, beginLevelOne]);

  // High-precision shuttle interval loop
  useEffect(() => {
    if (phase !== 'running') return;

    const timer = window.setInterval(() => {
      const now = performance.now();
      const remMs = deadlineMsRef.current - now;

      if (remMs <= 0) {
        const spec = getBeepLevelSpec(currentLevel);
        if (currentShuttle < spec.shuttles) {
          const nextShuttle = currentShuttle + 1;
          const durMs =
            coneDistanceM === 15
              ? Math.round(spec.shuttleSeconds * 780)
              : Math.round(spec.shuttleSeconds * 1000);
          deadlineMsRef.current = now + durMs;
          setCurrentShuttle(nextShuttle);
          setShuttleRemainingMs(durMs);
          triggerFlash('shuttle');
          playBeepTestCue('shuttle', { muted, volume });
        } else if (currentLevel < BEEP_TEST_LEVELS[BEEP_TEST_LEVELS.length - 1].level) {
          const nextLevel = currentLevel + 1;
          const nextSpec = getBeepLevelSpec(nextLevel);
          const durMs =
            coneDistanceM === 15
              ? Math.round(nextSpec.shuttleSeconds * 780)
              : Math.round(nextSpec.shuttleSeconds * 1000);
          deadlineMsRef.current = now + durMs;
          setCurrentLevel(nextLevel);
          setCurrentShuttle(1);
          setShuttleRemainingMs(durMs);
          triggerFlash('level');
          playBeepTestCue('level_up', {
            muted,
            volume,
            voiceEnabled,
            level: nextLevel,
          });
        } else {
          window.clearInterval(timer);
          handleFinishTest();
        }
      } else {
        setShuttleRemainingMs(Math.round(remMs));
      }
    }, 40);

    return () => window.clearInterval(timer);
  }, [
    phase,
    currentLevel,
    currentShuttle,
    coneDistanceM,
    muted,
    volume,
    voiceEnabled,
    triggerFlash,
    handleFinishTest,
  ]);

  const handleToggleRunner = (pid: string) => {
    if (phase === 'running' || phase === 'countdown') return;
    setSelectedRunnerIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const handleWarnRunner = (pid: string) => {
    setParticipantStates((prev) => {
      const cur = prev[pid] || { warnings: 0 };
      if (cur.finished) return prev;
      return {
        ...prev,
        [pid]: { ...cur, warnings: Math.min(2, cur.warnings + 1) },
      };
    });
  };

  const handleRecordRunnerOut = (player: Player) => {
    const score = lastCompletedScore;
    const shuttlesDone = getTotalCompletedShuttles(score.level, score.shuttle, startLevel);
    const dist = shuttlesDone * coneDistanceM;
    const vo2 = estimateBeepVo2Max(score.level, score.shuttle);
    const result: BeepTestRecordedResult = {
      id: `beep-${player.id}-${Date.now()}`,
      playerId: player.id,
      playerName: player.name,
      playerNumber: player.number,
      level: score.level,
      shuttle: score.shuttle,
      scoreLabel: formatBeepScore(score.level, score.shuttle),
      distanceMeters: dist,
      vo2Max: vo2,
      recordedAt: Date.now(),
    };
    setParticipantStates((prev) => ({
      ...prev,
      [player.id]: {
        warnings: Math.max(1, prev[player.id]?.warnings || 0),
        finished: result,
      },
    }));
    onNotify?.(
      `Recorded #${player.number} ${player.name}: Level ${result.scoreLabel} (${result.distanceMeters}m)`
    );
  };

  const recordedResults = useMemo(() => {
    const list: BeepTestRecordedResult[] = [];
    selectedRunnerIds.forEach((pid) => {
      const fin = participantStates[pid]?.finished;
      if (fin) list.push(fin);
    });
    if (list.length === 0 && soloResult) {
      list.push(soloResult);
    }
    return list;
  }, [selectedRunnerIds, participantStates, soloResult]);

  const handleSaveResultsToLogs = () => {
    if (!onSaveTrainingLogs) return;
    const toSave =
      recordedResults.length > 0
        ? recordedResults
        : [
            {
              id: `beep-cur-${Date.now()}`,
              playerId: connectedPlayer?.id,
              playerName: connectedPlayer ? connectedPlayer.name : teamName || 'Squad',
              playerNumber: connectedPlayer?.number,
              level: lastCompletedScore.level,
              shuttle: lastCompletedScore.shuttle,
              scoreLabel: formatBeepScore(lastCompletedScore.level, lastCompletedScore.shuttle),
              distanceMeters: totalDistanceMeters,
              vo2Max: currentVo2Max,
              recordedAt: Date.now(),
            },
          ];

    const today = new Date().toISOString().slice(0, 10);
    const resolvedTeamId = teamId || 'default';
    const newEntries: LiveActivityMetricEntry[] = toSave.map((res, idx) => ({
      id: `beep-log-${Date.now()}-${idx}`,
      category: 'running',
      activityKey: 'beep_test',
      label: `${coneDistanceM}m Beep Test`,
      playerId: res.playerId,
      playerName: res.playerName,
      playerNumber: res.playerNumber,
      value: `Lvl ${res.scoreLabel} (${res.distanceMeters}m)`,
      numericValue: Number(res.scoreLabel),
      unit: 'lvl',
      note: `Est. VO2 max ${res.vo2Max} ml/kg/min · Track ${coneDistanceM}m`,
      recordedAt: res.recordedAt,
    }));

    const existingIdx = trainingLogs.findIndex(
      (l) => l.date === today && (l.teamId || 'default') === resolvedTeamId
    );
    if (existingIdx >= 0) {
      const next = trainingLogs.map((log, i) =>
        i === existingIdx
          ? { ...log, entries: [...newEntries, ...log.entries], updatedAt: Date.now() }
          : log
      );
      onSaveTrainingLogs(next);
    } else {
      const now = Date.now();
      onSaveTrainingLogs([
        {
          id: `session-beep-${now}`,
          teamId: resolvedTeamId,
          date: today,
          title: `${coneDistanceM}m Beep Test${toSave.length === 1 && toSave[0].playerName ? ` · ${toSave[0].playerName}` : ''}`,
          planId,
          coachName: coachName || 'Coach',
          sessionNote: `${planName} · ${toSave.length} Beep Test result${toSave.length === 1 ? '' : 's'}`,
          entries: newEntries,
          createdAt: now,
          updatedAt: now,
        },
        ...trainingLogs,
      ]);
    }

    setSavedToLogs(true);
    onNotify?.(
      `Saved ${toSave.length} Beep Test result${toSave.length === 1 ? '' : 's'} to Training Logs`
    );
  };

  const progressPct =
    phase === 'running' || phase === 'paused'
      ? Math.min(100, Math.max(0, ((shuttleDurationMs - shuttleRemainingMs) / shuttleDurationMs) * 100))
      : 0;
  const headingToB = currentShuttle % 2 === 1;

  return (
    <div className="space-y-6">
      {/* Top Bar: Audio Settings & Test Sound + Setup Toggle */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-bold text-emerald-700 flex items-center gap-2">
            <Activity className="w-3.5 h-3.5" />
            <span>Multi-Stage Fitness Test · Levels 1–21</span>
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
            {coneDistanceM}m Beep Test &amp; Audio Pacer
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              unlockBeepAudio();
              playBeepTestCue('test', { muted: false, volume, voiceEnabled });
              onNotify?.('Played Beep Test speaker check');
            }}
            className="min-h-[42px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
          >
            <Volume2 className="w-4 h-4 text-emerald-400" />
            <span>Test Beep Sound</span>
          </button>

          <button
            type="button"
            onClick={() => setVoiceEnabled((v) => !v)}
            className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-bold cursor-pointer transition whitespace-nowrap ${
              voiceEnabled
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            {voiceEnabled ? 'Voice Level Callouts: On' : 'Pure Beep Tones Only'}
          </button>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
              muted
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span>{muted ? 'Muted' : 'Sound On'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowInstructions((v) => !v)}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{showInstructions ? 'Hide Instructions' : 'Setup & Instructions'}</span>
          </button>
        </div>
      </div>

      {/* Main 12-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT 7 COLS: Live High-Contrast Pacer + Setup Options + Squad Drop-Out Tracker */}
        <div className="lg:col-span-7 space-y-6">
          {/* Primary Beep Test Instrument */}
          <section
            className={`rounded-3xl p-5 sm:p-6 text-white space-y-5 transition-colors duration-200 border ${
              beepFlash === 'level'
                ? 'bg-emerald-950 border-emerald-400'
                : beepFlash === 'shuttle'
                  ? 'bg-slate-900 border-amber-400'
                  : 'bg-slate-950 border-slate-800'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-emerald-400 flex items-center gap-2">
                  <span>
                    {phase === 'countdown'
                      ? 'Prepare Behind Line A'
                      : phase === 'finished'
                        ? 'Test Complete'
                        : `Speed ${activeLevelSpec.speedKmh.toFixed(1)} km/h`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-300">
                    {(shuttleDurationMs / 1000).toFixed(2)}s / {coneDistanceM}m shuttle
                  </span>
                </div>
                <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-1 font-mono tabular-nums">
                  {phase === 'countdown'
                    ? `Starting in ${countdownSec}s`
                    : `Level ${currentLevel} · Shuttle ${currentShuttle}/${activeLevelSpec.shuttles}`}
                </h3>
              </div>

              <div className="text-right font-mono tabular-nums">
                <div className="text-xs text-slate-400 font-semibold">Completed Score</div>
                <div className="text-2xl font-black text-amber-300">
                  {formatBeepScore(lastCompletedScore.level, lastCompletedScore.shuttle)}
                </div>
              </div>
            </div>

            {/* Shuttle Progress Stage */}
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 sm:p-5 space-y-4">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-slate-400">
                    {phase === 'countdown'
                      ? 'Line up at Line A'
                      : phase === 'finished'
                        ? 'Final Distance & Estimate'
                        : headingToB
                          ? `Run Line A → Line B (${coneDistanceM}m)`
                          : `Turn & Run Line B → Line A (${coneDistanceM}m)`}
                  </div>
                  <div className="font-mono tabular-nums text-5xl sm:text-6xl font-black text-emerald-400 tracking-tight mt-1">
                    {phase === 'countdown'
                      ? `0:0${countdownSec}`
                      : `${(shuttleRemainingMs / 1000).toFixed(1)}s`}
                  </div>
                </div>

                <div className="text-right space-y-1 font-mono tabular-nums">
                  <div className="text-xs text-slate-400">
                    Distance <strong className="text-white">{totalDistanceMeters}m</strong>
                  </div>
                  <div className="text-xs text-slate-400">
                    Est. VO2 max <strong className="text-cyan-300">{currentVo2Max}</strong>
                  </div>
                </div>
              </div>

              {/* Direction Lane Indicator */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 font-mono">
                  <span className={!headingToB && phase === 'running' ? 'text-emerald-400' : ''}>
                    LINE A
                  </span>
                  <span>
                    {phase === 'running'
                      ? headingToB
                        ? 'Running to B →'
                        : '← Returning to A'
                      : `${coneDistanceM}m Track`}
                  </span>
                  <span className={headingToB && phase === 'running' ? 'text-emerald-400' : ''}>
                    LINE B
                  </span>
                </div>
                <div className="h-3 rounded-full bg-slate-800 overflow-hidden relative">
                  <div
                    className={`h-full transition-none ${
                      beepFlash === 'level' ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                    style={{
                      width: `${progressPct}%`,
                      marginLeft: headingToB ? '0%' : `${100 - progressPct}%`,
                    }}
                  />
                </div>
              </div>

              {/* Volume Quick Slider */}
              <div className="flex items-center gap-3 pt-1">
                <span className="text-xs font-semibold text-slate-400 whitespace-nowrap">
                  Speaker Volume
                </span>
                <input
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={Math.round(volume * 100)}
                  onChange={(e) => setVolume(Number(e.target.value) / 100)}
                  aria-label="Beep test speaker volume"
                  className="flex-1 accent-emerald-400 cursor-pointer"
                />
                <span className="font-mono tabular-nums text-xs font-bold text-slate-300 w-10 text-right">
                  {Math.round(volume * 100)}%
                </span>
              </div>
            </div>

            {/* Transport Controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              {phase === 'idle' || phase === 'finished' ? (
                <button
                  type="button"
                  onClick={handleStartTest}
                  className="flex-1 min-w-[160px] min-h-[48px] px-5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{phase === 'finished' ? 'Run New Beep Test' : 'Start Beep Test'}</span>
                </button>
              ) : phase === 'running' || phase === 'countdown' ? (
                <button
                  type="button"
                  onClick={handlePause}
                  className="flex-1 min-w-[140px] min-h-[48px] px-5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <Pause className="w-4 h-4 fill-current" />
                  <span>{phase === 'countdown' ? 'Cancel Start' : 'Pause'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleResume}
                  className="flex-1 min-w-[140px] min-h-[48px] px-5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Resume</span>
                </button>
              )}

              {(phase === 'running' || phase === 'paused') && (
                <button
                  type="button"
                  onClick={handleFinishTest}
                  className="min-h-[48px] px-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                >
                  <Flag className="w-4 h-4 text-emerald-400" />
                  <span>Finish &amp; Record</span>
                </button>
              )}

              {phase !== 'idle' && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="min-h-[48px] px-4 rounded-2xl bg-slate-800 hover:bg-rose-900/60 text-slate-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {/* Pre-Start Quick Track & Level Config */}
            {phase === 'idle' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-slate-400 block">
                    Shuttle Distance
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-900 rounded-xl border border-slate-800">
                    {([20, 15] as const).map((dist) => (
                      <button
                        key={dist}
                        type="button"
                        onClick={() => setConeDistanceM(dist)}
                        className={`min-h-[38px] rounded-lg text-xs font-bold cursor-pointer transition ${
                          coneDistanceM === dist
                            ? 'bg-emerald-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {dist}m {dist === 20 ? '(Standard)' : '(Junior)'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-slate-400 block">
                    Starting Level
                  </span>
                  <select
                    value={startLevel}
                    onChange={(e) => setStartLevel(Number(e.target.value))}
                    className="w-full min-h-[46px] px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  >
                    <option value={1}>Level 1 (Standard · 8.5 km/h)</option>
                    <option value={4}>Level 4 (Warm Start · 10.0 km/h)</option>
                    <option value={6}>Level 6 (Senior AFL · 11.0 km/h)</option>
                    <option value={8}>Level 8 (Elite Endurance · 12.0 km/h)</option>
                  </select>
                </div>
              </div>
            )}
          </section>

          {/* Squad Multi-Runner Live Drop-Out & Scoring Panel */}
          <section className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-600" />
                  <span>Live Squad &amp; Athlete Scoring</span>
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Select runners before starting, then tap <strong>Warn</strong> (1st miss) or{' '}
                  <strong>Out</strong> (2nd miss) during the test to lock in their Level.Shuttle score.
                </p>
              </div>

              {phase === 'idle' && availableSquad.length > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedRunnerIds(availableSquad.map((p) => p.id))}
                    className="min-h-[36px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 cursor-pointer transition"
                  >
                    Select All ({availableSquad.length})
                  </button>
                  {selectedRunnerIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedRunnerIds([])}
                      className="min-h-[36px] px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-600 cursor-pointer transition"
                    >
                      Clear
                    </button>
                  )}
                </div>
              )}
            </div>

            {availableSquad.length === 0 ? (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600">
                No squad players loaded. You can still run the full Beep Test timer and save your score directly to Training Logs.
              </div>
            ) : phase === 'idle' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                {availableSquad.map((player) => {
                  const checked = selectedRunnerIds.includes(player.id);
                  return (
                    <button
                      key={player.id}
                      type="button"
                      onClick={() => handleToggleRunner(player.id)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                        checked
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <span className="text-xs font-bold truncate">
                        #{player.number || '-'} {player.name}
                      </span>
                      {checked && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            ) : selectedRunnerIds.length === 0 ? (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-700">
                  Running in solo / group timer mode. Current score:{' '}
                  <strong className="font-mono tabular-nums text-slate-900">
                    Level {formatBeepScore(lastCompletedScore.level, lastCompletedScore.shuttle)}
                  </strong>
                </div>
                {onSaveTrainingLogs && phase === 'finished' && (
                  <button
                    type="button"
                    onClick={handleSaveResultsToLogs}
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savedToLogs ? 'Saved to Logs' : 'Save Score'}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                {selectedRunnerIds.map((pid) => {
                  const player = availableSquad.find((p) => p.id === pid);
                  if (!player) return null;
                  const state = participantStates[pid] || { warnings: 0 };
                  return (
                    <div
                      key={pid}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-white"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 truncate">
                          #{player.number || '-'} {player.name}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                          {state.finished ? (
                            <span className="text-emerald-700 font-bold">
                              Score {state.finished.scoreLabel} · {state.finished.distanceMeters}m · VO2 {state.finished.vo2Max}
                            </span>
                          ) : state.warnings > 0 ? (
                            <span className="text-amber-700 font-bold">
                              1st Miss Warning · Next miss ends test
                            </span>
                          ) : (
                            <span>On pace · Lvl {currentLevel}.{currentShuttle}</span>
                          )}
                        </div>
                      </div>

                      {!state.finished && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={state.warnings >= 1}
                            onClick={() => handleWarnRunner(pid)}
                            className="min-h-[38px] px-3 rounded-xl bg-amber-50 hover:bg-amber-100 disabled:opacity-40 border border-amber-200 text-amber-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>{state.warnings >= 1 ? 'Warned' : '1st Miss'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRecordRunnerOut(player)}
                            className="min-h-[38px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
                          >
                            Out ({formatBeepScore(lastCompletedScore.level, lastCompletedScore.shuttle)})
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Recorded Results Summary + Save to Training Logs */}
            {(recordedResults.length > 0 || phase === 'finished') && (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-emerald-700" />
                    <span>
                      {recordedResults.length > 0
                        ? `${recordedResults.length} Beep Test score${recordedResults.length === 1 ? '' : 's'} ready`
                        : `Test ended at Level ${formatBeepScore(lastCompletedScore.level, lastCompletedScore.shuttle)}`}
                    </span>
                  </div>
                  <p className="text-xs text-emerald-800 font-mono tabular-nums">
                    {recordedResults
                      .slice(0, 3)
                      .map((r) => `${r.playerName}: ${r.scoreLabel}`)
                      .join(' · ')}
                    {recordedResults.length > 3 ? ` · +${recordedResults.length - 3} more` : ''}
                  </p>
                </div>

                {onSaveTrainingLogs && (
                  <button
                    type="button"
                    onClick={handleSaveResultsToLogs}
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                  >
                    <Save className="w-4 h-4" />
                    <span>{savedToLogs ? 'Saved to Training Logs' : 'Save Results to Logs'}</span>
                  </button>
                )}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT 5 COLS: Setup Diagram, Step-by-Step Instructions & Level Standards Table */}
        <div className="lg:col-span-5 space-y-6">
          {showInstructions && (
            <section className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-4">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Field Setup &amp; Beep Test Instructions
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Follow these 4 steps to run an accurate {coneDistanceM}m multi-stage shuttle test.
                </p>
              </div>

              {/* Clean 20m / 15m Track Setup Diagram */}
              <div className="rounded-2xl bg-slate-900 p-4 border border-slate-800">
                <svg
                  viewBox="0 0 360 130"
                  className="w-full h-auto"
                  role="img"
                  aria-label={`${coneDistanceM} metre Beep Test cone track setup between Line A and Line B`}
                >
                  {/* Grass stripes */}
                  <rect x="0" y="0" width="360" height="130" rx="12" fill="#0f291e" />
                  <rect x="180" y="0" width="180" height="130" rx="12" fill="#133326" />

                  {/* Line A */}
                  <line x1="56" y1="22" x2="56" y2="108" stroke="#f8fafc" strokeWidth="2.5" strokeDasharray="4 4" />
                  <circle cx="56" cy="24" r="5" fill="#f97316" />
                  <circle cx="56" cy="65" r="5" fill="#f97316" />
                  <circle cx="56" cy="106" r="5" fill="#f97316" />
                  <text x="56" y="15" textAnchor="middle" fill="#f8fafc" fontSize="10" fontWeight="700">
                    LINE A
                  </text>

                  {/* Line B */}
                  <line x1="304" y1="22" x2="304" y2="108" stroke="#f8fafc" strokeWidth="2.5" strokeDasharray="4 4" />
                  <circle cx="304" cy="24" r="5" fill="#f97316" />
                  <circle cx="304" cy="65" r="5" fill="#f97316" />
                  <circle cx="304" cy="106" r="5" fill="#f97316" />
                  <text x="304" y="15" textAnchor="middle" fill="#f8fafc" fontSize="10" fontWeight="700">
                    LINE B
                  </text>

                  {/* Runner lane arrows */}
                  <line x1="68" y1="45" x2="292" y2="45" stroke="#34d399" strokeWidth="2.5" />
                  <polygon points="292,45 284,40 284,50" fill="#34d399" />

                  <line x1="292" y1="86" x2="68" y2="86" stroke="#fbbf24" strokeWidth="2.5" strokeDasharray="5 4" />
                  <polygon points="68,86 76,81 76,91" fill="#fbbf24" />

                  {/* Distance callout */}
                  <rect x="132" y="54" width="96" height="22" rx="6" fill="#0f172a" stroke="#334155" />
                  <text x="180" y="69" textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="700">
                    {coneDistanceM}m Track
                  </text>

                  <text x="180" y="121" textAnchor="middle" fill="#94a3b8" fontSize="9.5">
                    1.5m lane width per runner · Foot on or over line before beep
                  </text>
                </svg>
              </div>

              <ol className="divide-y divide-slate-100 border-t border-slate-100">
                <li className="py-3 text-xs leading-relaxed text-slate-700">
                  <strong className="text-slate-900">1. Measure &amp; Cone Track:</strong> Place cones at{' '}
                  <strong>Line A</strong> and <strong>Line B</strong> exactly{' '}
                  <strong>{coneDistanceM} metres</strong> apart on flat turf or court. Space runners ~1.5m apart along Line A.
                </li>
                <li className="py-3 text-xs leading-relaxed text-slate-700">
                  <strong className="text-slate-900">2. Sound &amp; Speaker Check:</strong> Pair a Bluetooth field speaker (or raise device volume) and tap{' '}
                  <strong>Test Beep Sound</strong> above so every athlete hears single shuttle beeps and triple level-up tones.
                </li>
                <li className="py-3 text-xs leading-relaxed text-slate-700">
                  <strong className="text-slate-900">3. Pace &amp; Turning Rule:</strong> Start on the{' '}
                  <strong>Level {startLevel}</strong> tone. Place at least <strong>one foot on or over the opposite line</strong> before the next beep. If early, wait behind the line until the beep sounds before turning.
                </li>
                <li className="py-3 text-xs leading-relaxed text-slate-700">
                  <strong className="text-slate-900">4. Two-Strike Elimination:</strong> Missing the line before a beep once is a{' '}
                  <strong>1st Miss warning</strong>—the runner must catch up on the next shuttle. Missing two consecutive beeps ends their test; record their last completed shuttle (e.g. <strong>10.4</strong>).
                </li>
              </ol>
            </section>
          )}

          {/* Beep Test Levels Reference Table */}
          <section className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-3">
            <button
              type="button"
              onClick={() => setShowLevelTable((v) => !v)}
              className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Level Pace &amp; Shuttle Reference (1–21)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Current: Level {currentLevel} ({activeLevelSpec.speedKmh.toFixed(1)} km/h · {activeLevelSpec.shuttles} shuttles)
                </p>
              </div>
              {showLevelTable ? (
                <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
              )}
            </button>

            {showLevelTable && (
              <div className="max-h-80 overflow-y-auto border-t border-slate-100 pt-2">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 border-b border-slate-100">
                      <th className="py-2 font-bold">Level</th>
                      <th className="py-2 font-bold text-right">Shuttles</th>
                      <th className="py-2 font-bold text-right">Speed</th>
                      <th className="py-2 font-bold text-right">Sec / {coneDistanceM}m</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {BEEP_TEST_LEVELS.map((row) => {
                      const isCurrent = row.level === currentLevel && phase !== 'idle';
                      const sec =
                        coneDistanceM === 15
                          ? (row.shuttleSeconds * 0.78).toFixed(2)
                          : row.shuttleSeconds.toFixed(2);
                      return (
                        <tr
                          key={row.level}
                          className={
                            isCurrent ? 'bg-emerald-50 font-extrabold text-emerald-900' : 'text-slate-700'
                          }
                        >
                          <td className="py-2">Lvl {row.level}</td>
                          <td className="py-2 text-right">{row.shuttles}</td>
                          <td className="py-2 text-right">{row.speedKmh.toFixed(1)} km/h</td>
                          <td className="py-2 text-right">{sec}s</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
