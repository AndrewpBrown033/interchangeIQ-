import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Drill } from '../types';
import { AFL_SPEED_DRILLS } from '../data/aflSpeedDrills';

export type LockScreenTimerCommand =
  | 'pause'
  | 'play'
  | 'toggle'
  | 'end'
  | 'nextDrill'
  | 'prevDrill'
  | 'selectDrill';

export interface LockScreenTimerCommandEvent {
  command: LockScreenTimerCommand;
  drillId?: string;
  title?: string;
  durationSeconds?: number;
}

export interface LockScreenTimerPayload {
  title: string;
  subtitle?: string;
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
  drillId?: string;
  rotationIndex?: number;
  rotationCount?: number;
  playerId?: string;
  playerName?: string;
  playerNumber?: string;
  planId?: string;
  planName?: string;
}

export interface WatchSyncContextOptions {
  planId?: string;
  playerId?: string;
  playerName?: string;
  playerNumber?: string;
}

export interface WatchHeartRateSamplePoint {
  bpm: number;
  timestampMs: number;
  drillId?: string;
  drillTitle?: string;
  phase?: 'work' | 'rest' | 'drill' | 'alert';
  round?: number;
}

export interface WatchHeartRateEvent {
  eventType: 'heartRateSample' | 'heartRateSessionSummary';
  sessionId?: string;
  startedAtMs?: number;
  endedAtMs?: number;
  syncedAtMs?: number;
  offlineRecorded?: boolean;
  bpm?: number;
  avgBpm?: number;
  maxBpm?: number;
  minBpm?: number;
  sampleCount?: number;
  drillId?: string;
  drillTitle?: string;
  phase?: 'work' | 'rest' | 'drill' | 'alert';
  round?: number;
  playerId?: string;
  playerName?: string;
  playerNumber?: string;
  planId?: string;
  planName?: string;
  timestampMs?: number;
  samples?: WatchHeartRateSamplePoint[];
}

export interface WatchDrillRotationItem {
  id: string;
  title: string;
  category: string;
  durationSeconds: number;
  kind: 'drill' | 'timer' | 'shuttle';
  subtitle?: string;
  workSeconds?: number;
  recoverySeconds?: number;
  rounds?: number;
  number?: number;
}

interface LiveTimerNativePlugin {
  startTimer(options: LockScreenTimerPayload): Promise<{ started: boolean }>;
  updateTimer(options: LockScreenTimerPayload): Promise<{ updated: boolean }>;
  stopTimer(): Promise<{ stopped: boolean }>;
  syncWatchCatalog?(options: {
    planName: string;
    planId?: string;
    playerId?: string;
    playerName?: string;
    playerNumber?: string;
    drills: WatchDrillRotationItem[];
  }): Promise<{ synced: boolean }>;
  getPendingWatchHeartRates?(): Promise<{ sessions?: WatchHeartRateEvent[] }>;
  acknowledgePendingWatchHeartRates?(options: { sessionIds: string[] }): Promise<{ remaining?: number }>;
  addListener(
    eventName: 'timerCommand',
    listenerFunc: (data: {
      command?: string;
      drillId?: string;
      title?: string;
      durationSeconds?: number;
    }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'heartRateSample',
    listenerFunc: (data: WatchHeartRateEvent) => void
  ): Promise<PluginListenerHandle>;
}

const LiveTimerNative = registerPlugin<LiveTimerNativePlugin>('LiveTimer');

export function isLockScreenTimerSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
}

export function computeTargetEndTimeMs(remainingSeconds: number, nowMs = Date.now()): number {
  const safeRemaining = Math.max(0, Math.round(remainingSeconds));
  return nowMs + safeRemaining * 1000;
}

export function computeRemainingSecondsFromTarget(targetEndTimeMs: number, nowMs = Date.now()): number {
  if (!Number.isFinite(targetEndTimeMs)) return 0;
  return Math.max(0, Math.ceil((targetEndTimeMs - nowMs) / 1000));
}

export function formatCountdownClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatLockScreenSubtitle(running: boolean, contextLabel?: string): string {
  const cleanContext = (contextLabel || '').trim();
  const stateLabel = running ? 'Running' : 'Paused';
  return cleanContext ? `${cleanContext} · ${stateLabel}` : stateLabel;
}

