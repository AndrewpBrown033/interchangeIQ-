import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Home,
  Layers,
  ListChecks,
  HeartPulse,
  Minus,
  Pause,
  Play,
  Plus,
  SlidersHorizontal,
  Square,
  Timer,
  UserCheck,
  Watch,
  Bell,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { filterDrills } from '../utils/drillSearch';
import { Haptics, NotificationType } from '@capacitor/haptics';
import type {
  Drill,
  LiveActivityCategory,
  LiveActivityMetricEntry,
  Player,
  TrainingCalendarEvent,
  TrainingSessionLog,
  TrainingState,
} from '../types';
import TrainingDiagramCanvas from './TrainingDiagramCanvas';
import {
  acknowledgePendingWatchHeartRates,
  addLockScreenTimerCommandListener,
  addWatchHeartRateListener,
  buildWatchDrillRotationQueue,
  computeRemainingSecondsFromTarget,
  computeTargetEndTimeMs,
  formatCountdownClock,
  formatLockScreenSubtitle,
  getPendingWatchHeartRates,
  isLockScreenTimerSupported,
  startLockScreenTimer,
  stopLockScreenTimer,
  syncWatchDrillRotation,
  updateLockScreenTimer,
} from '../utils/lockScreenTimer';
import {
  clampHeartRateBpm,
  upsertPlayerHeartRateSessionLog,
  type HeartRateSample,
} from '../utils/heartRateSession';

interface MobileFieldSessionProps {
  drills: Drill[];
  trainingState: TrainingState;
  onUpdateTrainingState: (next: TrainingState) => void;
  players: Player[];
  teamId?: string;
  teamName?: string;
  coachName?: string;
  trainingLogs: TrainingSessionLog[];
  onSaveTrainingLogs: (nextLogs: TrainingSessionLog[]) => void;
  onSyncPlayerCombine?: (payload: {
    playerId: string;
    date: string;
    sprint20m?: string;
    agilityTime?: string;
    standingVerticalCm?: number;
    timeTrial2km?: string;
    yoyoLevel?: string;
    note?: string;
  }) => void;
  activeEvent?: TrainingCalendarEvent | null;
  initialTab?: 'drill' | 'log' | 'plan';
  autoStartTimerKey?: number;
  onBackToWelcome: () => void;
  onOpenPlanEditor: () => void;
  onOpenAdvancedRecorder: (category?: LiveActivityCategory) => void;
}

