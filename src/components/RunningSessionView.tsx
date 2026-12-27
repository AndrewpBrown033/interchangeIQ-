import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Flag,
  Footprints,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  SkipForward,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Watch,
} from 'lucide-react';
import type {
  RunningActivityType,
  RunningBoundaryGoal,
  RunningWorkoutTemplate,
  ShuttleRepLog,
  TrainingSessionLog,
} from '../types';
import {
  DEFAULT_RUNNING_WORKOUTS,
  buildAppleWatchSetupSteps,
  buildRunningSequence,
  computeShuttleCapResult,
  formatAppleWatchRecipeText,
  formatMinSec,
  loadSavedRunningWorkouts,
  saveRunningWorkouts,
} from '../utils/runningWorkouts';
import {
  addLockScreenTimerCommandListener,
  computeRemainingSecondsFromTarget,
  computeTargetEndTimeMs,
  formatLockScreenSubtitle,
  isLockScreenTimerSupported,
  startLockScreenTimer,
  stopLockScreenTimer,
  updateLockScreenTimer,
} from '../utils/lockScreenTimer';

interface RunningSessionViewProps {
  teamId?: string;
  teamName?: string;
  coachName?: string;
  trainingLogs?: TrainingSessionLog[];
  onSaveTrainingLogs?: (nextLogs: TrainingSessionLog[]) => void;
}

const ACTIVITIES: RunningActivityType[] = ['Outdoor Run', 'HIIT', 'Mixed Cardio'];

function playIntervalTone(kind: 'work' | 'recovery' | 'finish' | 'tick') {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'work') {
      osc.frequency.setValueAtTime(880, now);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.29);
    } else if (kind === 'recovery') {
      osc.frequency.setValueAtTime(523.25, now);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.start(now);
      osc.stop(now + 0.27);
    } else if (kind === 'finish') {
      osc.frequency.setValueAtTime(659.25, now);
      osc.frequency.setValueAtTime(987.77, now + 0.14);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      osc.start(now);
      osc.stop(now + 0.42);
    } else {
      osc.frequency.setValueAtTime(740, now);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.09);
    }
  } catch {
    // Web Audio unavailable
  }
}