export function buildWatchDrillRotationQueue(
  drills: Drill[],
  options?: { alertTimerSeconds?: number; alertTimerTitle?: string }
): WatchDrillRotationItem[] {
  const speedById = new Map(AFL_SPEED_DRILLS.map((s) => [s.id, s]));

  const items: WatchDrillRotationItem[] = drills
    .filter((d) => d && d.id && d.title)
    .map((d) => {
      const speedSpec = speedById.get(d.id);
      if (speedSpec) {
        return {
          id: d.id,
          title: `${speedSpec.number}. ${speedSpec.shortTitle}`,
          category: speedSpec.category,
          durationSeconds: speedSpec.workout.workSeconds,
          workSeconds: speedSpec.workout.workSeconds,
          recoverySeconds: speedSpec.workout.recoverySeconds,
          rounds: speedSpec.workout.rounds,
          number: speedSpec.number,
          kind: 'shuttle' as const,
          subtitle: `${speedSpec.workout.workSeconds}s Work / ${speedSpec.workout.recoverySeconds}s Rest · ${speedSpec.workout.rounds}x`,
        };
      }
      return {
        id: d.id,
        title: d.title,
        category: d.cat || 'Drill',
        durationSeconds: Math.max(30, Math.round((d.mins || 10) * 60)),
        kind: 'drill' as const,
        subtitle: d.players || d.cat || 'Field Drill',
      };
    });

  const alertSec = Math.max(10, Math.round(options?.alertTimerSeconds ?? 300));
  items.push({
    id: 'watch-alert-timer',
    title: (options?.alertTimerTitle || 'Alert Timer Drill').trim() || 'Alert Timer Drill',
    category: 'Timer',
    durationSeconds: alertSec,
    kind: 'timer',
    subtitle: 'Alert at end of block',
  });

  return items;
}

export function buildWatchSpeedDrillsQueue(
  options?: { alertTimerSeconds?: number; alertTimerTitle?: string }
): WatchDrillRotationItem[] {
  const speedItems: WatchDrillRotationItem[] = AFL_SPEED_DRILLS.map((spec) => ({
    id: spec.id,
    title: `${spec.number}. ${spec.shortTitle}`,
    category: spec.category,
    durationSeconds: spec.workout.workSeconds,
    workSeconds: spec.workout.workSeconds,
    recoverySeconds: spec.workout.recoverySeconds,
    rounds: spec.workout.rounds,
    number: spec.number,
    kind: 'shuttle',
    subtitle: `${spec.workout.workSeconds}s Work / ${spec.workout.recoverySeconds}s Rest · ${spec.workout.rounds}x`,
  }));

  const alertSec = Math.max(10, Math.round(options?.alertTimerSeconds ?? 300));
  speedItems.push({
    id: 'watch-alert-timer',
    title: (options?.alertTimerTitle || 'Alert Timer Drill').trim() || 'Alert Timer Drill',
    category: 'Timer',
    durationSeconds: alertSec,
    kind: 'timer',
    subtitle: 'Alert at end of block',
  });

  return speedItems;
}

export async function syncWatchDrillRotation(
  drills: WatchDrillRotationItem[],
  planName = 'Session Rotation',
  context?: WatchSyncContextOptions
): Promise<boolean> {
  if (!isLockScreenTimerSupported() || typeof LiveTimerNative.syncWatchCatalog !== 'function') {
    return false;
  }
  try {
    await LiveTimerNative.syncWatchCatalog({
      planName: planName.trim() || 'Session Rotation',
      ...(context?.planId ? { planId: context.planId } : {}),
      ...(context?.playerId ? { playerId: context.playerId } : {}),
      ...(context?.playerName ? { playerName: context.playerName } : {}),
      ...(context?.playerNumber ? { playerNumber: context.playerNumber } : {}),
      drills: drills.slice(0, 30).map((d) => ({
        id: String(d.id),
        title: String(d.title),
        category: String(d.category || 'Drill'),
        durationSeconds: Math.max(5, Math.round(d.durationSeconds || 60)),
        kind: d.kind || 'drill',
        subtitle: d.subtitle ? String(d.subtitle) : '',
        ...(typeof d.workSeconds === 'number' ? { workSeconds: Math.max(5, Math.round(d.workSeconds)) } : {}),
        ...(typeof d.recoverySeconds === 'number'
          ? { recoverySeconds: Math.max(0, Math.round(d.recoverySeconds)) }
          : {}),
        ...(typeof d.rounds === 'number' ? { rounds: Math.max(1, Math.round(d.rounds)) } : {}),
        ...(typeof d.number === 'number' ? { number: d.number } : {}),
      })),
    });
    return true;
  } catch {
    return false;
  }
}