function parseNum(raw?: string | number): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (!raw) return null;
  const parsed = parseFloat(String(raw).replace(/[^\d.]/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

export default function MobileFieldSession({
  drills,
  trainingState,
  onUpdateTrainingState,
  players,
  teamId,
  teamName,
  coachName,
  trainingLogs,
  onSaveTrainingLogs,
  onSyncPlayerCombine,
  activeEvent,
  initialTab = 'drill',
  autoStartTimerKey = 0,
  onBackToWelcome,
  onOpenPlanEditor,
  onOpenAdvancedRecorder,
}: MobileFieldSessionProps) {
  const [activeTab, setActiveTab] = useState<'drill' | 'log' | 'plan'>(initialTab);
  const [mobileDrillSearch, setMobileDrillSearch] = useState<string>('');
  const lockScreenSupported = useMemo(() => isLockScreenTimerSupported(), []);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Resolve drills for active plan (or full drill library fallback)
  const activePlan = useMemo(
    () =>
      trainingState.plans.find((p) => p.id === trainingState.activePlanId) ||
      trainingState.plans[0] ||
      null,
    [trainingState.plans, trainingState.activePlanId]
  );

  const sessionDrills = useMemo(() => {
    if (activePlan && activePlan.drills.length > 0) {
      const mapped = activePlan.drills
        .map((id) => drills.find((d) => d.id === id))
        .filter((d): d is Drill => Boolean(d));
      if (mapped.length > 0) return mapped;
    }
    return drills;
  }, [activePlan, drills]);

  const activeDrillIdx = useMemo(() => {
    const idx = sessionDrills.findIndex((d) => d.id === trainingState.activeId);
    return idx >= 0 ? idx : 0;
  }, [sessionDrills, trainingState.activeId]);

  const currentDrill = sessionDrills[activeDrillIdx] || drills[0];

  // Lock-screen & Apple Watch synced Drill Countdown Timer + Alert Timer Drill mode
  const [timerMode, setTimerMode] = useState<'drill' | 'alert'>('drill');
  const [customAlertSec, setCustomAlertSec] = useState<number>(300);
  const [customAlertLabel, setCustomAlertLabel] = useState<string>('Alert Timer Drill');
  const [autoAdvanceRotation, setAutoAdvanceRotation] = useState<boolean>(false);
  const [timerAlertComplete, setTimerAlertComplete] = useState<boolean>(false);
  const [timerTotalSec, setTimerTotalSec] = useState<number>(() =>
    Math.max(60, (currentDrill?.mins || 10) * 60)
  );
  const [timerRemainingSec, setTimerRemainingSec] = useState<number>(() =>
    Math.max(60, (currentDrill?.mins || 10) * 60)
  );
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [timerSessionActive, setTimerSessionActive] = useState<boolean>(false);
  const [watchStage, setWatchStage] = useState<'plan' | 'running' | 'done'>('plan');
  const [sessionElapsedSec, setSessionElapsedSec] = useState<number>(0);
  const [sessionSavedConfirm, setSessionSavedConfirm] = useState<boolean>(false);
  const [showWatchDiagramDrawer, setShowWatchDiagramDrawer] = useState<boolean>(false);
  const sessionStartMsRef = useRef<number | null>(null);
  const targetEndMsRef = useRef<number | null>(null);

  // Connected Athlete & Live Watch Heart Rate State
  const [connectedPlayerId, setConnectedPlayerId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(`iiq_running_player_${teamId || 'default'}`);
      if (saved) return saved;
    } catch {}
    return players[0]?.id || '';
  });
  const connectedPlayer = useMemo(
    () => players.find((p) => p.id === connectedPlayerId) || null,
    [players, connectedPlayerId]
  );
  const [liveWatchBpm, setLiveWatchBpm] = useState<number | null>(null);
  const [liveWatchAvgBpm, setLiveWatchAvgBpm] = useState<number | null>(null);
  const [liveWatchPeakBpm, setLiveWatchPeakBpm] = useState<number | null>(null);
  const [watchHrToast, setWatchHrToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(`iiq_running_player_${teamId || 'default'}`, connectedPlayerId);
    } catch {}
  }, [teamId, connectedPlayerId]);

  const playCompletionAlert = () => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      [0, 0.22, 0.44].forEach((offset, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(i === 2 ? 980 : 784, ctx.currentTime + offset);
        gain.gain.setValueAtTime(0.24, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.19);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + offset);
        osc.stop(ctx.currentTime + offset + 0.2);
      });
    } catch {
      // ignore AudioContext restriction
    }
    if (lockScreenSupported) {
      Haptics.notification({ type: NotificationType.Success }).catch(() => {});
    }
  };

  // Keep Apple Watch drill rotation catalog & connected player identity synced automatically
  useEffect(() => {
    const queue = buildWatchDrillRotationQueue(sessionDrills, {
      alertTimerSeconds: customAlertSec,
      alertTimerTitle: customAlertLabel,
    });
    void syncWatchDrillRotation(queue, activePlan?.name || teamName || 'Session Rotation', {
      planId: activePlan?.id,
      playerId: connectedPlayer?.id,
      playerName: connectedPlayer?.name,
      playerNumber: connectedPlayer?.number,
    });
  }, [
    sessionDrills,
    activePlan?.id,
    activePlan?.name,
    teamName,
    customAlertSec,
    customAlertLabel,
    connectedPlayer?.id,
    connectedPlayer?.name,
    connectedPlayer?.number,
  ]);

  // Drain deferred offline Watch HR workouts captured while iPhone was away
  useEffect(() => {
    let cancelled = false;
    const drain = async () => {
      const pending = await getPendingWatchHeartRates();
      if (cancelled || pending.length === 0) return;

      let nextLogs = trainingLogs;
      const ackIds: string[] = [];
      let imported = 0;

      for (const ev of pending) {
        const targetPlayer =
          (ev.playerId ? players.find((p) => p.id === ev.playerId) : undefined) || connectedPlayer;
        if (!targetPlayer || !Array.isArray(ev.samples) || ev.samples.length === 0) {
          if (ev.sessionId && targetPlayer) ackIds.push(ev.sessionId);
          continue;
        }
        const mappedSamples: HeartRateSample[] = ev.samples
          .map((pt, idx): HeartRateSample | null => {
            const bpm = clampHeartRateBpm(pt.bpm);
            if (bpm === null) return null;
            return {
              id: `mhr-off-${pt.timestampMs || Date.now()}-${idx}`,
              bpm,
              timestampMs: pt.timestampMs || ev.endedAtMs || ev.timestampMs || Date.now(),
              source: 'watch',
              drillId: pt.drillId || ev.drillId || currentDrill?.id,
              drillTitle: pt.drillTitle || ev.drillTitle || currentDrill?.title,
              phase: pt.phase || 'work',
              round: pt.round,
              playerId: targetPlayer.id,
              playerName: targetPlayer.name,
              planId: ev.planId || activePlan?.id,
              planName: ev.planName || activePlan?.name,
            };
          })
          .filter((x): x is HeartRateSample => x !== null);

        if (mappedSamples.length > 0) {
          const prevRef = nextLogs;
          nextLogs = upsertPlayerHeartRateSessionLog({
            trainingLogs: nextLogs,
            teamId,
            teamName,
            coachName,
            planId: ev.planId || activePlan?.id,
            planName: ev.planName || activePlan?.name,
            workoutTitle: ev.drillTitle || currentDrill?.title || 'Field Drill',
            player: targetPlayer,
            samples: mappedSamples,
            recordedAt: ev.endedAtMs || ev.timestampMs,
            sessionId: ev.sessionId,
          });
          if (nextLogs !== prevRef) imported += 1;
        }
        if (ev.sessionId) ackIds.push(ev.sessionId);
      }

      if (nextLogs !== trainingLogs) {
        onSaveTrainingLogs(nextLogs);
      }
      if (ackIds.length > 0) {
        await acknowledgePendingWatchHeartRates(ackIds);
      }
      if (imported > 0) {
        setWatchHrToast(`Synced ${imported} offline Watch workout${imported === 1 ? '' : 's'}`);
        window.setTimeout(() => setWatchHrToast(null), 4000);
      }
    };

    void drain();
    const onFocus = () => {
      if (document.visibilityState === 'visible') void drain();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [
    players,
    connectedPlayer,
    trainingLogs,
    teamId,
    teamName,
    coachName,
    activePlan?.id,
    activePlan?.name,
    currentDrill?.id,
    currentDrill?.title,
    onSaveTrainingLogs,
  ]);

  // Receive Watch HR readings & auto-log completed workout HR batches to connected player
  useEffect(() => {
    return addWatchHeartRateListener((ev) => {
      if (typeof ev.bpm === 'number') {
        const bpm = clampHeartRateBpm(ev.bpm);
        if (bpm !== null) setLiveWatchBpm(bpm);
      }
      if (typeof ev.avgBpm === 'number' && ev.avgBpm > 0) setLiveWatchAvgBpm(ev.avgBpm);
      if (typeof ev.maxBpm === 'number' && ev.maxBpm > 0) setLiveWatchPeakBpm(ev.maxBpm);

      const targetPlayer =
        (ev.playerId ? players.find((p) => p.id === ev.playerId) : undefined) || connectedPlayer;

      if (ev.eventType === 'heartRateSessionSummary' && targetPlayer && Array.isArray(ev.samples) && ev.samples.length > 0) {
        const mappedSamples: HeartRateSample[] = ev.samples
          .map((pt, idx): HeartRateSample | null => {
            const bpm = clampHeartRateBpm(pt.bpm);
            if (bpm === null) return null;
            return {
              id: `mhr-${pt.timestampMs || Date.now()}-${idx}`,
              bpm,
              timestampMs: pt.timestampMs || ev.endedAtMs || ev.timestampMs || Date.now(),
              source: 'watch',
              drillId: pt.drillId || ev.drillId || currentDrill?.id,
              drillTitle: pt.drillTitle || ev.drillTitle || currentDrill?.title,
              phase: pt.phase || 'work',
              round: pt.round,
              playerId: targetPlayer.id,
              playerName: targetPlayer.name,
              planId: ev.planId || activePlan?.id,
              planName: ev.planName || activePlan?.name,
            };
          })
          .filter((x): x is HeartRateSample => x !== null);

        if (mappedSamples.length > 0) {
          const nextLogs = upsertPlayerHeartRateSessionLog({
            trainingLogs,
            teamId,
            teamName,
            coachName,
            planId: ev.planId || activePlan?.id,
            planName: ev.planName || activePlan?.name,
            workoutTitle: ev.drillTitle || currentDrill?.title || 'Field Drill',
            player: targetPlayer,
            samples: mappedSamples,
            recordedAt: ev.endedAtMs || ev.timestampMs,
            sessionId: ev.sessionId,
          });
          if (nextLogs !== trainingLogs) {
            onSaveTrainingLogs(nextLogs);
            setWatchHrToast(
              `Recorded ${ev.avgBpm || liveWatchAvgBpm || '--'} avg BPM to #${targetPlayer.number} ${targetPlayer.name}`
            );
            window.setTimeout(() => setWatchHrToast(null), 4000);
          }
          if (ev.sessionId) {
            void acknowledgePendingWatchHeartRates([ev.sessionId]);
          }
        }
      }
    });
  }, [
    players,
    connectedPlayer,
    activePlan?.id,
    activePlan?.name,
    currentDrill?.id,
    currentDrill?.title,
    trainingLogs,
    teamId,
    teamName,
    coachName,
    onSaveTrainingLogs,
    liveWatchAvgBpm,
  ]);

  // Sync timer preset whenever drill or alert mode changes while timer isn't actively running
  useEffect(() => {
    if (timerRunning || timerSessionActive) return;
    if (timerMode === 'alert') {
      setTimerTotalSec(customAlertSec);
      setTimerRemainingSec(customAlertSec);
      return;
    }
    if (!currentDrill) return;
    const preset = Math.max(60, (currentDrill.mins || 10) * 60);
    setTimerTotalSec(preset);
    setTimerRemainingSec(preset);
  }, [timerMode, customAlertSec, currentDrill?.id, currentDrill?.mins, timerRunning, timerSessionActive]);

  // Auto-start countdown & lock-screen sync when launched from Watch/Timer CTA on Welcome
  const lastAutoStartKeyRef = useRef<number>(0);
  useEffect(() => {
    if (!autoStartTimerKey || autoStartTimerKey === lastAutoStartKeyRef.current) return;
    lastAutoStartKeyRef.current = autoStartTimerKey;
    const total = Math.max(60, (currentDrill?.mins || 10) * 60);
    targetEndMsRef.current = computeTargetEndTimeMs(total);
    sessionStartMsRef.current = Date.now();
    setSessionSavedConfirm(false);
    setTimerMode('drill');
    setTimerAlertComplete(false);
    setTimerTotalSec(total);
    setTimerRemainingSec(total);
    setTimerRunning(true);
    setTimerSessionActive(true);
    setWatchStage('running');
    setActiveTab('drill');
    void startLockScreenTimer({
      title: currentDrill?.title || activeEvent?.title || 'Field Drill',
      subtitle: formatLockScreenSubtitle(true, activePlan?.name || teamName || 'InterchangeIQ Training'),
      totalSeconds: total,
      remainingSeconds: total,
      running: true,
      drillId: currentDrill?.id,
      rotationIndex: activeDrillIdx,
      rotationCount: sessionDrills.length,
    });
  }, [autoStartTimerKey, currentDrill?.id, currentDrill?.mins, currentDrill?.title, activeEvent?.title, activePlan?.name, teamName, activeDrillIdx, sessionDrills.length]);

  // Wall-clock tick while running
  useEffect(() => {
    if (!timerRunning) return;
    if (sessionStartMsRef.current === null) {
      sessionStartMsRef.current = Date.now();
    }
    const interval = window.setInterval(() => {
      if (targetEndMsRef.current === null) return;
      const rem = computeRemainingSecondsFromTarget(targetEndMsRef.current);
      setTimerRemainingSec(rem);
      if (sessionStartMsRef.current !== null) {
        setSessionElapsedSec(Math.max(1, Math.round((Date.now() - sessionStartMsRef.current) / 1000)));
      }
      if (rem <= 0) {
        targetEndMsRef.current = null;
        setTimerRunning(false);
        setTimerSessionActive(false);
        setTimerAlertComplete(true);
        playCompletionAlert();

        if (timerMode === 'drill' && autoAdvanceRotation && sessionDrills.length > 1) {
          const nextIdx = (activeDrillIdx + 1) % sessionDrills.length;
          const nextDrill = sessionDrills[nextIdx];
          if (nextDrill) {
            window.setTimeout(() => {
              selectDrillForSession(nextDrill, true);
            }, 900);
            return;
          }
        }
        void stopLockScreenTimer();
      }
    }, 500);
    return () => window.clearInterval(interval);
  }, [timerRunning, timerMode, autoAdvanceRotation, activeDrillIdx, sessionDrills]);

  // Listen for iPhone Lock Screen & Apple Watch remote commands
  useEffect(() => {
    if (!timerSessionActive && sessionDrills.length === 0) return;
    const unsubscribe = addLockScreenTimerCommandListener((action, detail) => {
      if (action === 'selectDrill') {
        const targetId = detail?.drillId || '';
        const matched = sessionDrills.find((d) => d.id === targetId) || drills.find((d) => d.id === targetId);
        if (matched) {
          setTimerMode('drill');
          setTimerAlertComplete(false);
          selectDrillForSession(matched, true);
          return;
        }
        // Standalone Alert Timer launched from Apple Watch
        const watchDur = Math.max(15, Math.round(detail?.durationSeconds || customAlertSec));
        const watchTitle = detail?.title || 'Alert Timer Drill';
        setTimerMode('alert');
        setCustomAlertLabel(watchTitle);
        setCustomAlertSec(watchDur);
        setTimerAlertComplete(false);
        targetEndMsRef.current = computeTargetEndTimeMs(watchDur);
        setTimerTotalSec(watchDur);
        setTimerRemainingSec(watchDur);
        setTimerRunning(true);
        setTimerSessionActive(true);
        return;
      }

      if (action === 'nextDrill' && sessionDrills.length > 0) {
        const nextIdx = (activeDrillIdx + 1) % sessionDrills.length;
        selectDrillForSession(sessionDrills[nextIdx], true);
        return;
      }

      if (action === 'prevDrill' && sessionDrills.length > 0) {
        const prevIdx = (activeDrillIdx - 1 + sessionDrills.length) % sessionDrills.length;
        selectDrillForSession(sessionDrills[prevIdx], true);
        return;
      }

      if (!timerSessionActive) return;

      const drillName =
        timerMode === 'alert'
          ? customAlertLabel
          : currentDrill?.title || activeEvent?.title || 'Field Drill';
      const subText = activePlan?.name || teamName || 'InterchangeIQ Training';

      if (action === 'end') {
        targetEndMsRef.current = null;
        setTimerRunning(false);
        setTimerSessionActive(false);
        setTimerAlertComplete(false);
        setTimerRemainingSec(
          timerMode === 'alert' ? customAlertSec : Math.max(60, (currentDrill?.mins || 10) * 60)
        );
        void stopLockScreenTimer();
        return;
      }

      const shouldRun =
        action === 'play' ? true : action === 'pause' ? false : !timerRunning;

      if (shouldRun) {
        const startRem = timerRemainingSec > 0 ? timerRemainingSec : timerTotalSec;
        targetEndMsRef.current = computeTargetEndTimeMs(startRem);
        setTimerAlertComplete(false);
        setTimerRemainingSec(startRem);
        setTimerRunning(true);
        void startLockScreenTimer({
          title: drillName,
          subtitle: formatLockScreenSubtitle(true, subText),
          totalSeconds: timerTotalSec,
          remainingSeconds: startRem,
          running: true,
          drillId: timerMode === 'alert' ? 'watch-alert-timer' : currentDrill?.id,
          rotationIndex: activeDrillIdx,
          rotationCount: sessionDrills.length,
        });
      } else {
        const rem =
          targetEndMsRef.current !== null
            ? computeRemainingSecondsFromTarget(targetEndMsRef.current)
            : timerRemainingSec;
        targetEndMsRef.current = null;
        setTimerRemainingSec(rem);
        setTimerRunning(false);
        void updateLockScreenTimer({
          title: drillName,
          subtitle: formatLockScreenSubtitle(false, subText),
          totalSeconds: timerTotalSec,
          remainingSeconds: rem,
          running: false,
          drillId: timerMode === 'alert' ? 'watch-alert-timer' : currentDrill?.id,
          rotationIndex: activeDrillIdx,
          rotationCount: sessionDrills.length,
        });
      }
    });

    return () => {
      unsubscribe();
    };
  }, [
    timerSessionActive,
    timerRunning,
    timerRemainingSec,
    timerTotalSec,
    timerMode,
    customAlertSec,
    customAlertLabel,
    currentDrill,
    activeDrillIdx,
    sessionDrills,
    drills,
    activeEvent?.title,
    activePlan?.name,
    teamName,
  ]);

  const persistCompletedSessionToPhone = (elapsedSeconds: number) => {
    const nowMs = Date.now();
    const todayStr = new Date().toISOString().split('T')[0];
    const minsLabel = formatCountdownClock(elapsedSeconds);
    const entries: LiveActivityMetricEntry[] = [
      {
        id: `entry-watch-${nowMs}`,
        category: 'drill',
        activityKey: 'session_duration',
        label: activePlan?.name || currentDrill?.title || 'Field Session',
        drillId: currentDrill?.id,
        value: minsLabel,
        numericValue: Math.round(elapsedSeconds / 60),
        unit: 'min',
        playerId: connectedPlayer?.id,
        playerName: connectedPlayer?.name,
        playerNumber: connectedPlayer?.number,
        note: liveWatchAvgBpm ? `Avg ${liveWatchAvgBpm} bpm · Peak ${liveWatchPeakBpm ?? liveWatchAvgBpm} bpm` : undefined,
        recordedAt: nowMs,
      },
    ];
    const newLog: TrainingSessionLog = {
      id: `log-session-${nowMs}`,
      teamId: teamId || 'default',
      date: todayStr,
      title: activeEvent?.title || activePlan?.name || currentDrill?.title || 'Training Session',
      planId: activePlan?.id,
      coachName: coachName || 'Coach',
      sessionNote: liveWatchAvgBpm
        ? `Watch companion session · Avg ${liveWatchAvgBpm} bpm / Peak ${liveWatchPeakBpm ?? liveWatchAvgBpm} bpm`
        : 'Training session completed',
      createdAt: nowMs,
      updatedAt: nowMs,
      entries,
    };
    onSaveTrainingLogs([newLog, ...trainingLogs]);
    setSessionSavedConfirm(true);
  };

  const handleToggleTimer = () => {
    const drillName =
      timerMode === 'alert'
        ? customAlertLabel
        : currentDrill?.title || activeEvent?.title || 'Field Drill';
    const subText =
      timerMode === 'alert'
        ? 'Alert Timer Drill'
        : activePlan?.name || teamName || 'InterchangeIQ Training';

    if (timerRunning) {
      const rem =
        targetEndMsRef.current !== null
          ? computeRemainingSecondsFromTarget(targetEndMsRef.current)
          : timerRemainingSec;
      targetEndMsRef.current = null;
      setTimerRemainingSec(rem);
      setTimerRunning(false);
      setTimerSessionActive(true);
      void updateLockScreenTimer({
        title: drillName,
        subtitle: formatLockScreenSubtitle(false, subText),
        totalSeconds: timerTotalSec,
        remainingSeconds: rem,
        running: false,
        drillId: timerMode === 'alert' ? 'watch-alert-timer' : currentDrill?.id,
        rotationIndex: activeDrillIdx,
        rotationCount: sessionDrills.length,
      });
    } else {
      const startRem = timerRemainingSec > 0 ? timerRemainingSec : timerTotalSec;
      targetEndMsRef.current = computeTargetEndTimeMs(startRem);
      if (sessionStartMsRef.current === null) {
        sessionStartMsRef.current = Date.now();
      }
      setSessionSavedConfirm(false);
      setTimerAlertComplete(false);
      setTimerRemainingSec(startRem);
      setTimerRunning(true);
      setTimerSessionActive(true);
      setWatchStage('running');
      void startLockScreenTimer({
        title: drillName,
        subtitle: formatLockScreenSubtitle(true, subText),
        totalSeconds: timerTotalSec,
        remainingSeconds: startRem,
        running: true,
        drillId: timerMode === 'alert' ? 'watch-alert-timer' : currentDrill?.id,
        rotationIndex: activeDrillIdx,
        rotationCount: sessionDrills.length,
      });
    }
  };

  const handleEndTimer = () => {
    const elapsed =
      sessionStartMsRef.current !== null
        ? Math.max(sessionElapsedSec, Math.round((Date.now() - sessionStartMsRef.current) / 1000))
        : Math.max(sessionElapsedSec, Math.max(0, timerTotalSec - timerRemainingSec));
    targetEndMsRef.current = null;
    sessionStartMsRef.current = null;
    setTimerRunning(false);
    setTimerSessionActive(false);
    setTimerAlertComplete(false);
    setSessionElapsedSec(elapsed);
    void stopLockScreenTimer();
    persistCompletedSessionToPhone(elapsed);
    setWatchStage('done');
  };

  const handleCloseDoneStage = () => {
    const resetSec =
      timerMode === 'alert' ? customAlertSec : Math.max(60, (currentDrill?.mins || 10) * 60);
    setTimerTotalSec(resetSec);
    setTimerRemainingSec(resetSec);
    setSessionElapsedSec(0);
    setSessionSavedConfirm(false);
    setWatchStage('plan');
  };

  const selectDrillForSession = (drill: Drill, autoStartTimer = false) => {
    setTimerMode('drill');
    setTimerAlertComplete(false);
    onUpdateTrainingState({
      ...trainingState,
      activeId: drill.id,
      step: 0,
    });
    const nextSec = Math.max(60, (drill.mins || 10) * 60);
    const nextIdx = sessionDrills.findIndex((d) => d.id === drill.id);
    setTimerTotalSec(nextSec);
    setTimerRemainingSec(nextSec);
    if (autoStartTimer || timerRunning) {
      targetEndMsRef.current = computeTargetEndTimeMs(nextSec);
      if (sessionStartMsRef.current === null) {
        sessionStartMsRef.current = Date.now();
      }
      setTimerRunning(true);
      setTimerSessionActive(true);
      setWatchStage('running');
      void startLockScreenTimer({
        title: drill.title,
        subtitle: formatLockScreenSubtitle(true, activePlan?.name || teamName),
        totalSeconds: nextSec,
        remainingSeconds: nextSec,
        running: true,
        drillId: drill.id,
        rotationIndex: nextIdx >= 0 ? nextIdx : 0,
        rotationCount: sessionDrills.length,
      });
    } else {
      targetEndMsRef.current = null;
      setTimerSessionActive(false);
    }
  };

  const handleNextDrill = () => {
    if (sessionDrills.length === 0) return;
    if (activeDrillIdx >= sessionDrills.length - 1 && timerSessionActive) {
      handleEndTimer();
      return;
    }
    const nextIdx = (activeDrillIdx + 1) % sessionDrills.length;
    selectDrillForSession(sessionDrills[nextIdx], timerRunning);
  };

  // Derive recorded personal bests from trainingLogs per player
  const playerBests = useMemo(() => {
    const bestSprintByPlayer: Record<string, number> = {};
    const bestLeapByPlayer: Record<string, number> = {};

    trainingLogs.forEach((log) => {
      log.entries.forEach((entry) => {
        if (!entry.playerId) return;
        const val = entry.numericValue ?? parseNum(entry.value);
        if (val === null) return;
        if (entry.activityKey === 'sprint_20m') {
          const cur = bestSprintByPlayer[entry.playerId];
          if (cur === undefined || val < cur) {
            bestSprintByPlayer[entry.playerId] = val;
          }
        } else if (entry.activityKey === 'vert_standing' || entry.activityKey === 'vert_running') {
          const cur = bestLeapByPlayer[entry.playerId];
          if (cur === undefined || val > cur) {
            bestLeapByPlayer[entry.playerId] = val;
          }
        }
      });
    });

    return { bestSprintByPlayer, bestLeapByPlayer };
  }, [trainingLogs]);

  // --- TAB 2: 1-TAP FIELD LOG STATE ---
  const [fieldMetric, setFieldMetric] = useState<'sprint' | 'leap'>('sprint');
  const [draftSprints, setDraftSprints] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    players.forEach((p) => {
      init[p.id] = playerBests.bestSprintByPlayer[p.id] ?? 3.25;
    });
    return init;
  });
  const [draftLeaps, setDraftLeaps] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    players.forEach((p) => {
      init[p.id] = playerBests.bestLeapByPlayer[p.id] ?? 48;
    });
    return init;
  });
  const [touchedPlayers, setTouchedPlayers] = useState<Record<string, boolean>>({});
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Sync defaults when squad changes
  useEffect(() => {
    setDraftSprints((prev) => {
      const next = { ...prev };
      players.forEach((p) => {
        if (next[p.id] === undefined) {
          next[p.id] = playerBests.bestSprintByPlayer[p.id] ?? 3.25;
        }
      });
      return next;
    });
    setDraftLeaps((prev) => {
      const next = { ...prev };
      players.forEach((p) => {
        if (next[p.id] === undefined) {
          next[p.id] = playerBests.bestLeapByPlayer[p.id] ?? 48;
        }
      });
      return next;
    });
  }, [players, playerBests]);

  const adjustPlayerMetric = (playerId: string, delta: number) => {
    setSavedNotice(null);
    setTouchedPlayers((prev) => ({ ...prev, [playerId]: true }));
    if (fieldMetric === 'sprint') {
      setDraftSprints((prev) => {
        const cur = prev[playerId] ?? 3.25;
        const nextVal = Math.max(2.5, Math.min(6.0, Number((cur + delta).toFixed(2))));
        return { ...prev, [playerId]: nextVal };
      });
    } else {
      setDraftLeaps((prev) => {
        const cur = prev[playerId] ?? 48;
        const nextVal = Math.max(20, Math.min(95, Math.round(cur + delta)));
        return { ...prev, [playerId]: nextVal };
      });
    }
  };

  const handleSaveFieldCheck = () => {
    const nowMs = Date.now();
    const todayStr = new Date().toISOString().split('T')[0];
    const targetIds = Object.keys(touchedPlayers).filter((id) => touchedPlayers[id]);
    const playersToSave =
      targetIds.length > 0
        ? players.filter((p) => targetIds.includes(p.id))
        : players.slice(0, 6);

    if (playersToSave.length === 0) {
      setSavedNotice('Add players to your roster to save checks.');
      return;
    }

    const entries: LiveActivityMetricEntry[] = playersToSave.map((p, idx) => {
      const numeric =
        fieldMetric === 'sprint'
          ? Number((draftSprints[p.id] ?? 3.25).toFixed(2))
          : Math.round(draftLeaps[p.id] ?? 48);
      const val = fieldMetric === 'sprint' ? numeric.toFixed(2) : String(numeric);

      if (onSyncPlayerCombine) {
        onSyncPlayerCombine({
          playerId: p.id,
          date: todayStr,
          ...(fieldMetric === 'sprint'
            ? { sprint20m: val }
            : { standingVerticalCm: numeric }),
          note: `Quick Field Check · ${activeEvent?.title || activePlan?.name || 'Training'}`,
        });
      }

      return {
        id: `entry-${nowMs}-${idx}-${p.id}`,
        category: fieldMetric === 'sprint' ? 'running' : 'jumping',
        activityKey: fieldMetric === 'sprint' ? 'sprint_20m' : 'vert_standing',
        label: fieldMetric === 'sprint' ? '20m Sprint' : 'Standing Vertical Jump',
        value: val,
        numericValue: numeric,
        unit: fieldMetric === 'sprint' ? 's' : 'cm',
        playerId: p.id,
        playerName: p.name,
        playerNumber: p.number,
        recordedAt: nowMs,
      };
    });

    const newLog: TrainingSessionLog = {
      id: `log-${nowMs}`,
      teamId: teamId || 'default',
      date: todayStr,
      title: activeEvent?.title || activePlan?.name || 'Field Check',
      planId: activePlan?.id,
      coachName: coachName || 'Coach',
      sessionNote: 'Quick Field Check logged on mobile',
      createdAt: nowMs,
      updatedAt: nowMs,
      entries,
    };

    onSaveTrainingLogs([newLog, ...trainingLogs]);
    setTouchedPlayers({});
    setSavedNotice(
      `Saved ${entries.length} ${fieldMetric === 'sprint' ? '20m sprint' : 'vertical leap'} check${
        entries.length === 1 ? '' : 's'
      }`
    );
  };

  return (
    <div
      className={`min-h-screen flex flex-col ${
        activeTab === 'drill' ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* Clean Mobile Top Bar */}
      <header
        className={`px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-3 border-b ${
          activeTab === 'drill'
            ? 'border-slate-800 bg-slate-950'
            : 'border-slate-200 bg-white'
        }`}
      >
        <button
          type="button"
          onClick={onBackToWelcome}
          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition ${
            activeTab === 'drill'
              ? 'bg-slate-900 hover:bg-slate-800 text-slate-200'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
          }`}
          title="Back to Training Home"
          aria-label="Back to Training Home"
        >
          <Home className="w-4 h-4" />
        </button>

        <div className="min-w-0 flex-1 text-center">
          <div
            className={`text-[11px] font-bold truncate ${
              activeTab === 'drill' ? 'text-emerald-400' : 'text-emerald-700'
            }`}
          >
            {activeTab === 'drill'
              ? `Drill ${activeDrillIdx + 1} of ${sessionDrills.length} · ${
                  currentDrill?.cat || 'Training'
                }`
              : activeTab === 'log'
              ? '1-Tap Field Check'
              : activePlan?.name || 'Session Plan'}
          </div>
          <div className="text-sm font-extrabold truncate">
            {activeTab === 'drill'
              ? currentDrill?.title || activeEvent?.title || 'Practice Drill'
              : activeTab === 'log'
              ? teamName || 'Squad Roster'
              : `${sessionDrills.length} Drills in Plan`}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpenAdvancedRecorder(activeTab === 'log' ? 'running' : 'drill')}
          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition ${
            activeTab === 'drill'
              ? 'bg-slate-900 hover:bg-slate-800 text-slate-200'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
          }`}
          title="Open Full Stopwatch, Beep Test & Apple Fitness"
          aria-label="Open Full Tools"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      </header>

      {/* Main Content */}
      <div className="flex-1 flex flex-col justify-between px-4 py-4 pb-24 max-w-lg w-full mx-auto">
        {activeTab === 'drill' && currentDrill && (() => {
          const totalPlanMins = sessionDrills.reduce((sum, d) => sum + (d.mins || 0), 0);
          const ringFraction = timerTotalSec > 0 ? Math.max(0, Math.min(1, timerRemainingSec / timerTotalSec)) : 0;
          const ringCircumference = 327;
          const ringOffset = Math.round(ringCircumference * (1 - ringFraction));

          return (
            <div className="flex-1 flex flex-col justify-between space-y-4">
              {/* Connect Athlete to Plan & Watch Timers */}
              <div className="flex items-center gap-2 rounded-xl bg-slate-900 border border-slate-800 px-3 py-2">
                <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <select
                  value={connectedPlayerId}
                  onChange={(e) => setConnectedPlayerId(e.target.value)}
                  aria-label="Connect Player to Plan"
                  className="flex-1 min-w-0 bg-transparent text-xs font-bold text-white focus:outline-none"
                >
                  <option value="" className="text-slate-900">
                    Team General (No Athlete HR Link)
                  </option>
                  {players.map((p) => (
                    <option key={p.id} value={p.id} className="text-slate-900">
                      #{p.number || '-'} {p.name}
                    </option>
                  ))}
                </select>
                {liveWatchBpm !== null && (
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-xs font-black text-rose-300 shrink-0">
                    <HeartPulse className="w-3.5 h-3.5" />
                    <span>{liveWatchBpm} bpm</span>
                  </span>
                )}
              </div>

              {watchHrToast && (
                <div className="rounded-xl bg-rose-950/60 border border-rose-700/60 px-3 py-2 text-xs font-bold text-rose-200 text-center">
                  {watchHrToast}
                </div>
              )}

              {/* STAGE 1: WATCH PLAN READY */}
              {watchStage === 'plan' && (
                <div className="flex-1 flex flex-col justify-between rounded-[32px] bg-black border border-slate-800 p-6 space-y-5">
                  <div className="space-y-1.5">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                      Today · Watch Companion
                    </div>
                    <h2 className="text-2xl font-extrabold text-white tracking-tight">
                      {activePlan?.name || activeEvent?.title || 'Training plan'}
                    </h2>
                    <p className="text-sm font-semibold text-slate-300 tabular-nums">
                      {sessionDrills.length} drills · {totalPlanMins} min
                    </p>
                  </div>

                  <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 space-y-2">
                    <div className="text-xs font-semibold text-slate-400">First up</div>
                    <div className="text-base font-extrabold text-white">
                      First: {currentDrill.title}
                    </div>
                    <div className="text-xs text-slate-400 font-medium">
                      {currentDrill.cat} · {currentDrill.mins} min target
                    </div>
                  </div>

                  {/* Mode Switcher: Drill Rotation vs Alert Timer */}
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setTimerMode('drill');
                        const sec = Math.max(60, (currentDrill.mins || 10) * 60);
                        setTimerTotalSec(sec);
                        setTimerRemainingSec(sec);
                      }}
                      className={`min-h-[38px] rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        timerMode === 'drill'
                          ? 'bg-emerald-400 text-black'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <ListChecks className="w-3.5 h-3.5" />
                      <span>Drill Plan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTimerMode('alert');
                        setTimerTotalSec(customAlertSec);
                        setTimerRemainingSec(customAlertSec);
                      }}
                      className={`min-h-[38px] rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        timerMode === 'alert'
                          ? 'bg-sky-400 text-black'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Bell className="w-3.5 h-3.5" />
                      <span>Alert Timer</span>
                    </button>
                  </div>

                  {timerMode === 'alert' && (
                    <div className="grid grid-cols-5 gap-1.5">
                      {[
                        { label: '1m', sec: 60 },
                        { label: '2m', sec: 120 },
                        { label: '3m', sec: 180 },
                        { label: '5m', sec: 300 },
                        { label: '10m', sec: 600 },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setCustomAlertSec(preset.sec);
                            setTimerTotalSec(preset.sec);
                            setTimerRemainingSec(preset.sec);
                          }}
                          className={`min-h-[38px] rounded-xl text-xs font-black transition cursor-pointer ${
                            customAlertSec === preset.sec
                              ? 'bg-sky-400 text-black'
                              : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleToggleTimer}
                    className="w-full h-[54px] rounded-full bg-emerald-400 hover:bg-emerald-300 text-black text-lg font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Play className="w-5 h-5 fill-current" />
                    <span>Start</span>
                  </button>
                </div>
              )}

              {/* STAGE 2: WATCH DRILL RUNNING RING */}
              {watchStage === 'running' && (
                <div className="flex-1 flex flex-col justify-between rounded-[32px] bg-black border border-slate-800 p-5 space-y-4">
                  <div className="text-center space-y-1">
                    <div className="text-sm font-bold text-slate-300">
                      {timerMode === 'alert'
                        ? customAlertLabel
                        : `${currentDrill.title} · ${activeDrillIdx + 1} of ${sessionDrills.length}`}
                    </div>
                    {timerAlertComplete && (
                      <div className="text-xs font-extrabold text-emerald-400">
                        Drill complete — tap Next or End
                      </div>
                    )}
                  </div>

                  {/* Circular Emerald Progress Ring */}
                  <div className="relative w-[176px] h-[176px] mx-auto flex items-center justify-center">
                    <svg viewBox="0 0 118 118" className="w-full h-full" aria-hidden="true">
                      <circle cx="59" cy="59" r="52" fill="none" stroke="#1f2937" strokeWidth="10" />
                      <circle
                        cx="59"
                        cy="59"
                        r="52"
                        fill="none"
                        stroke="#34d399"
                        strokeWidth="10"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringOffset}
                        transform="rotate(-90 59 59)"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-4xl font-extrabold tabular-nums text-white tracking-tight">
                        {formatCountdownClock(timerRemainingSec)}
                      </span>
                      <span className="text-[11px] font-bold text-slate-400 mt-0.5">
                        {timerRunning ? (lockScreenSupported ? 'Watch Synced' : 'Running') : 'Paused'}
                      </span>
                    </div>
                  </div>

                  {/* Live BPM */}
                  <div className="text-center">
                    {liveWatchBpm !== null ? (
                      <span className="inline-flex items-center gap-1.5 text-lg font-extrabold tabular-nums text-rose-300">
                        <HeartPulse className="w-4 h-4 text-rose-400" />
                        <span>{liveWatchBpm} bpm</span>
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-slate-400">
                        {currentDrill.players} · {currentDrill.mins} min block
                      </span>
                    )}
                  </div>

                  {/* Collapsible Drill Diagram Drawer for Field Reference */}
                  {timerMode === 'drill' && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowWatchDiagramDrawer((v) => !v)}
                        className="w-full py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
                      >
                        {showWatchDiagramDrawer ? 'Hide Drill Diagram' : 'Show Drill Diagram & Notes'}
                      </button>
                      {showWatchDiagramDrawer && (
                        <div className="mt-2 rounded-2xl bg-slate-900 border border-slate-800 p-3 space-y-2">
                          <div className="w-full overflow-hidden rounded-xl border border-emerald-900/60 bg-emerald-950/50">
                            <TrainingDiagramCanvas
                              drill={currentDrill}
                              stepIndex={0}
                              isPaused={!timerRunning}
                              animSpeed={1}
                              isThumbnail={true}
                              fieldView={currentDrill.diagram?.fieldView || 'centre_square'}
                              lengthM={currentDrill.diagram?.dimensions?.lengthM || 40}
                              widthM={currentDrill.diagram?.dimensions?.widthM || 30}
                              showDimensionLines={false}
                            />
                          </div>
                          <p className="text-xs text-slate-200 leading-relaxed">
                            {currentDrill.coachingNote || currentDrill.overview}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Pause & Next Pills + End Session */}
                  <div className="space-y-2 pt-1">
                    <div className="flex gap-2.5">
                      <button
                        type="button"
                        onClick={handleToggleTimer}
                        className="flex-1 h-12 rounded-full bg-slate-700 hover:bg-slate-600 text-white text-base font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                        <span>{timerRunning ? 'Pause' : 'Resume'}</span>
                      </button>
                      {timerMode === 'drill' ? (
                        <button
                          type="button"
                          onClick={handleNextDrill}
                          className="flex-1 h-12 rounded-full bg-emerald-400 hover:bg-emerald-300 text-black text-base font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <span>{activeDrillIdx >= sessionDrills.length - 1 ? 'Finish' : 'Next'}</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            targetEndMsRef.current = computeTargetEndTimeMs(customAlertSec);
                            setTimerAlertComplete(false);
                            setTimerTotalSec(customAlertSec);
                            setTimerRemainingSec(customAlertSec);
                            setTimerRunning(true);
                          }}
                          className="flex-1 h-12 rounded-full bg-emerald-400 hover:bg-emerald-300 text-black text-base font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Restart</span>
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleEndTimer}
                      className="w-full h-11 rounded-full bg-slate-900 hover:bg-rose-950 text-slate-300 hover:text-rose-200 border border-slate-800 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>End &amp; Save Session</span>
                    </button>
                  </div>
                </div>
              )}

              {/* STAGE 3: WATCH SESSION DONE */}
              {watchStage === 'done' && (
                <div className="flex-1 flex flex-col justify-between rounded-[32px] bg-black border border-slate-800 p-6 space-y-5 text-center">
                  <div className="space-y-2 pt-2">
                    <div className="text-xl font-extrabold text-emerald-400">Session done</div>
                    <div className="text-5xl font-extrabold tabular-nums text-white tracking-tight">
                      {formatCountdownClock(sessionElapsedSec)}
                    </div>
                  </div>

                  <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3 text-base font-bold">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300">Avg</span>
                      <span className="tabular-nums text-white">
                        {liveWatchAvgBpm !== null ? `${liveWatchAvgBpm} bpm` : '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300">Peak</span>
                      <span className="tabular-nums text-white">
                        {liveWatchPeakBpm !== null ? `${liveWatchPeakBpm} bpm` : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="text-sm font-bold text-slate-300 flex items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>{sessionSavedConfirm ? 'Saved to your phone' : 'Saving to your phone...'}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCloseDoneStage}
                      className="w-full h-12 rounded-full bg-slate-700 hover:bg-slate-600 text-white text-base font-extrabold cursor-pointer transition"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {activeTab === 'log' && (
          <div className="space-y-4">
            {/* Segmented Metric Picker */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/80 rounded-2xl">
              <button
                type="button"
                onClick={() => {
                  setFieldMetric('sprint');
                  setSavedNotice(null);
                }}
                className={`min-h-[44px] rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  fieldMetric === 'sprint'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-700'
                }`}
              >
                20m Sprint (s)
              </button>
              <button
                type="button"
                onClick={() => {
                  setFieldMetric('leap');
                  setSavedNotice(null);
                }}
                className={`min-h-[44px] rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  fieldMetric === 'leap'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-700'
                }`}
              >
                Vertical Leap (cm)
              </button>
            </div>

            {savedNotice && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-bold text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{savedNotice}</span>
              </div>
            )}

            {/* Clean Hairline List of Squad Players */}
            <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 px-4">
              {players.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 font-medium">
                  No squad players loaded yet. Switch team or open Full Tools to record.
                </div>
              ) : (
                players.map((p) => {
                  const val =
                    fieldMetric === 'sprint'
                      ? (draftSprints[p.id] ?? 3.25).toFixed(2)
                      : String(draftLeaps[p.id] ?? 48);
                  const bestSprint = playerBests.bestSprintByPlayer[p.id];
                  const bestLeap = playerBests.bestLeapByPlayer[p.id];
                  const bestVal =
                    fieldMetric === 'sprint'
                      ? bestSprint !== undefined
                        ? `Best: ${bestSprint.toFixed(2)}s`
                        : 'Tap ± to set'
                      : bestLeap !== undefined
                      ? `Best: ${bestLeap} cm`
                      : 'Tap ± to set';
                  const isTouched = Boolean(touchedPlayers[p.id]);

                  return (
                    <div
                      key={p.id}
                      className="py-3.5 flex items-center justify-between gap-2 min-h-[64px]"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-slate-900 truncate">
                          #{p.number} {p.name}
                        </div>
                        <div
                          className={`text-xs font-medium ${
                            isTouched ? 'text-emerald-700 font-bold' : 'text-slate-500'
                          }`}
                        >
                          {isTouched ? 'Ready to save' : bestVal}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            adjustPlayerMetric(p.id, fieldMetric === 'sprint' ? -0.02 : -1)
                          }
                          className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 flex items-center justify-center cursor-pointer"
                          aria-label={`Decrease ${p.name}`}
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="w-16 text-center font-mono tabular-nums text-sm font-black text-slate-900">
                          {fieldMetric === 'sprint' ? `${val}s` : `${val}cm`}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            adjustPlayerMetric(p.id, fieldMetric === 'sprint' ? 0.02 : 1)
                          }
                          className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 flex items-center justify-center cursor-pointer"
                          aria-label={`Increase ${p.name}`}
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <button
              type="button"
              onClick={handleSaveFieldCheck}
              className="w-full min-h-[50px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Check className="w-4 h-4 text-emerald-400" />
              <span>Save Field Check</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenAdvancedRecorder('running')}
              className="w-full min-h-[44px] rounded-2xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Timer className="w-3.5 h-3.5 text-emerald-600" />
              <span>Need Stopwatch, Beep Test, or Apple Fitness?</span>
            </button>
          </div>
        )}

        {activeTab === 'plan' && (() => {
          const filteredSessionDrills = filterDrills(sessionDrills, {
            query: mobileDrillSearch,
          });
          const usedMins = sessionDrills.reduce((sum, d) => sum + (d.mins || 0), 0);
          const targetMins = activePlan?.targetMins || Math.max(60, usedMins);
          const freeMins = Math.max(0, targetMins - usedMins);
          const pct = Math.min(100, Math.round((usedMins / Math.max(10, targetMins)) * 100));

          return (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <h2 className="text-[17px] font-extrabold text-slate-900 tabular-nums">
                    {sessionDrills.length} {sessionDrills.length === 1 ? 'drill' : 'drills'}
                  </h2>
                  <span className="text-[13px] font-bold text-emerald-700 tabular-nums">
                    {usedMins} of {targetMins} min · {freeMins} min free
                  </span>
                </div>
                <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                </div>
              </div>

              {sessionDrills.length > 4 && (
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={mobileDrillSearch}
                    onChange={(e) => setMobileDrillSearch(e.target.value)}
                    placeholder="Search drills in session..."
                    aria-label="Search drills in session"
                    className="w-full pl-9 pr-9 h-12 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  {mobileDrillSearch && (
                    <button
                      type="button"
                      onClick={() => setMobileDrillSearch('')}
                      aria-label="Clear mobile drill search"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}

              <div className="space-y-2.5">
                {filteredSessionDrills.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 py-6 text-center space-y-2">
                    <p className="text-xs font-bold text-slate-600">
                      No drills match &ldquo;{mobileDrillSearch}&rdquo;.
                    </p>
                    <button
                      type="button"
                      onClick={() => setMobileDrillSearch('')}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-black cursor-pointer"
                    >
                      Clear search
                    </button>
                  </div>
                ) : (
                  filteredSessionDrills.map((d, idx) => {
                    const isActive = d.id === currentDrill?.id;
                    return (
                      <button
                        key={`${d.id}-${idx}`}
                        type="button"
                        onClick={() => {
                          selectDrillForSession(d, false);
                          setWatchStage('running');
                          setActiveTab('drill');
                        }}
                        className={`w-full bg-white rounded-2xl border p-3.5 flex items-center justify-between gap-3 text-left cursor-pointer ${
                          isActive ? 'border-emerald-400 bg-emerald-50/30' : 'border-slate-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-[15px] font-bold text-slate-900 truncate">
                            {d.title}
                          </div>
                          <div className="text-[13px] text-slate-600 mt-0.5">
                            {d.cat} · {d.players}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="tabular-nums text-[13px] font-bold text-slate-700">
                            {d.mins} min
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                onClick={onOpenPlanEditor}
                className="w-full h-12 rounded-[14px] border border-slate-300 bg-white hover:bg-slate-100 text-blue-700 text-[15px] font-bold flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Layers className="w-4 h-4" />
                <span>+ Add or edit drills</span>
              </button>
            </div>
          );
        })()}
      </div>

      {/* Fixed Bottom 3-Tab Thumb Bar */}
      <nav
        className={`fixed bottom-0 left-0 right-0 z-40 border-t backdrop-blur-md pb-[env(safe-area-inset-bottom)] ${
          activeTab === 'drill'
            ? 'bg-slate-950/95 border-slate-800 text-slate-400'
            : 'bg-white/95 border-slate-200 text-slate-600'
        }`}
      >
        <div className="max-w-lg mx-auto grid grid-cols-3 h-16">
          <button
            type="button"
            onClick={() => setActiveTab('drill')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold cursor-pointer ${
              activeTab === 'drill' ? 'text-emerald-400' : ''
            }`}
          >
            <Clock className="w-5 h-5" />
            <span>Drill &amp; Timer</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('log')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold cursor-pointer ${
              activeTab === 'log'
                ? 'text-emerald-700'
                : activeTab === 'drill'
                ? 'text-slate-400'
                : 'text-slate-600'
            }`}
          >
            <Activity className="w-5 h-5" />
            <span>Field Log</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('plan')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold cursor-pointer ${
              activeTab === 'plan'
                ? 'text-emerald-700'
                : activeTab === 'drill'
                ? 'text-slate-400'
                : 'text-slate-600'
            }`}
          >
            <ListChecks className="w-5 h-5" />
            <span>Plan Drills</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
