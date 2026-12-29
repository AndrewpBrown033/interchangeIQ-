import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bluetooth,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Database,
  Download,
  ExternalLink,
  Flag,
  Footprints,
  Globe,
  HeartPulse,
  Link2,
  Lock,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Share2,
  SkipForward,
  Square,
  Trash2,
  TrendingUp,
  UserCheck,
  Volume2,
  VolumeX,
  Watch,
  X,
  Zap,
} from 'lucide-react';
import {
  AFL_SPEED_DRILLS,
  AflSpeedCategory,
  AflSpeedDrillSpec,
  buildRunningWorkoutFromSpeedDrill,
} from '../data/aflSpeedDrills';
import SpeedDrillAnimation from './SpeedDrillAnimation';
import WeeklyProgressCharts from './WeeklyProgressCharts';
import BeepTestRunner from './BeepTestRunner';
import type {
  Drill,
  Player,
  RunningActivityType,
  RunningBoundaryGoal,
  RunningWorkoutTemplate,
  ShuttleRepLog,
  TrainingSessionLog,
  TrainingState,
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
  acknowledgePendingWatchHeartRates,
  addLockScreenTimerCommandListener,
  addWatchHeartRateListener,
  buildWatchDrillRotationQueue,
  buildWatchSpeedDrillsQueue,
  computeRemainingSecondsFromTarget,
  computeTargetEndTimeMs,
  formatLockScreenSubtitle,
  getPendingWatchHeartRates,
  isLockScreenTimerSupported,
  startLockScreenTimer,
  stopLockScreenTimer,
  syncWatchDrillRotation,
  updateLockScreenTimer,
  type WatchHeartRateEvent,
} from '../utils/lockScreenTimer';
import {
  fetchAppleFitnessHeartRateSamples,
  isAppleFitnessAvailable,
  requestAppleFitnessPermission,
} from '../utils/appleFitness';
import {
  clampHeartRateBpm,
  classifyHeartRateZone,
  connectBluetoothHeartRateMonitor,
  isWebBluetoothHeartRateSupported,
  summarizeHeartRateSamples,
  upsertPlayerHeartRateSessionLog,
  type BleHeartRateConnection,
  type HeartRatePhase,
  type HeartRateSample,
} from '../utils/heartRateSession';

import { DEFAULT_DRILLS } from '../constants';
import {
  buildSharedDrillUrl,
  deleteDrillFromSharedDatabase,
  saveDrillToSharedDatabase,
  syncDrillsCatalogToSharedDatabase,
} from '../utils/sharedDrillsDb';

interface RunningSessionViewProps {
  teamId?: string;
  teamName?: string;
  coachName?: string;
  authorUid?: string;
  players?: Player[];
  drills?: Drill[];
  sharedDrills?: Drill[];
  onUpdateDrills?: (nextDrills: Drill[]) => void;
  onOpenDrillInStudio?: (drillId: string) => void;
  initialDynamicDrillId?: string | null;
  trainingState?: TrainingState;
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
  authorUid,
  players = [],
  drills = [],
  sharedDrills = [],
  onUpdateDrills,
  onOpenDrillInStudio,
  initialDynamicDrillId,
  trainingState,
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

  // Connected Player + Plan State (syncs timers & HR logs against athlete session)
  const sortedPlayers = useMemo(
    () =>
      [...players].sort((a, b) => {
        const na = parseInt(a.number, 10);
        const nb = parseInt(b.number, 10);
        if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
        return a.name.localeCompare(b.name);
      }),
    [players]
  );

  const [connectedPlayerId, setConnectedPlayerId] = useState<string>(() => {
    try {
      const stored = localStorage.getItem(`iiq_running_player_${teamId || 'default'}`);
      if (stored) return stored;
    } catch {}
    return sortedPlayers[0]?.id || '';
  });

  useEffect(() => {
    if (!connectedPlayerId && sortedPlayers.length > 0) {
      setConnectedPlayerId(sortedPlayers[0].id);
    }
  }, [connectedPlayerId, sortedPlayers]);

  const connectedPlayer = useMemo(
    () => sortedPlayers.find((p) => p.id === connectedPlayerId) || null,
    [sortedPlayers, connectedPlayerId]
  );

  const availablePlans = useMemo(() => {
    const customPlans = trainingState?.plans || [];
    return [
      { id: 'afl-speed-10', name: `${teamName || 'AFL'} 10 Speed & Explosive` },
      ...customPlans.map((p) => ({ id: p.id, name: p.name })),
    ];
  }, [trainingState?.plans, teamName]);

  const [connectedPlanId, setConnectedPlanId] = useState<string>(() => {
    try {
      const stored = localStorage.getItem(`iiq_running_plan_${teamId || 'default'}`);
      if (stored) return stored;
    } catch {}
    return trainingState?.activePlanId || 'afl-speed-10';
  });

  const connectedPlan = useMemo(
    () =>
      availablePlans.find((p) => p.id === connectedPlanId) ||
      availablePlans[0] || { id: 'afl-speed-10', name: `${teamName || 'AFL'} Speed & Explosive` },
    [availablePlans, connectedPlanId, teamName]
  );

  useEffect(() => {
    try {
      localStorage.setItem(`iiq_running_player_${teamId || 'default'}`, connectedPlayerId);
    } catch {}
  }, [teamId, connectedPlayerId]);

