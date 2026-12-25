import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type LockScreenTimerCommand = 'pause' | 'play' | 'toggle' | 'end';

export interface LockScreenTimerPayload {
  title: string;
  subtitle?: string;
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
}

interface LiveTimerNativePlugin {
  startTimer(options: LockScreenTimerPayload): Promise<{ started: boolean }>;
  updateTimer(options: LockScreenTimerPayload): Promise<{ updated: boolean }>;
  stopTimer(): Promise<{ stopped: boolean }>;
  addListener(
    eventName: 'timerCommand',
    listenerFunc: (data: { command?: string }) => void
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

export function addLockScreenTimerCommandListener(
  handler: (command: LockScreenTimerCommand) => void
): () => void {
  if (!isLockScreenTimerSupported()) {
    return () => {};
  }

  let disposed = false;
  let handle: PluginListenerHandle | null = null;

  LiveTimerNative.addListener('timerCommand', (data) => {
    const cmd = data?.command;
    if (cmd === 'pause' || cmd === 'play' || cmd === 'toggle' || cmd === 'end') {
      handler(cmd);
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
