import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Drill } from '../types';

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
}

export interface WatchDrillRotationItem {
  id: string;
  title: string;
  category: string;
  durationSeconds: number;
  kind: 'drill' | 'timer' | 'shuttle';
  subtitle?: string;
}

interface LiveTimerNativePlugin {
  startTimer(options: LockScreenTimerPayload): Promise<{ started: boolean }>;
  updateTimer(options: LockScreenTimerPayload): Promise<{ updated: boolean }>;
  stopTimer(): Promise<{ stopped: boolean }>;
  syncWatchCatalog?(options: {
    planName: string;
    drills: WatchDrillRotationItem[];
  }): Promise<{ synced: boolean }>;
  addListener(
    eventName: 'timerCommand',
    listenerFunc: (data: {
      command?: string;
      drillId?: string;
      title?: string;
      durationSeconds?: number;
    }) => void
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
  const items: WatchDrillRotationItem[] = drills
    .filter((d) => d && d.id && d.title)
    .map((d) => ({
      id: d.id,
      title: d.title,
      category: d.cat || 'Drill',
      durationSeconds: Math.max(30, Math.round((d.mins || 10) * 60)),
      kind: 'drill' as const,
      subtitle: d.players || d.cat || 'Field Drill',
    }));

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

export async function syncWatchDrillRotation(
  drills: WatchDrillRotationItem[],
  planName = 'Session Rotation'
): Promise<boolean> {
  if (!isLockScreenTimerSupported() || typeof LiveTimerNative.syncWatchCatalog !== 'function') {
    return false;
  }
  try {
    await LiveTimerNative.syncWatchCatalog({
      planName: planName.trim() || 'Session Rotation',
      drills: drills.slice(0, 30).map((d) => ({
        id: String(d.id),
        title: String(d.title),
        category: String(d.category || 'Drill'),
        durationSeconds: Math.max(10, Math.round(d.durationSeconds || 60)),
        kind: d.kind || 'drill',
        subtitle: d.subtitle ? String(d.subtitle) : '',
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