  useEffect(() => {
    try {
      localStorage.setItem(`iiq_running_plan_${teamId || 'default'}`, connectedPlanId);
    } catch {}
  }, [teamId, connectedPlanId]);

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
  const [viewMode, setViewMode] = useState<'timer' | 'speed_drills' | 'beep_test' | 'custom_drill'>('speed_drills');
  const [speedCategoryFilter, setSpeedCategoryFilter] = useState<'All' | AflSpeedCategory>('All');
  const [selectedSpeedDrillId, setSelectedSpeedDrillId] = useState<string>(AFL_SPEED_DRILLS[0].id);
  const [selectedDynamicDrillId, setSelectedDynamicDrillId] = useState<string | null>(
    initialDynamicDrillId || null
  );
  const [showCreateDrillModal, setShowCreateDrillModal] = useState<boolean>(false);
  const [syncingSharedDb, setSyncingSharedDb] = useState<boolean>(false);
  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);
  const [savingNewDrill, setSavingNewDrill] = useState<boolean>(false);

  // Create Running/Field Drill Form State
  const [newDrillTitle, setNewDrillTitle] = useState<string>('');
  const [newDrillCat, setNewDrillCat] = useState<string>('Conditioning');
  const [newDrillMins, setNewDrillMins] = useState<number>(12);
  const [newDrillPlayers, setNewDrillPlayers] = useState<string>('Squad');
  const [newDrillOverview, setNewDrillOverview] = useState<string>('');
  const [newDrillCoachingNote, setNewDrillCoachingNote] = useState<string>('');
  const [newDrillInstructions, setNewDrillInstructions] = useState<string>(
    'Setup: Mark cones at target shuttle distance.\nExecution: Maintain consistent tempo through each rep.'
  );
  const [newDrillUseTimer, setNewDrillUseTimer] = useState<boolean>(true);
  const [newDrillWorkSec, setNewDrillWorkSec] = useState<number>(45);
  const [newDrillRestSec, setNewDrillRestSec] = useState<number>(30);
  const [newDrillRounds, setNewDrillRounds] = useState<number>(8);
  const [newDrillDistanceM, setNewDrillDistanceM] = useState<number>(100);
  const [newDrillShareDb, setNewDrillShareDb] = useState<boolean>(true);
  const [newDrillFormError, setNewDrillFormError] = useState<string>('');

  // Heart Rate Monitoring State (Watch HealthKit + Web BLE + Manual BPM)
  const [hrSamples, setHrSamples] = useState<HeartRateSample[]>([]);
  const [manualBpmInput, setManualBpmInput] = useState<string>('');
  const [bleDeviceName, setBleDeviceName] = useState<string | null>(null);
  const [bleConnecting, setBleConnecting] = useState<boolean>(false);
  const [healthKitAvailable, setHealthKitAvailable] = useState<boolean>(false);
  const [importingHealthKit, setImportingHealthKit] = useState<boolean>(false);
  const [watchSyncedAt, setWatchSyncedAt] = useState<number | null>(null);
  const [syncingPendingWatch, setSyncingPendingWatch] = useState<boolean>(false);
  const [pendingWatchSyncedCount, setPendingWatchSyncedCount] = useState<number>(0);
  const [hrAutoSaveEnabled, setHrAutoSaveEnabled] = useState<boolean>(true);
  const bleConnectionRef = useRef<BleHeartRateConnection | null>(null);
  const sessionStartedAtRef = useRef<number | null>(null);
  const trainingLogsRef = useRef<TrainingSessionLog[]>(trainingLogs);
  trainingLogsRef.current = trainingLogs;

  const lockScreenSupported = useMemo(() => isLockScreenTimerSupported(), []);
  const bleSupported = useMemo(() => isWebBluetoothHeartRateSupported(), []);
  const targetEndMsRef = useRef<number | null>(null);
  const openStartMsRef = useRef<number | null>(null);
  const lastStepCountdownBeepRef = useRef<number>(-1);

  useEffect(() => {
    void isAppleFitnessAvailable().then(setHealthKitAvailable).catch(() => setHealthKitAvailable(false));
    return () => {
      bleConnectionRef.current?.disconnect();
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setSavedNotice(msg);
    window.setTimeout(() => {
      setSavedNotice((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  // Build Watch drill rotation for currently connected Plan + sync Athlete identity
  const syncConnectedPlanToWatch = useCallback(
    async (explicitToast = false) => {
      const selectedPlanObj = trainingState?.plans.find((p) => p.id === connectedPlan.id);
      const customPlanDrills =
        selectedPlanObj && selectedPlanObj.drills.length > 0 && drills.length > 0
          ? selectedPlanObj.drills
              .map((id) => drills.find((d) => d.id === id))
              .filter((d): d is Drill => Boolean(d))
          : [];

      const queue =
        customPlanDrills.length > 0
          ? buildWatchDrillRotationQueue(customPlanDrills, {
              alertTimerSeconds: draft.workSeconds || 300,
              alertTimerTitle: draft.title || 'Alert Timer Drill',
            })
          : buildWatchSpeedDrillsQueue({
              alertTimerSeconds: draft.workSeconds || 300,
              alertTimerTitle: draft.title || 'Alert Timer Drill',
            });

      const ok = await syncWatchDrillRotation(queue, connectedPlan.name, {
        planId: connectedPlan.id,
        playerId: connectedPlayer?.id,
        playerName: connectedPlayer?.name,
        playerNumber: connectedPlayer?.number,
      });

      setWatchSyncedAt(Date.now());
      if (explicitToast) {
        const who = connectedPlayer
          ? `#${connectedPlayer.number} ${connectedPlayer.name}`
          : 'Squad';
        showToast(
          ok
            ? `Synced ${connectedPlan.name} timers & ${who} to Apple Watch`
            : `Connected ${who} to ${connectedPlan.name}`
        );
      }
    },
    [
      trainingState?.plans,
      connectedPlan.id,
      connectedPlan.name,
      drills,
      draft.workSeconds,
      draft.title,
      connectedPlayer,
      showToast,
    ]
  );

  // Auto-sync connected player + plan + all 10 AFL Speed drills whenever connection changes
  useEffect(() => {
    void syncConnectedPlanToWatch(false);
  }, [syncConnectedPlanToWatch]);

  const activeStep = sequence.steps[stepIndex] || sequence.steps[0];

  const currentHrPhase: HeartRatePhase = useMemo(() => {
    if (activeStep?.kind === 'work') return 'work';
    if (activeStep?.kind === 'recovery') return 'rest';
    return 'drill';
  }, [activeStep?.kind]);

  const appendHeartRateReading = useCallback(
    (
      bpmVal: number,
      source: HeartRateSample['source'],
      overrides?: Partial<HeartRateSample>
    ) => {
      const clamped = clampHeartRateBpm(bpmVal);
      if (clamped === null) return;
      const sample: HeartRateSample = {
        id: `hr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        bpm: clamped,
        timestampMs: overrides?.timestampMs || Date.now(),
        source,
        drillId: overrides?.drillId || selectedSpeedDrillId || draft.id,
        drillTitle: overrides?.drillTitle || draft.title,
        phase: overrides?.phase || currentHrPhase,
        round: overrides?.round ?? activeStep?.roundIndex,
        playerId: overrides?.playerId || connectedPlayer?.id,
        playerName: overrides?.playerName || connectedPlayer?.name,
        planId: overrides?.planId || connectedPlan.id,
        planName: overrides?.planName || connectedPlan.name,
      };
      setHrSamples((prev) => [...prev.slice(-299), sample]);
    },
    [
      selectedSpeedDrillId,
      draft.id,
      draft.title,
      currentHrPhase,
      activeStep?.roundIndex,
      connectedPlayer?.id,
      connectedPlayer?.name,
      connectedPlan.id,
      connectedPlan.name,
    ]
  );

  const commitHeartRateToPlayerSession = useCallback(
    (samplesToCommit: HeartRateSample[], explicitFeedback = true) => {
      if (!onSaveTrainingLogs) return false;
      if (!connectedPlayer) {
        if (explicitFeedback) showToast('Select a player first to save heart rate records');
        return false;
      }
      if (samplesToCommit.length === 0) {
        if (explicitFeedback) showToast('No heart rate samples recorded yet');
        return false;
      }

      const avgShuttleSplitSec =
        shuttleLogs.length > 0
          ? Number(
              (
                shuttleLogs.reduce((acc, s) => acc + s.elapsedSeconds, 0) /
                shuttleLogs.length
              ).toFixed(1)
            )
          : undefined;

      const shuttleEntries =
        shuttleLogs.length > 0
          ? [
              {
                id: `run-log-${Date.now()}`,
                category: 'running' as const,
                activityKey: 'shuttle_intervals',
                label: draft.title,
                playerId: connectedPlayer.id,
                playerName: connectedPlayer.name,
                playerNumber: connectedPlayer.number,
                value: `${shuttleLogs.length}/${draft.rounds} shuttles (${
                  shuttleLogs.filter((s) => s.beatCap).length
                } under ${formatMinSec(draft.workSeconds)} cap)`,
                numericValue: avgShuttleSplitSec,
                unit: draft.activityType,
                note: shuttleLogs
                  .map((s) => `R${s.round}: ${formatMinSec(s.elapsedSeconds)}`)
                  .join(', '),
                recordedAt: Date.now(),
              },
            ]
          : [];

      const nextLogs = upsertPlayerHeartRateSessionLog({
        trainingLogs,
        teamId,
        teamName,
        coachName,
        planId: connectedPlan.id,
        planName: connectedPlan.name,
        workoutTitle: draft.title,
        player: connectedPlayer,
        samples: samplesToCommit,
        extraEntries: shuttleEntries,
      });

      onSaveTrainingLogs(nextLogs);
      if (explicitFeedback) {
        const sum = summarizeHeartRateSamples(samplesToCommit);
        showToast(
          `Saved ${sum.avgBpm ?? '--'} avg / ${sum.maxBpm ?? '--'} peak BPM to #${
            connectedPlayer.number
          } ${connectedPlayer.name}'s session`
        );
      }
      return true;
    },
    [
      onSaveTrainingLogs,
      connectedPlayer,
      shuttleLogs,
      draft.title,
      draft.rounds,
      draft.workSeconds,
      draft.activityType,
      trainingLogs,
      teamId,
      teamName,
      coachName,
      connectedPlan.id,
      connectedPlan.name,
      showToast,
    ]
  );

  const resolveEventSamples = useCallback(
    (ev: WatchHeartRateEvent, fallbackPlayer?: Player | null): HeartRateSample[] => {
      if (!Array.isArray(ev.samples) || ev.samples.length === 0) return [];
      return ev.samples
        .map((pt, idx): HeartRateSample | null => {
          const bpm = clampHeartRateBpm(pt.bpm);
          if (bpm === null) return null;
          return {
            id: `watch-sum-${pt.timestampMs || Date.now()}-${idx}`,
            bpm,
            timestampMs: pt.timestampMs || ev.endedAtMs || ev.timestampMs || Date.now(),
            source: 'watch',
            drillId: pt.drillId || ev.drillId || draft.id,
            drillTitle: pt.drillTitle || ev.drillTitle || draft.title,
            phase: pt.phase || 'work',
            round: pt.round,
            playerId: ev.playerId || fallbackPlayer?.id || connectedPlayer?.id,
            playerName: ev.playerName || fallbackPlayer?.name || connectedPlayer?.name,
            planId: ev.planId || connectedPlan.id,
            planName: ev.planName || connectedPlan.name,
          };
        })
        .filter((item): item is HeartRateSample => item !== null);
    },
    [draft.id, draft.title, connectedPlayer?.id, connectedPlayer?.name, connectedPlan.id, connectedPlan.name]
  );

  const drainPendingWatchSessions = useCallback(
    async (explicitFeedback = false) => {
      if (!onSaveTrainingLogs) return;
      setSyncingPendingWatch(true);
      try {
        const pending = await getPendingWatchHeartRates();
        if (pending.length === 0) {
          if (explicitFeedback) {
            showToast('No offline Watch workouts waiting to sync');
          }
          return;
        }

        let updatedLogs = trainingLogsRef.current;
        const ackIds: string[] = [];
        let savedSessions = 0;

        for (const ev of pending) {
          const targetPlayer: Player | null =
            (ev.playerId ? players.find((p) => p.id === ev.playerId) : undefined) ||
            connectedPlayer ||
            (ev.playerName
              ? {
                  id: ev.playerId || `watch-player-${Date.now()}`,
                  name: ev.playerName,
                  nick: ev.playerName,
                  number: ev.playerNumber || '-',
                  positions: [],
                  primaryZone: 'MID',
                  status: 'available',
                  active: 0,
                  bench: 0,
                  note: '',
                }
              : null);

          if (!targetPlayer) continue;
          const mapped = resolveEventSamples(ev, targetPlayer);
          if (mapped.length === 0) {
            if (ev.sessionId) ackIds.push(ev.sessionId);
            continue;
          }

          const beforeRef = updatedLogs;
          updatedLogs = upsertPlayerHeartRateSessionLog({
            trainingLogs: updatedLogs,
            teamId,
            teamName,
            coachName,
            planId: ev.planId || connectedPlan.id,
            planName: ev.planName || connectedPlan.name,
            workoutTitle: ev.drillTitle || draft.title,
            player: targetPlayer,
            samples: mapped,
            recordedAt: ev.endedAtMs || ev.timestampMs || mapped[mapped.length - 1].timestampMs,
            sessionId: ev.sessionId,
          });
          if (updatedLogs !== beforeRef) {
            savedSessions += 1;
          }
          if (ev.sessionId) {
            ackIds.push(ev.sessionId);
          }
        }

        if (updatedLogs !== trainingLogsRef.current) {
          onSaveTrainingLogs(updatedLogs);
        }
        if (ackIds.length > 0) {
          await acknowledgePendingWatchHeartRates(ackIds);
        }

        if (savedSessions > 0) {
          setPendingWatchSyncedCount((c) => c + savedSessions);
          showToast(
            `Synced ${savedSessions} offline Apple Watch session${savedSessions === 1 ? '' : 's'}`
          );
        } else if (explicitFeedback) {
          showToast(
            connectedPlayer
              ? 'Offline Watch sessions already synced'
              : 'Connect a player to assign pending offline Watch workouts'
          );
        }
      } finally {
        setSyncingPendingWatch(false);
      }
    },
    [
      onSaveTrainingLogs,
      players,
      connectedPlayer,
      resolveEventSamples,
      teamId,
      teamName,
      coachName,
      connectedPlan.id,
      connectedPlan.name,
      draft.title,
      showToast,
    ]
  );

  // Pull offline Watch sessions on mount and whenever returning to foreground
  useEffect(() => {
    void drainPendingWatchSessions(false);
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void drainPendingWatchSessions(false);
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [drainPendingWatchSessions]);

  // Listen to real-time Apple Watch HealthKit HR stream & end-of-workout HR batches
  useEffect(() => {
    return addWatchHeartRateListener((ev) => {
      if (ev.eventType === 'heartRateSessionSummary' && Array.isArray(ev.samples) && ev.samples.length > 0) {
        const targetPlayer =
          (ev.playerId ? players.find((p) => p.id === ev.playerId) : undefined) || connectedPlayer;
        const incoming = resolveEventSamples(ev, targetPlayer);

        if (incoming.length > 0) {
          setHrSamples((prev) => {
            const existingTs = new Set(prev.map((s) => `${s.timestampMs}-${s.bpm}`));
            const deduped = incoming.filter((s) => !existingTs.has(`${s.timestampMs}-${s.bpm}`));
            const merged = [...prev, ...deduped].slice(-300);
            if (hrAutoSaveEnabled && targetPlayer && onSaveTrainingLogs) {
              const nextLogs = upsertPlayerHeartRateSessionLog({
                trainingLogs: trainingLogsRef.current,
                teamId,
                teamName,
                coachName,
                planId: ev.planId || connectedPlan.id,
                planName: ev.planName || connectedPlan.name,
                workoutTitle: ev.drillTitle || draft.title,
                player: targetPlayer,
                samples: incoming,
                recordedAt: ev.endedAtMs || ev.timestampMs,
                sessionId: ev.sessionId,
              });
              if (nextLogs !== trainingLogsRef.current) {
                onSaveTrainingLogs(nextLogs);
                const sum = summarizeHeartRateSamples(incoming);
                showToast(
                  `Saved ${sum.avgBpm ?? '--'} avg / ${sum.maxBpm ?? '--'} peak BPM to #${
                    targetPlayer.number
                  } ${targetPlayer.name}'s session`
                );
              }
              if (ev.sessionId) {
                void acknowledgePendingWatchHeartRates([ev.sessionId]);
              }
            }
            return merged;
          });
        }
        return;
      }

      if (typeof ev.bpm === 'number') {
        appendHeartRateReading(ev.bpm, 'watch', {
          timestampMs: ev.timestampMs || Date.now(),
          drillId: ev.drillId || draft.id,
          drillTitle: ev.drillTitle || draft.title,
          phase: ev.phase || currentHrPhase,
          round: ev.round,
          playerId: ev.playerId || connectedPlayer?.id,
          playerName: ev.playerName || connectedPlayer?.name,
          planId: ev.planId || connectedPlan.id,
          planName: ev.planName || connectedPlan.name,
        });
      }
    });
  }, [
    appendHeartRateReading,
    resolveEventSamples,
    hrAutoSaveEnabled,
    players,
    connectedPlayer,
    onSaveTrainingLogs,
    teamId,
    teamName,
    coachName,
    connectedPlan.id,
    connectedPlan.name,
    draft.id,
    draft.title,
    currentHrPhase,
    showToast,
  ]);

  const handleToggleBleMonitor = async () => {
    if (bleDeviceName && bleConnectionRef.current) {
      bleConnectionRef.current.disconnect();
      bleConnectionRef.current = null;
      setBleDeviceName(null);
      showToast('Disconnected heart rate strap');
      return;
    }
    setBleConnecting(true);
    try {
      const conn = await connectBluetoothHeartRateMonitor(
        (bpm) => appendHeartRateReading(bpm, 'ble'),
        () => {
          bleConnectionRef.current = null;
          setBleDeviceName(null);
        }
      );
      bleConnectionRef.current = conn;
      setBleDeviceName(conn.deviceName);
      showToast(`Connected ${conn.deviceName} heart rate stream`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Bluetooth pairing cancelled');
    } finally {
      setBleConnecting(false);
    }
  };

  const handlePullHealthKitHeartRate = async () => {
    setImportingHealthKit(true);
    try {
      await requestAppleFitnessPermission();
      const startIso = new Date(
        sessionStartedAtRef.current || Date.now() - 45 * 60 * 1000
      ).toISOString();
      const endIso = new Date().toISOString();
      const res = await fetchAppleFitnessHeartRateSamples(startIso, endIso, 400);
      if (res.samples.length === 0) {
        showToast('No recent Apple Health heart rate samples found for this window');
        return;
      }
      const mapped: HeartRateSample[] = res.samples.map((s, idx) => ({
        id: `hk-${s.timestampMs}-${idx}`,
        bpm: s.bpm,
        timestampMs: s.timestampMs,
        source: 'healthkit',
        drillId: draft.id,
        drillTitle: draft.title,
        phase: currentHrPhase,
        playerId: connectedPlayer?.id,
        playerName: connectedPlayer?.name,
        planId: connectedPlan.id,
        planName: connectedPlan.name,
      }));
      setHrSamples((prev) => {
        const seen = new Set(prev.map((x) => `${Math.round(x.timestampMs / 1000)}-${x.bpm}`));
        const additions = mapped.filter((x) => !seen.has(`${Math.round(x.timestampMs / 1000)}-${x.bpm}`));
        const merged = [...prev, ...additions].slice(-300);
        if (hrAutoSaveEnabled && connectedPlayer && additions.length > 0) {
          commitHeartRateToPlayerSession(merged, false);
        }
        return merged;
      });
      showToast(`Imported ${res.samples.length} Watch/Health BPM samples (${res.avgBpm} avg / ${res.maxBpm} peak)`);
    } finally {
      setImportingHealthKit(false);
    }
  };

  const handleAddManualBpm = () => {
    const val = clampHeartRateBpm(Number(manualBpmInput));
    if (val === null) {
      showToast('Enter a valid heart rate between 35 and 240 bpm');
      return;
    }
    appendHeartRateReading(val, 'manual');
    setManualBpmInput('');
    showToast(`Logged ${val} bpm${connectedPlayer ? ` for #${connectedPlayer.number} ${connectedPlayer.name}` : ''}`);
  };

  const hrSummary = useMemo(() => summarizeHeartRateSamples(hrSamples), [hrSamples]);
  const currentHrZone = useMemo(
    () => (hrSummary.currentBpm ? classifyHeartRateZone(hrSummary.currentBpm) : null),
    [hrSummary.currentBpm]
  );

  // Past recorded heart rate entries against the currently connected player
  const connectedPlayerHrHistory = useMemo(() => {
    if (!connectedPlayer) return [];
    const items: {
      logId: string;
      date: string;
      planTitle: string;
      entryId: string;
      label: string;
      value: string;
      note?: string;
      recordedAt: number;
    }[] = [];

    trainingLogs.forEach((log) => {
      log.entries.forEach((entry) => {
        if (
          entry.playerId === connectedPlayer.id &&
          (entry.activityKey === 'heart_rate' || entry.activityKey === 'heart_rate_drill')
        ) {
          items.push({
            logId: log.id,
            date: log.date,
            planTitle: log.title,
            entryId: entry.id,
            label: entry.label,
            value: entry.value,
            note: entry.note,
            recordedAt: entry.recordedAt,
          });
        }
      });
    });

    return items.sort((a, b) => b.recordedAt - a.recordedAt).slice(0, 10);
  }, [trainingLogs, connectedPlayer]);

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
        // Finished whole workout -> auto-commit any recorded player HR samples
        targetEndMsRef.current = null;
        openStartMsRef.current = null;
        setIsRunning(false);
        setSessionActive(false);
        setCompletedSession(true);
        if (!soundMuted) playIntervalTone('finish');
        void stopLockScreenTimer();
        if (hrAutoSaveEnabled && connectedPlayer && hrSamples.length > 0) {
          commitHeartRateToPlayerSession(hrSamples, true);
        }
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
            drillId: draft.id,
            playerId: connectedPlayer?.id,
            playerName: connectedPlayer?.name,
            playerNumber: connectedPlayer?.number,
            planId: connectedPlan.id,
            planName: connectedPlan.name,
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
            drillId: draft.id,
            playerId: connectedPlayer?.id,
            playerName: connectedPlayer?.name,
            playerNumber: connectedPlayer?.number,
            planId: connectedPlan.id,
            planName: connectedPlan.name,
          });
        }
      }
    },
    [
      sequence.steps,
      soundMuted,
      draft.id,
      draft.title,
      draft.activityType,
      connectedPlayer,
      connectedPlan.id,
      connectedPlan.name,
      hrAutoSaveEnabled,
      hrSamples,
      commitHeartRateToPlayerSession,
    ]
  );

  const handleStartOrResume = useCallback(() => {
    if (!activeStep) return;
    setCompletedSession(false);

    if (!sessionActive) {
      sessionStartedAtRef.current = Date.now();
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
        drillId: draft.id,
        playerId: connectedPlayer?.id,
        playerName: connectedPlayer?.name,
        playerNumber: connectedPlayer?.number,
        planId: connectedPlan.id,
        planName: connectedPlan.name,
      });
    } else {
      openStartMsRef.current = Date.now() - stepSeconds * 1000;
      targetEndMsRef.current = null;
    }
  }, [
    activeStep,
    sessionActive,
    stepSeconds,
    enterStep,
    draft.id,
    draft.title,
    connectedPlayer,
    connectedPlan.id,
    connectedPlan.name,
  ]);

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

    // Also persist as a shareable Drill so it dynamically appears in the Beep Test chip strip & Firestore database
    const linkedDrill: Drill = {
      id,
      title: nextTitle,
      cat: 'Running',
      mins: Math.max(
        5,
        Math.round(((draft.rounds * (draft.workSeconds + draft.recoverySeconds)) + 120) / 60)
      ),
      players: 'Squad',
      overview:
        draft.notes?.trim() ||
        `${draft.rounds} rounds of ${formatMinSec(draft.workSeconds)} work / ${formatMinSec(draft.recoverySeconds)} recovery (${draft.activityType}).`,
      coachingNote: `${draft.workLabel || 'Shuttle Cap'} · Synced to Apple Watch`,
      steps: [
        ['Setup', `Mark shuttle corridor and sync ${draft.activityType} interval timer.`],
        [
          'Intervals',
          `Complete ${draft.rounds} rounds of ${formatMinSec(draft.workSeconds)} work with ${formatMinSec(draft.recoverySeconds)} rest.`,
        ],
      ],
      runningConfig: {
        activityType: draft.activityType,
        workSeconds: draft.workSeconds,
        recoverySeconds: draft.recoverySeconds,
        rounds: draft.rounds,
        warmupSeconds: draft.warmup === 'time' ? draft.warmupSeconds : undefined,
        cooldownSeconds: draft.cooldown === 'time' ? draft.cooldownSeconds : undefined,
      },
      authorUid,
      authorName: coachName || 'Coach',
      teamId,
      teamName,
      visibility: 'shared',
      updatedAt: Date.now(),
    };

    if (onUpdateDrills && !drills.some((d) => d.id === linkedDrill.id)) {
      onUpdateDrills([...drills, linkedDrill]);
    }
    void saveDrillToSharedDatabase(linkedDrill, {
      authorUid,
      authorName: coachName,
      teamId,
      teamName,
    });

    showToast(`Created "${nextTitle}" & saved to shared database`);
  };

  const handleDeleteWorkout = (id: string) => {
    if (workouts.length <= 1) return;
    const remaining = workouts.filter((w) => w.id !== id);
    persistWorkouts(remaining, remaining[0]?.id);
    showToast('Deleted custom workout');
  };

  const handleLoadSpeedDrillIntoTimer = (spec: AflSpeedDrillSpec, saveToLibrary = false) => {
    if (isRunning) {
      showToast('Pause the active timer before loading a new drill');
      return;
    }
    const tpl = buildRunningWorkoutFromSpeedDrill(spec);
    if (saveToLibrary) {
      const exists = workouts.some((w) => w.id === tpl.id);
      const nextList = exists
        ? workouts.map((w) => (w.id === tpl.id ? tpl : w))
        : [...workouts, tpl];
      persistWorkouts(nextList, tpl.id);
      showToast(`Saved "${spec.shortTitle}" to workouts`);
      return;
    }
    const existing = workouts.find((w) => w.id === tpl.id);
    if (existing) {
      setSelectedId(existing.id);
      setDraft(existing);
    } else {
      const nextList = [...workouts, tpl];
      persistWorkouts(nextList, tpl.id);
      setDraft(tpl);
    }
    setSessionActive(false);
    setCompletedSession(false);
    setStepIndex(0);
    setShuttleLogs([]);
    targetEndMsRef.current = null;
    openStartMsRef.current = null;
    setViewMode('timer');
    showToast(`Loaded "${spec.shortTitle}" into interval timer`);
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
    const avgShuttleSplitSec =
      shuttleLogs.length > 0
        ? Number(
            (
              shuttleLogs.reduce((acc, s) => acc + s.elapsedSeconds, 0) /
              shuttleLogs.length
            ).toFixed(1)
          )
        : undefined;
    const shuttleEntry = {
      id: `run-log-${Date.now()}`,
      category: 'running' as const,
      activityKey: 'shuttle_intervals',
      label: draft.title,
      playerId: connectedPlayer?.id,
      playerName: connectedPlayer?.name,
      playerNumber: connectedPlayer?.number,
      value: summaryText,
      numericValue: avgShuttleSplitSec,
      unit: draft.activityType,
      note: shuttleLogs
        .map((s) => `R${s.round}: ${formatMinSec(s.elapsedSeconds)}`)
        .join(', '),
      recordedAt: Date.now(),
    };

    if (connectedPlayer && hrSamples.length > 0) {
      const nextLogs = upsertPlayerHeartRateSessionLog({
        trainingLogs,
        teamId,
        teamName,
        coachName,
        date: today,
        planId: connectedPlan.id,
        planName: connectedPlan.name,
        workoutTitle: draft.title,
        player: connectedPlayer,
        samples: hrSamples,
        extraEntries: [shuttleEntry],
      });
      onSaveTrainingLogs(nextLogs);
      showToast(
        `Saved splits & HR (${hrSummary.avgBpm ?? '--'} avg / ${hrSummary.maxBpm ?? '--'} peak bpm) to #${connectedPlayer.number} ${connectedPlayer.name}`
      );
      return;
    }

    const existingLogIdx = trainingLogs.findIndex(
      (l) => l.date === today && (l.teamId || 'default') === (teamId || 'default')
    );

    if (existingLogIdx >= 0) {
      const next = [...trainingLogs];
      next[existingLogIdx] = {
        ...next[existingLogIdx],
        entries: [shuttleEntry, ...next[existingLogIdx].entries],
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
          title: `${draft.title} (${connectedPlayer ? `#${connectedPlayer.number} ${connectedPlayer.name}` : teamName || 'Squad'})`,
          planId: connectedPlan.id,
          coachName: coachName || 'Coach',
          sessionNote: `${draft.activityType} · ${draft.rounds}x (${
            draft.workGoalType === 'time' ? formatMinSec(draft.workSeconds) : 'Open'
          } / ${
            draft.recoveryGoalType === 'time' ? formatMinSec(draft.recoverySeconds) : 'Open'
          })`,
          entries: [shuttleEntry],
          createdAt: now,
          updatedAt: now,
        },
        ...trainingLogs,
      ]);
    }
    showToast('Saved running session to Training Logs');
  };

  const handleQuickLogSprint = useCallback(
    ({ seconds, date, player }: { seconds: number; date: string; player: Player | null }) => {
      if (!onSaveTrainingLogs) return;
      const resolvedTeamId = teamId || 'default';
      const now = Date.now();
      const sprintEntry = {
        id: `sprint-log-${now}`,
        category: 'running' as const,
        activityKey: 'sprint_20m',
        label: '20m Sprint',
        playerId: player?.id,
        playerName: player?.name,
        playerNumber: player?.number,
        value: seconds.toFixed(2),
        numericValue: seconds,
        unit: 's',
        note: `Plan: ${connectedPlan.name}`,
        recordedAt: now,
      };

      const existingIdx = trainingLogs.findIndex(
        (l) => l.date === date && (l.teamId || 'default') === resolvedTeamId
      );
      if (existingIdx >= 0) {
        const next = trainingLogs.map((log, i) =>
          i === existingIdx
            ? { ...log, entries: [sprintEntry, ...log.entries], updatedAt: now }
            : log
        );
        onSaveTrainingLogs(next);
      } else {
        onSaveTrainingLogs([
          {
            id: `session-spd-${now}`,
            teamId: resolvedTeamId,
            date,
            title: `${connectedPlan.name}${player ? ` · ${player.name}` : ''}`,
            planId: connectedPlan.id,
            coachName: coachName || 'Coach',
            sessionNote: '20m Sprint Speed Check',
            entries: [sprintEntry],
            createdAt: now,
            updatedAt: now,
          },
          ...trainingLogs,
        ]);
      }
      showToast(
        `Saved ${seconds.toFixed(2)}s 20m sprint${
          player ? ` for #${player.number} ${player.name}` : ''
        }`
      );
    },
    [onSaveTrainingLogs, teamId, connectedPlan.id, connectedPlan.name, coachName, trainingLogs, showToast]
  );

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

  const filteredSpeedDrills = useMemo(
    () =>
      speedCategoryFilter === 'All'
        ? AFL_SPEED_DRILLS
        : AFL_SPEED_DRILLS.filter((d) => d.category === speedCategoryFilter),
    [speedCategoryFilter]
  );

  const selectedSpeedDrill = useMemo(
    () =>
      filteredSpeedDrills.find((d) => d.id === selectedSpeedDrillId) ||
      filteredSpeedDrills[0] ||
      AFL_SPEED_DRILLS[0],
    [filteredSpeedDrills, selectedSpeedDrillId]
  );

  const speedCategories: ('All' | AflSpeedCategory)[] = [
    'All',
    'Acceleration',
    'Top Speed',
    'Change of Direction',
    'Reactive Speed',
    'Elastic Power',
    'Repeat Speed',
  ];

  const defaultDrillIds = useMemo(() => new Set(DEFAULT_DRILLS.map((d) => d.id)), []);

  // Merge team drills + Firestore sharedDrills to power the dynamic chip strip beside Beep Test
  const dynamicChipDrills = useMemo(() => {
    const map = new Map<string, { drill: Drill; inTeamLibrary: boolean }>();
    for (const d of drills) {
      const isCustom = !defaultDrillIds.has(d.id);
      const isRunningRelated =
        Boolean(d.runningConfig) ||
        /(beep|shuttle|running|sprint|conditioning|interval|speed)/i.test(`${d.cat} ${d.title}`);
      if (isCustom || isRunningRelated) {
        map.set(d.id, { drill: d, inTeamLibrary: true });
      }
    }
    for (const sd of sharedDrills) {
      if (!map.has(sd.id)) {
        const isCustom = !defaultDrillIds.has(sd.id);
        const isRunningRelated =
          Boolean(sd.runningConfig) ||
          /(beep|shuttle|running|sprint|conditioning|interval|speed)/i.test(`${sd.cat} ${sd.title}`);
        if (isCustom || isRunningRelated) {
          map.set(sd.id, { drill: sd, inTeamLibrary: false });
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => (b.drill.updatedAt || 0) - (a.drill.updatedAt || 0)
    );
  }, [drills, sharedDrills, defaultDrillIds]);

  const selectedDynamicDrillEntry = useMemo(
    () =>
      dynamicChipDrills.find((item) => item.drill.id === selectedDynamicDrillId) ||
      dynamicChipDrills[0] ||
      null,
    [dynamicChipDrills, selectedDynamicDrillId]
  );

  // Respect incoming deep-link or studio jump to a specific dynamic drill
  useEffect(() => {
    if (!initialDynamicDrillId) return;
    setSelectedDynamicDrillId(initialDynamicDrillId);
    setViewMode('custom_drill');
  }, [initialDynamicDrillId]);

  const handleOpenCreateDrillModal = () => {
    setNewDrillTitle('');
    setNewDrillCat('Conditioning');
    setNewDrillMins(12);
    setNewDrillPlayers('Squad');
    setNewDrillOverview('');
    setNewDrillCoachingNote('');
    setNewDrillInstructions(
      'Setup: Mark cones at target shuttle distance.\nExecution: Maintain consistent tempo through each rep.'
    );
    setNewDrillUseTimer(true);
    setNewDrillWorkSec(45);
    setNewDrillRestSec(30);
    setNewDrillRounds(8);
    setNewDrillDistanceM(100);
    setNewDrillShareDb(true);
    setNewDrillFormError('');
    setShowCreateDrillModal(true);
  };

  const handleCreateDynamicDrill = async () => {
    const cleanTitle = newDrillTitle.trim();
    if (!cleanTitle) {
      setNewDrillFormError('Enter a drill name.');
      return;
    }
    setSavingNewDrill(true);
    setNewDrillFormError('');
    try {
      const id = `run-drill-${Date.now()}`;
      const parsedSteps: [string, string][] = newDrillInstructions
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line, idx) => {
          const colonIdx = line.indexOf(':');
          if (colonIdx > 1 && colonIdx < 28) {
            return [line.slice(0, colonIdx).trim(), line.slice(colonIdx + 1).trim() || line];
          }
          return [`Step ${idx + 1}`, line];
        });

      const created: Drill = {
        id,
        title: cleanTitle,
        cat: newDrillCat.trim() || 'Conditioning',
        mins: Math.max(1, Math.min(120, Number(newDrillMins) || 10)),
        players: newDrillPlayers.trim() || 'Squad',
        overview:
          newDrillOverview.trim() ||
          `${cleanTitle} (${newDrillUseTimer ? `${newDrillRounds}x ${newDrillWorkSec}s/${newDrillRestSec}s` : `${newDrillMins}m`}).`,
        coachingNote: newDrillCoachingNote.trim() || undefined,
        steps:
          parsedSteps.length > 0
            ? parsedSteps
            : [
                ['Setup', `Set markers across ${newDrillDistanceM}m.`],
                ['Execution', 'Execute efforts with clean running form and controlled recovery.'],
              ],
        runningConfig: newDrillUseTimer
          ? {
              activityType: 'HIIT',
              workSeconds: Math.max(5, Number(newDrillWorkSec) || 45),
              recoverySeconds: Math.max(5, Number(newDrillRestSec) || 30),
              rounds: Math.max(1, Math.min(40, Number(newDrillRounds) || 8)),
              distanceMeters: Math.max(5, Number(newDrillDistanceM) || 100),
            }
          : undefined,
        diagram: {
          surface: 'aussie',
          fieldView: 'centre_square',
          dimensions: {
            lengthM: Math.max(15, Math.min(160, Number(newDrillDistanceM) || 40)),
            widthM: 25,
            fieldView: 'centre_square',
            showDimensionLines: true,
          },
          players: [
            { label: 'A', x: 250, y: 280 },
            { label: 'B', x: 650, y: 280 },
          ],
          arrows: [{ path: 'M 250 280 L 650 280', color: '#10B981' }],
          ballPositions: [{ x: 250, y: 280 }],
        },
        authorUid,
        authorName: coachName || 'Coach',
        teamId,
        teamName,
        visibility: newDrillShareDb ? 'shared' : 'team',
        updatedAt: Date.now(),
      };

      const saved = await saveDrillToSharedDatabase(created, {
        authorUid,
        authorName: coachName,
        teamId,
        teamName,
      });

      if (onUpdateDrills) {
        onUpdateDrills([...drills, saved]);
      }

      if (saved.runningConfig) {
        const tpl: RunningWorkoutTemplate = {
          id: saved.id,
          title: saved.title,
          activityType: saved.runningConfig.activityType,
          warmup: 'open',
          workGoalType: 'time',
          workSeconds: saved.runningConfig.workSeconds,
          workLabel: saved.runningConfig.distanceMeters
            ? `${saved.runningConfig.distanceMeters}m Shuttle`
            : 'Work Effort',
          recoveryGoalType: 'time',
          recoverySeconds: saved.runningConfig.recoverySeconds,
          recoveryLabel: 'Recovery',
          rounds: saved.runningConfig.rounds,
          cooldown: 'open',
          notes: saved.overview,
          isDefault: false,
          updatedAt: Date.now(),
        };
        persistWorkouts([tpl, ...workouts.filter((w) => w.id !== tpl.id)], tpl.id);
      }

      setSelectedDynamicDrillId(saved.id);
      setViewMode('custom_drill');
      setShowCreateDrillModal(false);
      showToast(
        newDrillShareDb
          ? `Created "${saved.title}" & saved to Shared Drills DB`
          : `Created "${saved.title}" in team library`
      );
    } finally {
      setSavingNewDrill(false);
    }
  };

  const handleLoadDrillIntoIntervalTimer = (drill: Drill) => {
    if (isRunning) {
      showToast('Pause the active timer before loading another drill');
      return;
    }
    const cfg = drill.runningConfig;
    const tpl: RunningWorkoutTemplate = {
      id: `drill-tpl-${drill.id}`,
      title: drill.title,
      activityType: cfg?.activityType || 'HIIT',
      warmup: cfg?.warmupSeconds ? 'time' : 'open',
      warmupSeconds: cfg?.warmupSeconds,
      workGoalType: 'time',
      workSeconds: cfg?.workSeconds || 45,
      workLabel: cfg?.distanceMeters ? `${cfg.distanceMeters}m Effort` : 'Effort',
      recoveryGoalType: 'time',
      recoverySeconds: cfg?.recoverySeconds || 30,
      recoveryLabel: 'Rest',
      rounds: cfg?.rounds || 8,
      cooldown: cfg?.cooldownSeconds ? 'time' : 'open',
      cooldownSeconds: cfg?.cooldownSeconds,
      notes: drill.overview,
      isDefault: false,
      updatedAt: Date.now(),
    };
    const nextList = [tpl, ...workouts.filter((w) => w.id !== tpl.id)];
    persistWorkouts(nextList, tpl.id);
    setDraft(tpl);
    setSessionActive(false);
    setCompletedSession(false);
    setStepIndex(0);
    setShuttleLogs([]);
    targetEndMsRef.current = null;
    openStartMsRef.current = null;
    setViewMode('timer');
    showToast(`Loaded "${drill.title}" into interval timer`);
  };

  const handleCopyShareLink = async (drill: Drill) => {
    try {
      const saved = await saveDrillToSharedDatabase(
        { ...drill, visibility: 'shared' },
        { authorUid, authorName: coachName, teamId, teamName }
      );
      if (onUpdateDrills && drills.some((d) => d.id === saved.id)) {
        onUpdateDrills(drills.map((d) => (d.id === saved.id ? { ...d, visibility: 'shared' } : d)));
      }
      await navigator.clipboard.writeText(buildSharedDrillUrl(saved.id));
      setCopiedShareId(saved.id);
      window.setTimeout(() => setCopiedShareId((cur) => (cur === saved.id ? null : cur)), 2400);
      showToast(`Share link copied for "${saved.title}"`);
    } catch {
      showToast('Could not copy share link in this browser');
    }
  };

  const handleImportSharedDrill = async (drill: Drill) => {
    if (!onUpdateDrills) return;
    if (drills.some((d) => d.id === drill.id)) {
      showToast(`"${drill.title}" is already in your team drills`);
      return;
    }
    onUpdateDrills([...drills, drill]);
    showToast(`Added "${drill.title}" to your team drills`);
  };

  const handleToggleDrillVisibility = async (drill: Drill) => {
    const nextVis: 'shared' | 'team' = drill.visibility === 'shared' ? 'team' : 'shared';
    const nextDrill: Drill = { ...drill, visibility: nextVis, updatedAt: Date.now() };
    await saveDrillToSharedDatabase(nextDrill, {
      authorUid,
      authorName: coachName,
      teamId,
      teamName,
    });
    if (onUpdateDrills && drills.some((d) => d.id === drill.id)) {
      onUpdateDrills(drills.map((d) => (d.id === drill.id ? nextDrill : d)));
    }
    showToast(
      nextVis === 'shared'
        ? `"${drill.title}" is now public in Shared Drills DB`
        : `"${drill.title}" set to Team Only`
    );
  };

  const handleDeleteCustomChipDrill = async (drill: Drill) => {
    if (defaultDrillIds.has(drill.id)) {
      showToast('Built-in AFL drills cannot be deleted');
      return;
    }
    if (onUpdateDrills) {
      onUpdateDrills(drills.filter((d) => d.id !== drill.id));
    }
    await deleteDrillFromSharedDatabase(drill.id);
    setSelectedDynamicDrillId(null);
    setViewMode('speed_drills');
    showToast(`Deleted "${drill.title}"`);
  };

  const handleSyncAllDrillsToSharedDb = async () => {
    setSyncingSharedDb(true);
    try {
      const { syncedCount } = await syncDrillsCatalogToSharedDatabase(drills, {
        authorUid,
        authorName: coachName,
        teamId,
        teamName,
      });
      showToast(`Synced ${syncedCount} drills to Shared Drills Database`);
    } finally {
      setSyncingSharedDb(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Dynamic Mode Bar: Speed Drills, Watch Timer, Beep Test, + Custom/Shared Drill Chips */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setViewMode('speed_drills')}
              className={`px-3.5 min-h-[40px] rounded-lg text-xs font-extrabold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === 'speed_drills'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>AFL Speed &amp; Explosive Drills (10)</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('timer')}
              className={`px-3.5 min-h-[40px] rounded-lg text-xs font-extrabold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === 'timer'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <Watch className="w-3.5 h-3.5" />
              <span>Watch Interval Timer ({workouts.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('beep_test')}
              className={`px-3.5 min-h-[40px] rounded-lg text-xs font-extrabold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === 'beep_test'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Beep Test (20m)</span>
            </button>

            {/* Dynamic Chips for Created & Shared Database Drills */}
            {dynamicChipDrills.map(({ drill, inTeamLibrary }) => {
              const isSelected =
                viewMode === 'custom_drill' && selectedDynamicDrillEntry?.drill.id === drill.id;
              return (
                <button
                  key={drill.id}
                  type="button"
                  onClick={() => {
                    setSelectedDynamicDrillId(drill.id);
                    setViewMode('custom_drill');
                  }}
                  title={
                    inTeamLibrary
                      ? `${drill.title} (${drill.cat})`
                      : `${drill.title} · Shared in Club DB`
                  }
                  className={`px-3.5 min-h-[40px] rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white/80 text-slate-800 hover:bg-white'
                  }`}
                >
                  {drill.visibility === 'shared' ? (
                    <Globe
                      className={`w-3.5 h-3.5 ${isSelected ? 'text-emerald-400' : 'text-emerald-600'}`}
                    />
                  ) : (
                    <Footprints className="w-3.5 h-3.5" />
                  )}
                  <span className="max-w-[170px] truncate">{drill.title}</span>
                  {!inTeamLibrary && (
                    <span className="text-[10px] font-bold opacity-75">DB</span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={handleOpenCreateDrillModal}
              className="px-3.5 min-h-[40px] rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 bg-emerald-600 hover:bg-emerald-500 text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Drill</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              disabled={syncingSharedDb}
              onClick={() => void handleSyncAllDrillsToSharedDb()}
              className="px-3 min-h-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              title="Publish all team drills to Firestore Shared Drills Database"
            >
              <Database className={`w-3.5 h-3.5 text-emerald-700 ${syncingSharedDb ? 'animate-pulse' : ''}`} />
              <span>
                {syncingSharedDb
                  ? 'Syncing DB...'
                  : `Shared DB (${sharedDrills.length || drills.length})`}
              </span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 text-xs text-slate-600 font-medium">
          {savedNotice ? (
            <span className="font-bold text-emerald-700">{savedNotice}</span>
          ) : (
            <span>
              {viewMode === 'speed_drills'
                ? 'Animated 10-drill sprint & explosive work catalog · 1-click load to Watch timer'
                : viewMode === 'beep_test'
                  ? '20m Multi-Stage Fitness Test with audible shuttle beeps, voice levels & setup guide'
                  : viewMode === 'custom_drill'
                    ? 'Custom & shared database drill · load into Watch interval timer or share link with coaches'
                    : 'Live time-capped shuttle runner synced to Apple Watch'}
            </span>
          )}
        </div>
      </div>

      {/* Player-to-Plan Connection & Live Heart Rate Telemetry Panel */}
      <section className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Connect Player</span>
              </label>
              <select
                value={connectedPlayerId}
                onChange={(e) => setConnectedPlayerId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                <option value="">No player connected (Team general)</option>
                {sortedPlayers.map((p) => (
                  <option key={p.id} value={p.id}>
                    #{p.number || '-'} {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-slate-700" />
                <span>Sync Plan &amp; Watch Timers</span>
              </label>
              <select
                value={connectedPlan.id}
                onChange={(e) => setConnectedPlanId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {availablePlans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0 lg:pt-5">
            <button
              type="button"
              onClick={() => void syncConnectedPlanToWatch(true)}
              className="min-h-[42px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <Watch className="w-3.5 h-3.5 text-emerald-400" />
              <span>Sync Plan &amp; Timers to Watch</span>
            </button>

            {bleSupported && (
              <button
                type="button"
                disabled={bleConnecting}
                onClick={() => void handleToggleBleMonitor()}
                className={`min-h-[42px] px-3.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  bleDeviceName
                    ? 'bg-rose-600 text-white hover:bg-rose-500'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                }`}
              >
                <Bluetooth className="w-3.5 h-3.5" />
                <span>
                  {bleConnecting
                    ? 'Pairing...'
                    : bleDeviceName
                    ? `${bleDeviceName} Live`
                    : 'Pair HR Strap'}
                </span>
              </button>
            )}

            {lockScreenSupported && (
              <button
                type="button"
                disabled={syncingPendingWatch}
                onClick={() => void drainPendingWatchSessions(true)}
                className="min-h-[42px] px-3.5 rounded-xl bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 text-cyan-800 text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingPendingWatch ? 'animate-spin' : ''}`} />
                <span>{syncingPendingWatch ? 'Checking Watch...' : 'Sync Offline Watch'}</span>
              </button>
            )}

            {healthKitAvailable && (
              <button
                type="button"
                disabled={importingHealthKit}
                onClick={() => void handlePullHealthKitHeartRate()}
                className="min-h-[42px] px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${importingHealthKit ? 'animate-spin' : ''}`} />
                <span>{importingHealthKit ? 'Pulling Watch HR...' : 'Pull Apple Health HR'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Crimson Heart Rate Readout + Quick Manual Check + Commit Action */}
        <div className="rounded-2xl bg-slate-950 text-white p-4 grid grid-cols-1 xl:grid-cols-12 gap-4 items-center">
          <div className="xl:col-span-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center shrink-0">
              <HeartPulse className="w-6 h-6 text-rose-400" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-400 flex items-center gap-1.5 flex-wrap">
                <span>
                  {connectedPlayer
                    ? `#${connectedPlayer.number} ${connectedPlayer.name}`
                    : 'No athlete connected'}
                </span>
                {currentHrZone && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-rose-300 font-bold">{currentHrZone.label}</span>
                  </>
                )}
              </div>
              <div className="flex items-baseline gap-3 mt-0.5 flex-wrap">
                <span className="font-mono tabular-nums text-3xl font-black text-rose-400">
                  {hrSummary.currentBpm !== null ? `${hrSummary.currentBpm}` : '--'}
                </span>
                <span className="text-xs font-bold text-rose-300">BPM</span>
                <span className="font-mono tabular-nums text-xs text-slate-300">
                  Avg {hrSummary.avgBpm ?? '--'} · Peak {hrSummary.maxBpm ?? '--'}
                  {hrSummary.workAvgBpm !== null ? ` · Work ${hrSummary.workAvgBpm}` : ''}
                  {hrSummary.restAvgBpm !== null ? ` / Rest ${hrSummary.restAvgBpm}` : ''}
                </span>
              </div>
            </div>
          </div>

          <div className="xl:col-span-7 flex flex-wrap items-center justify-start xl:justify-end gap-2">
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={35}
                max={240}
                value={manualBpmInput}
                onChange={(e) => setManualBpmInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddManualBpm();
                  }
                }}
                placeholder="BPM (e.g. 168)"
                className="w-32 min-h-[40px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono tabular-nums font-bold text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-400"
              />
              <button
                type="button"
                onClick={handleAddManualBpm}
                className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Log BPM
              </button>
            </div>

            {onSaveTrainingLogs && (
              <button
                type="button"
                disabled={!connectedPlayer || hrSamples.length === 0}
                onClick={() => commitHeartRateToPlayerSession(hrSamples, true)}
                className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {connectedPlayer
                    ? `Save ${hrSamples.length} HR to #${connectedPlayer.number} ${connectedPlayer.name}`
                    : 'Connect Player to Save HR'}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            {watchSyncedAt
              ? `Synced "${connectedPlan.name}" timers${
                  connectedPlayer ? ` for #${connectedPlayer.number} ${connectedPlayer.name}` : ''
                } · Watch runs standalone without iPhone and auto-syncs saved HR workouts when back in range${
                  pendingWatchSyncedCount > 0 ? ` (${pendingWatchSyncedCount} synced)` : ''
                }`
              : 'Connect a player above so Watch saves timers & offline heart rates directly against their session'}
          </span>
          <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={hrAutoSaveEnabled}
              onChange={(e) => setHrAutoSaveEnabled(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Auto-record HR on Watch / offline sync</span>
          </label>
        </div>
      </section>

      {viewMode === 'custom_drill' && selectedDynamicDrillEntry ? (
        <section className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-5">
          {(() => {
            const activeCustom = selectedDynamicDrillEntry.drill;
            const inTeam = selectedDynamicDrillEntry.inTeamLibrary;
            const isSharedPublic = activeCustom.visibility !== 'team';
            const isDefaultBuiltIn = defaultDrillIds.has(activeCustom.id);
            return (
              <>
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 flex-wrap">
                      <span className="uppercase tracking-wider font-extrabold text-emerald-700">
                        {activeCustom.cat}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{activeCustom.mins}m</span>
                      <span aria-hidden="true">·</span>
                      <span>{activeCustom.players}</span>
                      {activeCustom.authorName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            By {activeCustom.authorName}
                            {activeCustom.teamName ? ` (${activeCustom.teamName})` : ''}
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                      {activeCustom.title}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <button
                      type="button"
                      onClick={() => handleLoadDrillIntoIntervalTimer(activeCustom)}
                      className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Load Into Timer</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyShareLink(activeCustom)}
                      className="min-h-[42px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                    >
                      {copiedShareId === activeCustom.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Share2 className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedShareId === activeCustom.id ? 'Link Copied' : 'Share Link'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleToggleDrillVisibility(activeCustom)}
                      className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                        isSharedPublic
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {isSharedPublic ? (
                        <Globe className="w-3.5 h-3.5" />
                      ) : (
                        <Lock className="w-3.5 h-3.5" />
                      )}
                      <span>{isSharedPublic ? 'Shared in DB' : 'Team Only'}</span>
                    </button>

                    {!inTeam && onUpdateDrills && (
                      <button
                        type="button"
                        onClick={() => void handleImportSharedDrill(activeCustom)}
                        className="min-h-[42px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Add to Team</span>
                      </button>
                    )}

                    {inTeam && onOpenDrillInStudio && (
                      <button
                        type="button"
                        onClick={() => onOpenDrillInStudio(activeCustom.id)}
                        className="min-h-[42px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open in Studio</span>
                      </button>
                    )}

                    {!isDefaultBuiltIn && inTeam && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteCustomChipDrill(activeCustom)}
                        title="Delete Custom Drill"
                        className="w-10 h-10 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-500 flex items-center justify-center transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed">{activeCustom.overview}</p>

                {activeCustom.runningConfig && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                      <div className="text-xs text-slate-500 font-semibold">Work Effort</div>
                      <div className="font-mono tabular-nums text-sm font-extrabold text-emerald-700 mt-0.5">
                        {formatMinSec(activeCustom.runningConfig.workSeconds)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                      <div className="text-xs text-slate-500 font-semibold">Recovery</div>
                      <div className="font-mono tabular-nums text-sm font-extrabold text-amber-700 mt-0.5">
                        {formatMinSec(activeCustom.runningConfig.recoverySeconds)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                      <div className="text-xs text-slate-500 font-semibold">Rounds</div>
                      <div className="font-mono tabular-nums text-sm font-extrabold text-slate-900 mt-0.5">
                        {activeCustom.runningConfig.rounds} rounds
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                      <div className="text-xs text-slate-500 font-semibold">Distance</div>
                      <div className="font-mono tabular-nums text-sm font-extrabold text-slate-900 mt-0.5">
                        {activeCustom.runningConfig.distanceMeters
                          ? `${activeCustom.runningConfig.distanceMeters}m`
                          : activeCustom.runningConfig.activityType}
                      </div>
                    </div>
                  </div>
                )}

                {activeCustom.steps && activeCustom.steps.length > 0 && (
                  <div className="border-t border-slate-100 pt-4 space-y-2.5">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                      Setup &amp; Instructions
                    </h3>
                    <ol className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                      {activeCustom.steps.map(([stepTitle, stepBody], idx) => (
                        <li key={idx} className="px-4 py-3 text-xs leading-relaxed bg-white">
                          <span className="font-mono tabular-nums font-extrabold text-slate-400 mr-2">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          <span className="font-extrabold text-slate-900">{stepTitle}:</span>{' '}
                          <span className="text-slate-700">{stepBody}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {activeCustom.coachingNote && (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-700">
                    <span className="font-extrabold text-slate-900">Coach Note:</span>{' '}
                    {activeCustom.coachingNote}
                  </div>
                )}
              </>
            );
          })()}
        </section>
      ) : viewMode === 'beep_test' ? (
        <BeepTestRunner
          players={players}
          connectedPlayer={connectedPlayer}
          teamId={teamId}
          teamName={teamName}
          coachName={coachName}
          planId={connectedPlan.id}
          planName={connectedPlan.name}
          trainingLogs={trainingLogs}
          onSaveTrainingLogs={onSaveTrainingLogs}
          onNotify={showToast}
        />
      ) : viewMode === 'speed_drills' ? (
        <div className="space-y-5">
          {/* Category Filter Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {speedCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSpeedCategoryFilter(cat)}
                className={`px-3.5 min-h-[40px] rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  speedCategoryFilter === cat
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {cat === 'All' ? 'All 10 Drills' : cat}
              </button>
            ))}
          </div>

          {/* 12-Column Master-Detail Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 5 Cols: Numbered 10-Drill Index */}
            <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
              {filteredSpeedDrills.map((spec) => {
                const isSelected = spec.id === selectedSpeedDrill.id;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    onClick={() => setSelectedSpeedDrillId(spec.id)}
                    className={`w-full text-left px-4 py-3.5 flex items-start justify-between gap-3 transition cursor-pointer ${
                      isSelected ? 'bg-slate-900 text-white' : 'hover:bg-slate-50 text-slate-900'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`font-mono tabular-nums text-xs font-extrabold pt-0.5 shrink-0 ${
                          isSelected ? 'text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        {String(spec.number).padStart(2, '0')}.
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold leading-snug truncate">
                          {spec.title}
                        </div>
                        <div
                          className={`text-xs mt-1 font-mono tabular-nums flex items-center gap-1.5 flex-wrap ${
                            isSelected ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          <span>{spec.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{spec.distanceLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {spec.workout.rounds}x {spec.workout.workSeconds}s/{spec.workout.recoverySeconds}s
                          </span>
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      className={`w-4 h-4 shrink-0 mt-1 ${
                        isSelected ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Right 7 Cols: Live Interactive Animation Stage & Coaching Breakdown */}
            <div className="lg:col-span-7 space-y-5">
              <SpeedDrillAnimation drill={selectedSpeedDrill} />

              <section className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs font-semibold text-slate-500 flex items-center gap-2 flex-wrap">
                      <span>Drill {String(selectedSpeedDrill.number).padStart(2, '0')} of 10</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedSpeedDrill.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedSpeedDrill.players}</span>
                    </div>
                    <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                      {selectedSpeedDrill.title}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleLoadSpeedDrillIntoTimer(selectedSpeedDrill, false)}
                      className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Load Into Timer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoadSpeedDrillIntoTimer(selectedSpeedDrill, true)}
                      className="min-h-[42px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Workout</span>
                    </button>
                  </div>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed">
                  {selectedSpeedDrill.overview}
                </p>

                {/* Tabular Key Prescription Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                    <div className="text-xs text-slate-500 font-semibold">Distance</div>
                    <div className="font-mono tabular-nums text-sm font-extrabold text-slate-900 mt-0.5">
                      {selectedSpeedDrill.distanceLabel}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                    <div className="text-xs text-slate-500 font-semibold">Work Effort</div>
                    <div className="font-mono tabular-nums text-sm font-extrabold text-emerald-700 mt-0.5">
                      {selectedSpeedDrill.workout.workSeconds}s Cap
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                    <div className="text-xs text-slate-500 font-semibold">Recovery</div>
                    <div className="font-mono tabular-nums text-sm font-extrabold text-amber-700 mt-0.5">
                      {selectedSpeedDrill.workout.recoverySeconds}s
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                    <div className="text-xs text-slate-500 font-semibold">Volume</div>
                    <div className="font-mono tabular-nums text-sm font-extrabold text-slate-900 mt-0.5">
                      {selectedSpeedDrill.workout.rounds} rounds
                    </div>
                  </div>
                </div>

                {/* Coaching Cue + Key Mechanics + Equipment */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div className="space-y-2">
                    <div className="text-xs font-extrabold text-slate-900">Key Mechanics &amp; Focus</div>
                    <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                      {selectedSpeedDrill.focusPoints.map((pt) => (
                        <li key={pt} className="flex items-start gap-2">
                          <span className="text-emerald-600 font-bold shrink-0">·</span>
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1">
                      <div className="text-xs font-extrabold text-slate-900">Coach Cue</div>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {selectedSpeedDrill.coachingNote}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <div className="text-xs font-extrabold text-slate-900">Equipment</div>
                      <p className="text-xs text-slate-600">
                        {selectedSpeedDrill.equipment.join(' · ')}
                      </p>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      ) : (
        <>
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
        </>
      )}

      {/* Week-on-Week Heart Rate & Speed Progress Graphs */}
      <WeeklyProgressCharts
        trainingLogs={trainingLogs}
        connectedPlayer={connectedPlayer}
        teamName={teamName}
        onQuickLogSprint={onSaveTrainingLogs ? handleQuickLogSprint : undefined}
      />

      {/* Connected Player Recorded Heart Rate History */}
      {connectedPlayer && (
        <section className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                Recorded Heart Rates · #{connectedPlayer.number} {connectedPlayer.name}
              </h3>
              <p className="text-xs text-slate-600">
                All heart rate summaries logged from Apple Watch, Bluetooth straps, or manual checks against this player&apos;s training sessions.
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs font-bold text-rose-700">
              {connectedPlayerHrHistory.length} saved session{connectedPlayerHrHistory.length === 1 ? '' : 's'}
            </span>
          </div>

          {connectedPlayerHrHistory.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-4 text-xs text-slate-600">
              No heart rate readings recorded yet for #{connectedPlayer.number} {connectedPlayer.name}. Run a drill on Apple Watch or log BPM above to attach readings to this player&apos;s training session.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border-t border-slate-100">
              {connectedPlayerHrHistory.map((item) => (
                <div
                  key={item.entryId}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-extrabold text-slate-900 truncate">{item.label}</div>
                    <div className="text-slate-500 mt-0.5">
                      {item.date} · {item.planTitle}
                      {item.note ? ` · ${item.note}` : ''}
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-sm font-black text-rose-600 shrink-0">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Create Running / Conditioning / Beep Drill Modal (adds dynamic chip + saves to Shared DB) */}
      {showCreateDrillModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">Create Running or Field Drill</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Appears immediately as a chip next to Beep Test (20m) and saves to the Shared Drills Database.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateDrillModal(false)}
                className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {newDrillFormError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                {newDrillFormError}
              </div>
            )}

            <div className="space-y-3.5">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Drill Name *</label>
                <input
                  type="text"
                  value={newDrillTitle}
                  onChange={(e) => setNewDrillTitle(e.target.value)}
                  placeholder="e.g. Yo-Yo IR1 Shuttle or 150m Repeat Sprints"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Category</label>
                  <select
                    value={newDrillCat}
                    onChange={(e) => setNewDrillCat(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900"
                  >
                    <option value="Conditioning">Conditioning</option>
                    <option value="Beep Test">Beep Test</option>
                    <option value="Speed">Speed</option>
                    <option value="Running">Running</option>
                    <option value="Agility">Agility</option>
                    <option value="Match Play">Match Play</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Duration (mins)</label>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={newDrillMins}
                    onChange={(e) => setNewDrillMins(parseInt(e.target.value, 10) || 10)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono tabular-nums font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Squad / Setup</label>
                  <input
                    type="text"
                    value={newDrillPlayers}
                    onChange={(e) => setNewDrillPlayers(e.target.value)}
                    placeholder="Squad / Pairs"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900"
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-3">
                <label className="inline-flex items-center gap-2 text-xs font-extrabold text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newDrillUseTimer}
                    onChange={(e) => setNewDrillUseTimer(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Include Interval Timer Preset (syncs with Watch Interval Timer)</span>
                </label>

                {newDrillUseTimer && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">Work (sec)</label>
                      <input
                        type="number"
                        min={5}
                        max={600}
                        value={newDrillWorkSec}
                        onChange={(e) => setNewDrillWorkSec(parseInt(e.target.value, 10) || 45)}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-mono tabular-nums font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">Rest (sec)</label>
                      <input
                        type="number"
                        min={5}
                        max={300}
                        value={newDrillRestSec}
                        onChange={(e) => setNewDrillRestSec(parseInt(e.target.value, 10) || 30)}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-mono tabular-nums font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">Rounds</label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={newDrillRounds}
                        onChange={(e) => setNewDrillRounds(parseInt(e.target.value, 10) || 8)}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-mono tabular-nums font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">Distance (m)</label>
                      <input
                        type="number"
                        min={5}
                        max={2000}
                        value={newDrillDistanceM}
                        onChange={(e) => setNewDrillDistanceM(parseInt(e.target.value, 10) || 100)}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-mono tabular-nums font-bold text-slate-900"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Overview</label>
                <textarea
                  rows={2}
                  value={newDrillOverview}
                  onChange={(e) => setNewDrillOverview(e.target.value)}
                  placeholder="Describe purpose, pacing targets, and group rotation..."
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Setup &amp; Instructions (one step per line)
                </label>
                <textarea
                  rows={3}
                  value={newDrillInstructions}
                  onChange={(e) => setNewDrillInstructions(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900"
                />
              </div>

              <label className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 cursor-pointer">
                <div>
                  <div className="text-xs font-extrabold text-emerald-950">
                    Save &amp; Share in Drills Database
                  </div>
                  <div className="text-[11px] text-emerald-800">
                    Makes this drill available across coaches and shareable via link.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={newDrillShareDb}
                  onChange={(e) => setNewDrillShareDb(e.target.checked)}
                  className="rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowCreateDrillModal(false)}
                className="min-h-[40px] px-4 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingNewDrill}
                onClick={() => void handleCreateDynamicDrill()}
                className="min-h-[40px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{savingNewDrill ? 'Saving...' : 'Create Drill & Add Chip'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