export default function RunningSessionView({
  teamId,
  teamName,
  coachName,
  trainingLogs = [],
  onSaveTrainingLogs,
}: RunningSessionViewProps) {
  const [workouts, setWorkouts] = useState<RunningWorkoutTemplate[]>(() =>
    loadSavedRunningWorkouts(teamId)
  );
  const [selectedId, setSelectedId] = useState<string>(() => {
    const initial = loadSavedRunningWorkouts(teamId);
    return initial[0]?.id || DEFAULT_RUNNING_WORKOUTS[0].id;
  });

  // Reload library if active team changes
  useEffect(() => {
    const nextList = loadSavedRunningWorkouts(teamId);
    setWorkouts(nextList);
    setSelectedId(nextList[0]?.id || DEFAULT_RUNNING_WORKOUTS[0].id);
  }, [teamId]);

  const savedSelected = useMemo(
    () => workouts.find((w) => w.id === selectedId) || workouts[0] || DEFAULT_RUNNING_WORKOUTS[0],
    [workouts, selectedId]
  );

  // Live editable draft mirroring the active Apple Watch Custom Workout
  const [draft, setDraft] = useState<RunningWorkoutTemplate>(savedSelected);
  useEffect(() => {
    setDraft(savedSelected);
  }, [savedSelected]);

  const isDirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(savedSelected), [draft, savedSelected]);

  const sequence = useMemo(() => buildRunningSequence(draft), [draft]);
  const watchSteps = useMemo(() => buildAppleWatchSetupSteps(draft), [draft]);

  // Timer Runner State
  const [sessionActive, setSessionActive] = useState<boolean>(false);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [stepSeconds, setStepSeconds] = useState<number>(0); // remaining (timed) OR elapsed (open)
  const [completedSession, setCompletedSession] = useState<boolean>(false);
  const [shuttleLogs, setShuttleLogs] = useState<ShuttleRepLog[]>([]);
  const [soundMuted, setSoundMuted] = useState<boolean>(false);
  const [copiedRecipe, setCopiedRecipe] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const lockScreenSupported = useMemo(() => isLockScreenTimerSupported(), []);
  const targetEndMsRef = useRef<number | null>(null);
  const openStartMsRef = useRef<number | null>(null);
  const lastStepCountdownBeepRef = useRef<number>(-1);

  const activeStep = sequence.steps[stepIndex] || sequence.steps[0];

  const showToast = useCallback((msg: string) => {
    setSavedNotice(msg);
    window.setTimeout(() => {
      setSavedNotice((cur) => (cur === msg ? null : cur));
    }, 3000);
  }, []);

  // Reset runner cleanly whenever selecting a different preset while idle
  const handleSelectWorkout = (id: string) => {
    if (isRunning) return;
    setSelectedId(id);
    setSessionActive(false);
    setCompletedSession(false);
    setStepIndex(0);
    setShuttleLogs([]);
    targetEndMsRef.current = null;
    openStartMsRef.current = null;
  };

  // Keep idle clock aligned with first step when editing before start
  useEffect(() => {
    if (sessionActive || isRunning) return;
    const first = sequence.steps[0];
    setStepIndex(0);
    setStepSeconds(first?.goalType === 'time' ? first.durationSeconds : 0);
  }, [sequence.steps, sessionActive, isRunning]);

  const enterStep = useCallback(
    (nextIdx: number, autoStart = true) => {
      const targetStep = sequence.steps[nextIdx];
      if (!targetStep) {
        // Finished whole workout
        targetEndMsRef.current = null;
        openStartMsRef.current = null;
        setIsRunning(false);
        setSessionActive(false);
        setCompletedSession(true);
        if (!soundMuted) playIntervalTone('finish');
        void stopLockScreenTimer();
        return;
      }

      setStepIndex(nextIdx);
      setCompletedSession(false);
      lastStepCountdownBeepRef.current = -1;

      if (targetStep.goalType === 'time') {
        const dur = targetStep.durationSeconds;
        setStepSeconds(dur);
        targetEndMsRef.current = autoStart ? computeTargetEndTimeMs(dur) : null;
        openStartMsRef.current = null;
        if (autoStart && !soundMuted) {
          playIntervalTone(targetStep.kind === 'recovery' ? 'recovery' : 'work');
        }
        if (autoStart) {
          void startLockScreenTimer({
            title: targetStep.label,
            subtitle: formatLockScreenSubtitle(true, `${draft.title} · ${draft.activityType}`),
            totalSeconds: dur,
            remainingSeconds: dur,
            running: true,
          });
        }
      } else {
        setStepSeconds(0);
        targetEndMsRef.current = null;
        openStartMsRef.current = autoStart ? Date.now() : null;
        if (autoStart) {
          void startLockScreenTimer({
            title: `${targetStep.label} (Open)`,
            subtitle: formatLockScreenSubtitle(true, draft.title),
            totalSeconds: 600,
            remainingSeconds: 600,
            running: true,
          });
        }
      }
    },
    [sequence.steps, soundMuted, draft.title, draft.activityType]
  );

  const handleStartOrResume = useCallback(() => {
    if (!activeStep) return;
    setCompletedSession(false);

    if (!sessionActive) {
      setShuttleLogs([]);
      setSessionActive(true);
      setIsRunning(true);
      enterStep(0, true);
      return;
    }

    setIsRunning(true);
    if (activeStep.goalType === 'time') {
      const rem = stepSeconds > 0 ? stepSeconds : activeStep.durationSeconds;
      targetEndMsRef.current = computeTargetEndTimeMs(rem);
      openStartMsRef.current = null;
      void startLockScreenTimer({
        title: activeStep.label,
        subtitle: formatLockScreenSubtitle(true, draft.title),
        totalSeconds: activeStep.durationSeconds,
        remainingSeconds: rem,
        running: true,
      });
    } else {
      openStartMsRef.current = Date.now() - stepSeconds * 1000;
      targetEndMsRef.current = null;
    }
  }, [activeStep, sessionActive, stepSeconds, enterStep, draft.title]);

  const handlePause = useCallback(() => {
    if (!activeStep) return;
    if (activeStep.goalType === 'time' && targetEndMsRef.current !== null) {
      const rem = computeRemainingSecondsFromTarget(targetEndMsRef.current);
      setStepSeconds(rem);
      targetEndMsRef.current = null;
      void updateLockScreenTimer({
        title: activeStep.label,
        subtitle: formatLockScreenSubtitle(false, draft.title),
        totalSeconds: activeStep.durationSeconds,
        remainingSeconds: rem,
        running: false,
      });
    } else if (activeStep.goalType === 'open' && openStartMsRef.current !== null) {
      const elapsed = Math.max(0, Math.floor((Date.now() - openStartMsRef.current) / 1000));
      setStepSeconds(elapsed);
      openStartMsRef.current = null;
    }
    setIsRunning(false);
  }, [activeStep, draft.title]);

  const handleStopReset = useCallback(() => {
    targetEndMsRef.current = null;
    openStartMsRef.current = null;
    setIsRunning(false);
    setSessionActive(false);
    setCompletedSession(false);
    setStepIndex(0);
    const first = sequence.steps[0];
    setStepSeconds(first?.goalType === 'time' ? first.durationSeconds : 0);
    void stopLockScreenTimer();
  }, [sequence.steps]);

  const handleAdvanceStep = useCallback(() => {
    enterStep(stepIndex + 1, true);
    setSessionActive(true);
    setIsRunning(true);
  }, [enterStep, stepIndex]);

  // Core clock tick for both timed interval countdowns and Open warmup/cooldown count-ups
  useEffect(() => {
    if (!isRunning || !activeStep) return;

    const tick = () => {
      if (activeStep.goalType === 'time') {
        if (targetEndMsRef.current === null) return;
        const rem = computeRemainingSecondsFromTarget(targetEndMsRef.current);
        setStepSeconds(rem);

        if (!soundMuted && rem > 0 && rem <= 3 && lastStepCountdownBeepRef.current !== rem) {
          lastStepCountdownBeepRef.current = rem;
          playIntervalTone('tick');
        }

        if (rem <= 0) {
          enterStep(stepIndex + 1, true);
        }
      } else {
        if (openStartMsRef.current === null) return;
        const elapsed = Math.max(0, Math.floor((Date.now() - openStartMsRef.current) / 1000));
        setStepSeconds(elapsed);
      }
    };

    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [isRunning, activeStep, soundMuted, enterStep, stepIndex]);

  // Sync Lock Screen / Apple Watch play/pause/end remote controls
  useEffect(() => {
    if (!sessionActive) return;
    return addLockScreenTimerCommandListener((command) => {
      if (command === 'end') {
        handleStopReset();
      } else if (command === 'pause') {
        handlePause();
      } else if (command === 'play') {
        handleStartOrResume();
      } else if (isRunning) {
        handlePause();
      } else {
        handleStartOrResume();
      }
    });
  }, [sessionActive, isRunning, handleStopReset, handlePause, handleStartOrResume]);

  // Mark Crossing the Line during a Timed Work Shuttle WITHOUT stopping the countdown clock!
  const handleMarkShuttleCrossedLine = () => {
    if (!activeStep || activeStep.kind !== 'work' || !activeStep.roundIndex) return;
    const round = activeStep.roundIndex;
    const target = activeStep.durationSeconds || draft.workSeconds;
    const elapsed =
      activeStep.goalType === 'time' ? Math.max(1, target - stepSeconds) : Math.max(1, stepSeconds);

    const outcome = computeShuttleCapResult(target, elapsed);
    const entry: ShuttleRepLog = {
      round,
      elapsedSeconds: elapsed,
      targetSeconds: target,
      beatCap: outcome.beatCap,
      deltaSeconds: outcome.deltaSeconds,
    };

    setShuttleLogs((prev) => {
      const others = prev.filter((item) => item.round !== round);
      return [...others, entry].sort((a, b) => a.round - b.round);
    });
    if (!soundMuted) playIntervalTone('tick');
    showToast(`Round ${round}: ${formatMinSec(elapsed)} (${outcome.label})`);
  };

  // Persist / Create / Delete Workouts
  const persistWorkouts = (nextList: RunningWorkoutTemplate[], nextSelectedId?: string) => {
    setWorkouts(nextList);
    saveRunningWorkouts(teamId, nextList);
    if (nextSelectedId) setSelectedId(nextSelectedId);
  };

  const handleSaveCurrent = () => {
    const cleanTitle = draft.title.trim() || 'Custom Running Session';
    const updated: RunningWorkoutTemplate = {
      ...draft,
      title: cleanTitle,
      rounds: Math.max(1, Math.min(40, Number(draft.rounds) || 8)),
      workSeconds: Math.max(5, Number(draft.workSeconds) || 60),
      recoverySeconds: Math.max(5, Number(draft.recoverySeconds) || 30),
      updatedAt: Date.now(),
    };
    const nextList = workouts.map((w) => (w.id === updated.id ? updated : w));
    persistWorkouts(nextList, updated.id);
    showToast(`Saved "${cleanTitle}"`);
  };

  const handleCreateCopyWorkout = () => {
    const id = `run-${Date.now()}`;
    const baseTitle = draft.title.trim() || 'Custom Shuttle';
    const nextTitle = baseTitle === savedSelected.title ? `${baseTitle} (Custom)` : baseTitle;
    const created: RunningWorkoutTemplate = {
      ...draft,
      id,
      title: nextTitle,
      isDefault: false,
      updatedAt: Date.now(),
    };
    persistWorkouts([created, ...workouts], id);
    showToast(`Created "${nextTitle}"`);
  };

  const handleDeleteWorkout = (id: string) => {
    if (workouts.length <= 1) return;
    const remaining = workouts.filter((w) => w.id !== id);
    persistWorkouts(remaining, remaining[0]?.id);
    showToast('Deleted custom workout');
  };

  const handleCopyWatchSteps = async () => {
    try {
      await navigator.clipboard.writeText(formatAppleWatchRecipeText(draft));
      setCopiedRecipe(true);
      window.setTimeout(() => setCopiedRecipe(false), 2000);
    } catch {
      showToast('Copy not supported in this browser');
    }
  };

  const handleLogSessionToFieldLogs = () => {
    if (!onSaveTrainingLogs) return;
    const beatCount = shuttleLogs.filter((s) => s.beatCap).length;
    const summaryText =
      shuttleLogs.length > 0
        ? `${shuttleLogs.length}/${draft.rounds} shuttles marked (${beatCount} under ${formatMinSec(draft.workSeconds)} cap)`
        : `${draft.rounds} x ${formatMinSec(draft.workSeconds)} Work / ${formatMinSec(draft.recoverySeconds)} Rest (${draft.activityType})`;

    const today = new Date().toISOString().slice(0, 10);
    const existingLogIdx = trainingLogs.findIndex((l) => l.date === today && (l.teamId || 'default') === (teamId || 'default'));
    const entry = {
      id: `run-log-${Date.now()}`,
      category: 'running' as const,
      activityKey: 'shuttle_intervals',
      label: draft.title,
      value: summaryText,
      unit: draft.activityType,
      note: shuttleLogs
        .map((s) => `R${s.round}: ${formatMinSec(s.elapsedSeconds)}`)
        .join(', '),
      recordedAt: Date.now(),
    };

    if (existingLogIdx >= 0) {
      const next = [...trainingLogs];
      next[existingLogIdx] = {
        ...next[existingLogIdx],
        entries: [entry, ...next[existingLogIdx].entries],
        updatedAt: Date.now(),
      };
      onSaveTrainingLogs(next);
    } else {
      const now = Date.now();
      onSaveTrainingLogs([
        {
          id: `session-${now}`,
          teamId: teamId || 'default',
          date: today,
          title: `${draft.title} (${teamName || 'Squad'})`,
          coachName: coachName || 'Coach',
          sessionNote: `${draft.activityType} · ${draft.rounds}x (${
            draft.workGoalType === 'time' ? formatMinSec(draft.workSeconds) : 'Open'
          } / ${
            draft.recoveryGoalType === 'time' ? formatMinSec(draft.recoverySeconds) : 'Open'
          })`,
          entries: [entry],
          createdAt: now,
          updatedAt: now,
        },
        ...trainingLogs,
      ]);
    }
    showToast('Saved running session to Training Logs');
  };

  const currentRoundMarked = useMemo(
    () =>
      activeStep?.kind === 'work' && activeStep.roundIndex
        ? shuttleLogs.find((s) => s.round === activeStep.roundIndex)
        : undefined,
    [activeStep, shuttleLogs]
  );

  const workElapsedLive =
    activeStep?.kind === 'work' && activeStep.goalType === 'time'
      ? Math.max(0, activeStep.durationSeconds - stepSeconds)
      : stepSeconds;

  const progressPct =
    activeStep?.goalType === 'time' && activeStep.durationSeconds > 0
      ? Math.min(100, Math.max(0, Math.round(((activeStep.durationSeconds - stepSeconds) / activeStep.durationSeconds) * 100)))
      : 100;

  return (
    <div className="space-y-6">
      {/* Top Preset Selector & Action Strip */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0">
          {workouts.map((w) => {
            const active = w.id === savedSelected.id;
            return (
              <button
                key={w.id}
                type="button"
                disabled={isRunning}
                onClick={() => handleSelectWorkout(w.id)}
                className={`px-3.5 min-h-[40px] rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {w.title}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {savedNotice && (
            <span className="text-xs font-bold text-emerald-700 mr-1">{savedNotice}</span>
          )}
          <button
            type="button"
            onClick={handleSaveCurrent}
            disabled={!isDirty}
            className="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-100 disabled:text-slate-400 text-white text-xs font-extrabold transition cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isDirty ? 'Save Edits' : 'Saved'}</span>
          </button>
          <button
            type="button"
            onClick={handleCreateCopyWorkout}
            className="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold transition cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Workout</span>
          </button>
          {workouts.length > 1 && !savedSelected.isDefault && (
            <button
              type="button"
              disabled={isRunning}
              onClick={() => handleDeleteWorkout(savedSelected.id)}
              title="Delete Custom Workout"
              className="w-10 h-10 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-500 flex items-center justify-center transition cursor-pointer disabled:opacity-40"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main 12-Column Grid: Live Interval Runner + Builder (Left 7 cols) | Apple Watch Mirror & Sequence (Right 5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN */}
        <div className="lg:col-span-7 space-y-6">
          {/* Primary Live Watch-Mirror Runner */}
          <section className="bg-slate-950 text-white rounded-3xl p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                  <Footprints className="w-3.5 h-3.5 shrink-0" />
                  <span>{draft.activityType}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-300 font-mono tabular-nums">
                    Step {Math.min(stepIndex + 1, sequence.steps.length)} of {sequence.steps.length}
                  </span>
                </div>
                <h3 className="text-xl sm:text-2xl font-extrabold text-white truncate mt-1">
                  {completedSession ? `${draft.title} Complete` : activeStep?.label || draft.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSoundMuted((m) => !m)}
                title={soundMuted ? 'Unmute interval tones' : 'Mute interval tones'}
                className="w-11 h-11 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer transition"
              >
                {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>

            {/* Clock Readout */}
            <div className="bg-slate-900 rounded-2xl p-5 border border-slate-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-slate-400">
                    {completedSession
                      ? 'Workout Complete'
                      : activeStep?.goalType === 'open'
                        ? 'Open Pace (Count Up)'
                        : activeStep?.kind === 'work'
                          ? `Shuttle Cap Remaining · Elapsed ${formatMinSec(workElapsedLive)}`
                          : 'Recovery Remaining'}
                  </div>
                  <div
                    className={`font-mono tabular-nums text-5xl sm:text-6xl font-black tracking-tight mt-1 ${
                      activeStep?.kind === 'work'
                        ? 'text-emerald-400'
                        : activeStep?.kind === 'recovery'
                          ? 'text-amber-300'
                          : 'text-white'
                    }`}
                  >
                    {completedSession ? '0:00' : formatMinSec(stepSeconds)}
                  </div>
                </div>

                {/* Live "Beat the Cap" Action during Timed Work Rounds */}
                {sessionActive && activeStep?.kind === 'work' && (
                  <button
                    type="button"
                    onClick={handleMarkShuttleCrossedLine}
                    className="min-h-[48px] px-5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Flag className="w-4 h-4" />
                    <span>
                      {currentRoundMarked
                        ? `Marked ${formatMinSec(currentRoundMarked.elapsedSeconds)}`
                        : 'Crossed Line'}
                    </span>
                  </button>
                )}
              </div>

              {/* Progress Bar for Timed Intervals */}
              {activeStep?.goalType === 'time' && !completedSession && (
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      activeStep.kind === 'recovery' ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              )}

              {activeStep?.kind === 'work' && activeStep.goalType === 'time' && (
                <p className="text-xs text-slate-400 leading-relaxed">
                  Tapping <strong className="text-slate-200">Crossed Line</strong> marks your shuttle split without stopping the{' '}
                  {formatMinSec(activeStep.durationSeconds)} clock—just like Apple Watch time-capped intervals.
                </p>
              )}
            </div>

            {/* Primary Transport Controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              {isRunning ? (
                <button
                  type="button"
                  onClick={handlePause}
                  className="flex-1 min-w-[140px] min-h-[48px] px-5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Pause className="w-4 h-4 fill-current" />
                  <span>Pause</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartOrResume}
                  className="flex-1 min-w-[140px] min-h-[48px] px-5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{sessionActive ? 'Resume' : 'Start Session'}</span>
                </button>
              )}

              {sessionActive && (
                <button
                  type="button"
                  onClick={handleAdvanceStep}
                  className="min-h-[48px] px-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  <SkipForward className="w-4 h-4" />
                  <span>
                    {activeStep?.kind === 'warmup'
                      ? 'Start Shuttles'
                      : stepIndex + 1 >= sequence.steps.length
                        ? 'Finish'
                        : 'Next Step'}
                  </span>
                </button>
              )}

              {(sessionActive || completedSession) && (
                <button
                  type="button"
                  onClick={handleStopReset}
                  className="min-h-[48px] px-4 rounded-2xl bg-slate-800 hover:bg-rose-900/60 text-slate-200 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {lockScreenSupported && (
              <div className="text-xs text-slate-400 flex items-center gap-2">
                <Watch className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Syncs active intervals to iPhone Lock Screen &amp; Apple Watch</span>
              </div>
            )}

            {/* Live Recorded Shuttle Splits */}
            {shuttleLogs.length > 0 && (
              <div className="pt-4 border-t border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-300">
                    Shuttle Splits ({shuttleLogs.length}/{draft.rounds})
                  </span>
                  {onSaveTrainingLogs && (
                    <button
                      type="button"
                      onClick={handleLogSessionToFieldLogs}
                      className="min-h-[36px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer transition whitespace-nowrap"
                    >
                      Save to Field Logs
                    </button>
                  )}
                </div>
                <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900/60">
                  {shuttleLogs.map((rep) => (
                    <div
                      key={rep.round}
                      className="px-3.5 py-2.5 flex items-center justify-between text-xs gap-2"
                    >
                      <span className="font-bold text-slate-200 font-mono tabular-nums">
                        Round {rep.round}
                      </span>
                      <div className="flex items-center gap-3 font-mono tabular-nums">
                        <span className="font-extrabold text-white">
                          {formatMinSec(rep.elapsedSeconds)}
                        </span>
                        <span className={rep.beatCap ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                          {rep.beatCap
                            ? `-${rep.deltaSeconds}s Beat Cap`
                            : `+${Math.abs(rep.deltaSeconds)}s Over`}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Editable Custom Workout Builder (Mirrors Apple Watch Structure) */}
          <section className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                  Edit Running Session Structure
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Adjust activity, shuttle cap, recovery break, rounds, or warmup/cooldown below.
                </p>
              </div>
            </div>

            {/* Workout Title + Activity Type */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Workout Name</label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="60s Shuttle / 30s Rest"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">Apple Watch Activity</label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                  {ACTIVITIES.map((act) => (
                    <button
                      key={act}
                      type="button"
                      onClick={() => setDraft({ ...draft, activityType: act })}
                      className={`min-h-[36px] px-2 rounded-lg text-xs font-bold transition cursor-pointer truncate ${
                        draft.activityType === act
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {act}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Warmup & Cooldown Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Warmup</span>
                  {draft.warmup === 'time' && (
                    <span className="font-mono tabular-nums text-xs font-bold text-slate-600">
                      {formatMinSec(draft.warmupSeconds || 300)}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                  {(['open', 'skip', 'time'] as RunningBoundaryGoal[]).map((goal) => (
                    <button
                      key={goal}
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          warmup: goal,
                          warmupSeconds: goal === 'time' ? draft.warmupSeconds || 300 : draft.warmupSeconds,
                        })
                      }
                      className={`min-h-[36px] rounded-lg text-xs font-bold capitalize transition cursor-pointer ${
                        draft.warmup === goal
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {goal}
                    </button>
                  ))}
                </div>
                {draft.warmup === 'time' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          warmupSeconds: Math.max(30, (draft.warmupSeconds || 300) - 30),
                        })
                      }
                      className="min-h-[36px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
                    >
                      -30s
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          warmupSeconds: Math.min(1800, (draft.warmupSeconds || 300) + 30),
                        })
                      }
                      className="min-h-[36px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
                    >
                      +30s
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Cooldown</span>
                  {draft.cooldown === 'time' && (
                    <span className="font-mono tabular-nums text-xs font-bold text-slate-600">
                      {formatMinSec(draft.cooldownSeconds || 300)}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                  {(['open', 'skip', 'time'] as RunningBoundaryGoal[]).map((goal) => (
                    <button
                      key={goal}
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          cooldown: goal,
                          cooldownSeconds: goal === 'time' ? draft.cooldownSeconds || 300 : draft.cooldownSeconds,
                        })
                      }
                      className={`min-h-[36px] rounded-lg text-xs font-bold capitalize transition cursor-pointer ${
                        draft.cooldown === goal
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {goal}
                    </button>
                  ))}
                </div>
                {draft.cooldown === 'time' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          cooldownSeconds: Math.max(30, (draft.cooldownSeconds || 300) - 30),
                        })
                      }
                      className="min-h-[36px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
                    >
                      -30s
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          cooldownSeconds: Math.min(1800, (draft.cooldownSeconds || 300) + 30),
                        })
                      }
                      className="min-h-[36px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
                    >
                      +30s
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Repeat Block: Work (Shuttle Cap) + Recovery (Rest) + Rounds */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-extrabold text-slate-900">
                    Repeat Block · {draft.rounds} Rounds
                  </span>
                  <p className="text-xs text-slate-600">Target shuttles (typical range: 6–10 rounds)</p>
                </div>

                <div className="flex items-center gap-1.5">
                  {[6, 8, 10].map((presetRounds) => (
                    <button
                      key={presetRounds}
                      type="button"
                      onClick={() => setDraft({ ...draft, rounds: presetRounds })}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-mono tabular-nums font-bold cursor-pointer transition ${
                        draft.rounds === presetRounds
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {presetRounds}x
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, rounds: Math.max(1, draft.rounds - 1) })}
                    className="w-10 h-10 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                    title="Decrease rounds"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, rounds: Math.min(30, draft.rounds + 1) })}
                    className="w-10 h-10 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                    title="Increase rounds"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Work Row */}
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-extrabold text-emerald-700">Work</span>
                    <span className="text-slate-300">·</span>
                    <input
                      type="text"
                      value={draft.workLabel ?? 'Shuttle Cap'}
                      onChange={(e) => setDraft({ ...draft, workLabel: e.target.value })}
                      className="text-xs font-bold text-slate-800 bg-transparent border-b border-transparent focus:border-slate-300 outline-none max-w-[160px]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(['time', 'open'] as const).map((goal) => (
                      <button
                        key={goal}
                        type="button"
                        onClick={() => setDraft({ ...draft, workGoalType: goal })}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                          draft.workGoalType === goal
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {goal === 'time' ? 'Time Cap' : 'Open'}
                      </button>
                    ))}
                  </div>
                </div>

                {draft.workGoalType === 'time' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({ ...draft, workSeconds: Math.max(10, draft.workSeconds - 5) })
                      }
                      className="w-10 h-10 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-xs font-bold cursor-pointer"
                    >
                      -5s
                    </button>
                    <span className="font-mono tabular-nums text-lg font-extrabold text-slate-900 w-14 text-center">
                      {formatMinSec(draft.workSeconds)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({ ...draft, workSeconds: Math.min(600, draft.workSeconds + 5) })
                      }
                      className="w-10 h-10 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-xs font-bold cursor-pointer"
                    >
                      +5s
                    </button>
                  </div>
                )}
              </div>

              {/* Recovery Row */}
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-extrabold text-amber-700">Recovery</span>
                    <span className="text-slate-300">·</span>
                    <input
                      type="text"
                      value={draft.recoveryLabel ?? 'Rest'}
                      onChange={(e) => setDraft({ ...draft, recoveryLabel: e.target.value })}
                      className="text-xs font-bold text-slate-800 bg-transparent border-b border-transparent focus:border-slate-300 outline-none max-w-[160px]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(['time', 'open'] as const).map((goal) => (
                      <button
                        key={goal}
                        type="button"
                        onClick={() => setDraft({ ...draft, recoveryGoalType: goal })}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                          draft.recoveryGoalType === goal
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {goal === 'time' ? 'Timed Rest' : 'Open'}
                      </button>
                    ))}
                  </div>
                </div>

                {draft.recoveryGoalType === 'time' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({ ...draft, recoverySeconds: Math.max(5, draft.recoverySeconds - 5) })
                      }
                      className="w-10 h-10 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-xs font-bold cursor-pointer"
                    >
                      -5s
                    </button>
                    <span className="font-mono tabular-nums text-lg font-extrabold text-slate-900 w-14 text-center">
                      {formatMinSec(draft.recoverySeconds)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          recoverySeconds: Math.min(300, draft.recoverySeconds + 5),
                        })
                      }
                      className="w-10 h-10 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-xs font-bold cursor-pointer"
                    >
                      +5s
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Session Notes */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">
                Track / Shuttle Target Notes
              </label>
              <input
                type="text"
                value={draft.notes || ''}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                placeholder="e.g. 150m out-and-back shuttle before 1:00 cap"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: Metrics Summary + Live Synced 7-Step Apple Watch Guide + Sequence List */}
        <div className="lg:col-span-5 space-y-6">
          {/* 4-Metric Summary Strip */}
          <section className="grid grid-cols-2 gap-3">
            {[
              { label: 'Shuttles', value: `${draft.rounds} rounds` },
              {
                label: 'Interval Clock',
                value: formatMinSec(sequence.structuredSeconds),
              },
              {
                label: 'Work Total',
                value:
                  draft.workGoalType === 'time' ? formatMinSec(sequence.workSecondsTotal) : 'Open',
              },
              {
                label: 'Rest Total',
                value:
                  draft.recoveryGoalType === 'time'
                    ? formatMinSec(sequence.recoverySecondsTotal)
                    : 'Open',
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="bg-white rounded-2xl border border-slate-200 px-4 py-3.5"
              >
                <div className="text-xs text-slate-500 font-semibold">{stat.label}</div>
                <div className="font-mono tabular-nums text-lg font-extrabold text-slate-900 mt-0.5">
                  {stat.value}
                </div>
              </div>
            ))}
          </section>

          {/* Dynamic 7-Step Apple Watch Mirror Guide */}
          <section className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                  <Watch className="w-3.5 h-3.5 text-slate-900" />
                  <span>Apple Watch Setup Mirror</span>
                </div>
                <h3 className="text-base font-extrabold text-slate-900 mt-0.5">
                  Build on Your Watch in 7 Steps
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCopyWatchSteps}
                className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer transition whitespace-nowrap shrink-0"
              >
                {copiedRecipe ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedRecipe ? 'Copied' : 'Copy Steps'}</span>
              </button>
            </div>

            <ol className="divide-y divide-slate-100 border-t border-slate-100">
              {watchSteps.map((step) => (
                <li key={step.stepNumber} className="py-3 text-xs leading-relaxed text-slate-700">
                  <span className="font-extrabold text-slate-900">
                    {step.stepNumber}. {step.title}:
                  </span>{' '}
                  <span>{step.detail}</span>
                </li>
              ))}
            </ol>
          </section>

          {/* Expanded Sequence Preview */}
          <section className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">Workout Sequence</h3>
              <span className="font-mono tabular-nums text-xs text-slate-500">
                {sequence.steps.length} blocks
              </span>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border-t border-slate-100">
              {sequence.steps.map((step, idx) => {
                const isCurrent = sessionActive && idx === stepIndex;
                return (
                  <button
                    key={step.id}
                    type="button"
                    disabled={isRunning}
                    onClick={() => {
                      if (isRunning) return;
                      setSessionActive(true);
                      enterStep(idx, false);
                    }}
                    className={`w-full py-2.5 px-2 flex items-center justify-between gap-2 text-left text-xs transition cursor-pointer disabled:cursor-default ${
                      isCurrent ? 'bg-slate-100 font-extrabold' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono tabular-nums text-slate-400 w-5 shrink-0">
                        {idx + 1}.
                      </span>
                      <span
                        className={`truncate ${
                          step.kind === 'work'
                            ? 'text-emerald-800 font-bold'
                            : step.kind === 'recovery'
                              ? 'text-amber-800 font-semibold'
                              : 'text-slate-700 font-semibold'
                        }`}
                      >
                        {step.label}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-slate-600 shrink-0">
                      {step.goalType === 'open' ? 'Open' : formatMinSec(step.durationSeconds)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