export async function startLockScreenTimer(payload: LockScreenTimerPayload): Promise<boolean> {
  if (!isLockScreenTimerSupported()) return false;
  try {
    await LiveTimerNative.startTimer({
      ...payload,
      totalSeconds: Math.max(1, Math.round(payload.totalSeconds)),
      remainingSeconds: Math.max(0, Math.round(payload.remainingSeconds)),
    });
    return true;
  } catch {
    return false;
  }
}

export async function updateLockScreenTimer(payload: LockScreenTimerPayload): Promise<boolean> {
  if (!isLockScreenTimerSupported()) return false;
  try {
    await LiveTimerNative.updateTimer({
      ...payload,
      totalSeconds: Math.max(1, Math.round(payload.totalSeconds)),
      remainingSeconds: Math.max(0, Math.round(payload.remainingSeconds)),
    });
    return true;
  } catch {
    return false;
  }
}

export async function stopLockScreenTimer(): Promise<void> {
  if (!isLockScreenTimerSupported()) return;
  try {
    await LiveTimerNative.stopTimer();
  } catch {
    // Ignore cleanup errors on web or detached bridge
  }
}

function isSupportedCommand(cmd: unknown): cmd is LockScreenTimerCommand {
  return (
    cmd === 'pause' ||
    cmd === 'play' ||
    cmd === 'toggle' ||
    cmd === 'end' ||
    cmd === 'nextDrill' ||
    cmd === 'prevDrill' ||
    cmd === 'selectDrill'
  );
}

export function addLockScreenTimerCommandListener(
  handler: (command: LockScreenTimerCommand, detail?: LockScreenTimerCommandEvent) => void
): () => void {
  if (!isLockScreenTimerSupported()) {
    return () => {};
  }

  let disposed = false;
  let handle: PluginListenerHandle | null = null;

  LiveTimerNative.addListener('timerCommand', (data) => {
    const cmd = data?.command;
    if (isSupportedCommand(cmd)) {
      handler(cmd, {
        command: cmd,
        drillId: typeof data?.drillId === 'string' ? data.drillId : undefined,
        title: typeof data?.title === 'string' ? data.title : undefined,
        durationSeconds:
          typeof data?.durationSeconds === 'number' ? data.durationSeconds : undefined,
      });
    }
  })
    .then((resolved) => {
      if (disposed) {
        resolved.remove().catch(() => {});
      } else {
        handle = resolved;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (handle) {
      handle.remove().catch(() => {});
      handle = null;
    }
  };
}

export function addWatchHeartRateListener(
  handler: (event: WatchHeartRateEvent) => void
): () => void {
  if (!isLockScreenTimerSupported()) {
    return () => {};
  }

  let disposed = false;
  let handle: PluginListenerHandle | null = null;

  LiveTimerNative.addListener('heartRateSample', (data) => {
    if (!data || typeof data !== 'object') return;
    handler(data);
  })
    .then((resolved) => {
      if (disposed) {
        resolved.remove().catch(() => {});
      } else {
        handle = resolved;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (handle) {
      handle.remove().catch(() => {});
      handle = null;
    }
  };
}

export async function getPendingWatchHeartRates(): Promise<WatchHeartRateEvent[]> {
  if (
    !isLockScreenTimerSupported() ||
    typeof LiveTimerNative.getPendingWatchHeartRates !== 'function'
  ) {
    return [];
  }
  try {
    const res = await LiveTimerNative.getPendingWatchHeartRates();
    return Array.isArray(res?.sessions) ? res.sessions : [];
  } catch {
    return [];
  }
}

export async function acknowledgePendingWatchHeartRates(sessionIds: string[]): Promise<void> {
  const clean = sessionIds.map((s) => s.trim()).filter(Boolean);
  if (
    clean.length === 0 ||
    !isLockScreenTimerSupported() ||
    typeof LiveTimerNative.acknowledgePendingWatchHeartRates !== 'function'
  ) {
    return;
  }
  try {
    await LiveTimerNative.acknowledgePendingWatchHeartRates({ sessionIds: clean });
  } catch {
    // Ignore native cleanup errors
  }
}
