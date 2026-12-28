import type {
  RunningActivityType,
  RunningIntervalStep,
  RunningWorkoutTemplate,
} from '../types';

export const DEFAULT_RUNNING_WORKOUTS: RunningWorkoutTemplate[] = [
  {
    id: 'shuttle-60-30',
    title: '60s Shuttle / 30s Rest',
    activityType: 'Outdoor Run',
    warmup: 'open',
    warmupSeconds: 300,
    workGoalType: 'time',
    workSeconds: 60,
    workLabel: 'Shuttle Cap',
    recoveryGoalType: 'time',
    recoverySeconds: 30,
    recoveryLabel: 'Rest',
    rounds: 8,
    cooldown: 'open',
    cooldownSeconds: 300,
    notes:
      'Time-capped shuttles: cross the line before 1:00 ends to beat the mark. Watch keeps ticking through recovery.',
    updatedAt: 1700000000000,
    isDefault: true,
  },
  {
    id: 'hiit-45-30',
    title: '45s Field Burst / 30s Jog',
    activityType: 'HIIT',
    warmup: 'open',
    warmupSeconds: 300,
    workGoalType: 'time',
    workSeconds: 45,
    workLabel: 'Repeat Sprint',
    recoveryGoalType: 'time',
    recoverySeconds: 30,
    recoveryLabel: 'Active Jog',
    rounds: 10,
    cooldown: 'open',
    cooldownSeconds: 300,
    notes: 'Tight oval 20m-50m change-of-direction shuttle efforts.',
    updatedAt: 1700000000000,
    isDefault: true,
  },
  {
    id: 'mixed-30-15',
    title: '30s Max Shuttle / 15s Walk',
    activityType: 'Mixed Cardio',
    warmup: 'open',
    warmupSeconds: 240,
    workGoalType: 'time',
    workSeconds: 30,
    workLabel: 'Max Shuttle',
    recoveryGoalType: 'time',
    recoverySeconds: 15,
    recoveryLabel: 'Walk Recovery',
    rounds: 12,
    cooldown: 'skip',
    cooldownSeconds: 0,
    notes: 'Short repeat-speed effort for contest conditioning.',
    updatedAt: 1700000000000,
    isDefault: true,
  },
  {
    id: 'run-solo-30min-block',
    title: '30m Solo Running Block (60s/30s Intervals)',
    activityType: 'Outdoor Run',
    warmup: 'time',
    warmupSeconds: 300,
    workGoalType: 'time',
    workSeconds: 60,
    workLabel: 'Solo Tempo Cap',
    recoveryGoalType: 'time',
    recoverySeconds: 30,
    recoveryLabel: 'Float Jog',
    rounds: 14,
    cooldown: 'time',
    cooldownSeconds: 240,
    notes:
      '8-Week Solo Plan · 30m running block before your 4 solo kicking drills: 5m warmup + 14x (60s work / 30s jog) + 4m cooldown.',
    updatedAt: 1700000000000,
    isDefault: true,
  },
  {
    id: 'run-solo-30min-steady',
    title: '30m Solo Aerobic Cruise',
    activityType: 'Outdoor Run',
    warmup: 'time',
    warmupSeconds: 300,
    workGoalType: 'time',
    workSeconds: 1200,
    workLabel: '20m Solo Cruise',
    recoveryGoalType: 'time',
    recoverySeconds: 0,
    recoveryLabel: 'Recovery',
    rounds: 1,
    cooldown: 'time',
    cooldownSeconds: 300,
    notes:
      '8-Week Solo Plan · Session A 30m steady run (5m warmup + 20m rhythmic cruise + 5m cooldown) before your 4 solo kicking drills.',
    updatedAt: 1700000000000,
    isDefault: true,
  },
];

export function formatMinSec(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatWatchTimeHint(totalSeconds: number): string {
  const safe = Math.max(1, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins > 0 && secs === 0) return `${mins}:00 (${safe}s)`;
  return `${mins}:${String(secs).padStart(2, '0')} (${safe}s)`;
}

export interface RunningSequenceSummary {
  steps: RunningIntervalStep[];
  structuredSeconds: number;
  workSecondsTotal: number;
  recoverySecondsTotal: number;
  openSegments: number;
}

export function buildRunningSequence(workout: RunningWorkoutTemplate): RunningSequenceSummary {
  const steps: RunningIntervalStep[] = [];
  const rounds = Math.max(1, Math.min(40, Math.round(workout.rounds || 1)));
  let openSegments = 0;

  if (workout.warmup !== 'skip') {
    const isTimed = workout.warmup === 'time' && (workout.warmupSeconds || 0) > 0;
    if (!isTimed) openSegments++;
    steps.push({
      id: 'warmup',
      kind: 'warmup',
      label: 'Warmup',
      goalType: isTimed ? 'time' : 'open',
      durationSeconds: isTimed ? Math.max(5, Math.round(workout.warmupSeconds || 0)) : 0,
    });
  }

  for (let round = 1; round <= rounds; round++) {
    const workTimed = workout.workGoalType === 'time';
    if (!workTimed) openSegments++;
    steps.push({
      id: `work-${round}`,
      kind: 'work',
      label: `${workout.workLabel?.trim() || 'Work'} · Round ${round}/${rounds}`,
      goalType: workTimed ? 'time' : 'open',
      durationSeconds: workTimed ? Math.max(5, Math.round(workout.workSeconds || 60)) : 0,
      roundIndex: round,
      totalRounds: rounds,
    });

    const recoveryTimed = workout.recoveryGoalType === 'time';
    if (!recoveryTimed) openSegments++;
    steps.push({
      id: `recovery-${round}`,
      kind: 'recovery',
      label: `${workout.recoveryLabel?.trim() || 'Recovery'} · Round ${round}/${rounds}`,
      goalType: recoveryTimed ? 'time' : 'open',
      durationSeconds: recoveryTimed ? Math.max(5, Math.round(workout.recoverySeconds || 30)) : 0,
      roundIndex: round,
      totalRounds: rounds,
    });
  }

  if (workout.cooldown !== 'skip') {
    const isTimed = workout.cooldown === 'time' && (workout.cooldownSeconds || 0) > 0;
    if (!isTimed) openSegments++;
    steps.push({
      id: 'cooldown',
      kind: 'cooldown',
      label: 'Cooldown',
      goalType: isTimed ? 'time' : 'open',
      durationSeconds: isTimed ? Math.max(5, Math.round(workout.cooldownSeconds || 0)) : 0,
    });
  }

  const workSecondsTotal = steps
    .filter((s) => s.kind === 'work' && s.goalType === 'time')
    .reduce((sum, s) => sum + s.durationSeconds, 0);
  const recoverySecondsTotal = steps
    .filter((s) => s.kind === 'recovery' && s.goalType === 'time')
    .reduce((sum, s) => sum + s.durationSeconds, 0);
  const structuredSeconds = steps.reduce((sum, s) => sum + s.durationSeconds, 0);

  return {
    steps,
    structuredSeconds,
    workSecondsTotal,
    recoverySecondsTotal,
    openSegments,
  };
}

export function computeShuttleCapResult(targetSeconds: number, elapsedSeconds: number): {
  beatCap: boolean;
  deltaSeconds: number;
  label: string;
} {
  const safeTarget = Math.max(1, Math.round(targetSeconds));
  const safeElapsed = Math.max(0, Math.round(elapsedSeconds));
  const deltaSeconds = safeTarget - safeElapsed;
  const beatCap = deltaSeconds >= 0;
  const absDelta = Math.abs(deltaSeconds);
  const label = beatCap
    ? deltaSeconds === 0
      ? `On the ${formatMinSec(safeTarget)} mark`
      : `Beat cap by ${absDelta}s`
    : `${absDelta}s over ${formatMinSec(safeTarget)} cap`;
  return { beatCap, deltaSeconds, label };
}

export interface AppleWatchSetupStep {
  stepNumber: number;
  title: string;
  detail: string;
}

function formatBoundaryLabel(goal: RunningWorkoutTemplate['warmup'], seconds?: number): string {
  if (goal === 'skip') return 'Skip';
  if (goal === 'time' && seconds && seconds > 0) return `Time (${formatMinSec(seconds)})`;
  return 'Open';
}

export function buildAppleWatchSetupSteps(workout: RunningWorkoutTemplate): AppleWatchSetupStep[] {
  const activityNote =
    workout.activityType === 'Outdoor Run'
      ? 'Outdoor Run (or HIIT / Mixed Cardio for tight field work)'
      : workout.activityType === 'HIIT'
        ? 'HIIT (great for tight field shuttle work)'
        : 'Mixed Cardio (great for tight field work)';

  const warmupDesc = formatBoundaryLabel(workout.warmup, workout.warmupSeconds);
  const cooldownDesc = formatBoundaryLabel(workout.cooldown, workout.cooldownSeconds);
  const boundaryLine =
    workout.warmup === workout.cooldown
      ? `Set both Warmup and Cooldown to ${warmupDesc} so you can move at your own pace before and after the sets.`
      : `Set Warmup to ${warmupDesc} and Cooldown to ${cooldownDesc}.`;

  const workGoal =
    workout.workGoalType === 'time'
      ? `set Goal Type to Time, and enter ${formatWatchTimeHint(workout.workSeconds)}. Because it's time-capped rather than Open, the watch won't stop the clock when you cross the line—you'll see right away whether you beat the ${formatMinSec(workout.workSeconds)} mark.`
      : `set Goal Type to Open and tap to advance when you cross the line.`;

  const recoveryGoal =
    workout.recoveryGoalType === 'time'
      ? `set Goal Type to Time, and enter ${formatWatchTimeHint(workout.recoverySeconds)}.`
      : `set Goal Type to Open so you start the next shuttle when ready.`;

  return [
    {
      stepNumber: 1,
      title: 'Pick the activity',
      detail: `Open the Workout app on your Apple Watch, scroll to ${activityNote}, and tap the More (...) button.`,
    },
    {
      stepNumber: 2,
      title: 'Open Custom',
      detail: 'Tap Custom (or Create Workout > Custom).',
    },
    {
      stepNumber: 3,
      title: 'Warmup & Cooldown',
      detail: boundaryLine,
    },
    {
      stepNumber: 4,
      title: `Add the shuttle cap (${workout.workLabel?.trim() || 'Work'})`,
      detail: `Tap Add > Work, ${workGoal}`,
    },
    {
      stepNumber: 5,
      title: `Add the break (${workout.recoveryLabel?.trim() || 'Recovery'})`,
      detail: `Tap Add > Recovery, ${recoveryGoal}`,
    },
    {
      stepNumber: 6,
      title: 'Repeat',
      detail: `Add a Repeat block covering Work and Recovery for ${workout.rounds} round${workout.rounds === 1 ? '' : 's'}.`,
    },
    {
      stepNumber: 7,
      title: 'Name & save',
      detail: `Title it "${workout.title.trim() || '60s Shuttle / 30s Rest'}" and tap Create Workout.`,
    },
  ];
}

export function formatAppleWatchRecipeText(workout: RunningWorkoutTemplate): string {
  const steps = buildAppleWatchSetupSteps(workout);
  return [
    `${workout.title} (${workout.activityType})`,
    ...steps.map((s) => `${s.stepNumber}. ${s.title}: ${s.detail}`),
  ].join('\n');
}

function getStorageKey(teamId?: string): string {
  return `iiq_running_workouts_${teamId || 'default'}`;
}

export function loadSavedRunningWorkouts(teamId?: string): RunningWorkoutTemplate[] {
  try {
    const raw = localStorage.getItem(getStorageKey(teamId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const sanitized = parsed
          .filter((item): item is RunningWorkoutTemplate =>
            Boolean(item && typeof item.id === 'string' && typeof item.title === 'string')
          )
          .map((item) => ({
            ...item,
            activityType: (['Outdoor Run', 'HIIT', 'Mixed Cardio'].includes(item.activityType)
              ? item.activityType
              : 'Outdoor Run') as RunningActivityType,
            rounds: Math.max(1, Math.min(40, Number(item.rounds) || 8)),
            workSeconds: Math.max(5, Number(item.workSeconds) || 60),
            recoverySeconds: Math.max(5, Number(item.recoverySeconds) || 30),
          }));
        if (sanitized.length > 0) {
          // Ensure default 60s Shuttle / 30s Rest exists if user didn't delete it, or if empty
          return sanitized;
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_RUNNING_WORKOUTS;
}

export function saveRunningWorkouts(teamId: string | undefined, workouts: RunningWorkoutTemplate[]): void {
  try {
    localStorage.setItem(getStorageKey(teamId), JSON.stringify(workouts));
  } catch {
    // ignore storage quota errors
  }
}
