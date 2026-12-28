import { describe, it, expect } from 'vitest';
import {
  DEFAULT_RUNNING_WORKOUTS,
  buildAppleWatchSetupSteps,
  buildRunningSequence,
  computeShuttleCapResult,
  formatAppleWatchRecipeText,
  formatMinSec,
} from '../runningWorkouts';

describe('runningWorkouts', () => {
  it('provides 60s Shuttle / 30s Rest default mirroring Apple Watch Custom Workout structure', () => {
    const shuttle = DEFAULT_RUNNING_WORKOUTS[0];
    expect(shuttle.title).toBe('60s Shuttle / 30s Rest');
    expect(shuttle.activityType).toBe('Outdoor Run');
    expect(shuttle.warmup).toBe('open');
    expect(shuttle.cooldown).toBe('open');
    expect(shuttle.workGoalType).toBe('time');
    expect(shuttle.workSeconds).toBe(60);
    expect(shuttle.recoveryGoalType).toBe('time');
    expect(shuttle.recoverySeconds).toBe(30);
    expect(shuttle.rounds).toBe(8);
  });

  it('expands warmup, N repeat rounds of work + recovery, and optional cooldown', () => {
    const seq = buildRunningSequence(DEFAULT_RUNNING_WORKOUTS[0]);
    // 1 warmup + 8*(work+recovery) + 1 cooldown = 18 steps
    expect(seq.steps).toHaveLength(18);
    expect(seq.steps[0]).toMatchObject({ kind: 'warmup', goalType: 'open', durationSeconds: 0 });
    expect(seq.steps[1]).toMatchObject({ kind: 'work', goalType: 'time', durationSeconds: 60, roundIndex: 1 });
    expect(seq.steps[2]).toMatchObject({ kind: 'recovery', goalType: 'time', durationSeconds: 30, roundIndex: 1 });
    expect(seq.steps[17]).toMatchObject({ kind: 'cooldown', goalType: 'open', durationSeconds: 0 });
    expect(seq.workSecondsTotal).toBe(480);
    expect(seq.recoverySecondsTotal).toBe(240);
    expect(seq.structuredSeconds).toBe(720);
    expect(seq.openSegments).toBe(2);

    const skipped = buildRunningSequence({
      ...DEFAULT_RUNNING_WORKOUTS[0],
      warmup: 'skip',
      cooldown: 'skip',
      rounds: 6,
    });
    expect(skipped.steps).toHaveLength(12);
    expect(skipped.structuredSeconds).toBe(540);
    expect(skipped.openSegments).toBe(0);
  });

  it('updates the 7-step Apple Watch setup guide when workout parameters are edited', () => {
    const edited = {
      ...DEFAULT_RUNNING_WORKOUTS[0],
      title: '10x 50s Shuttle / 25s Rest',
      activityType: 'HIIT' as const,
      workSeconds: 50,
      recoverySeconds: 25,
      rounds: 10,
      cooldown: 'skip' as const,
    };

    const steps = buildAppleWatchSetupSteps(edited);
    expect(steps).toHaveLength(7);
    expect(steps[0].detail).toContain('HIIT');
    expect(steps[2].detail).toContain('Warmup to Open and Cooldown to Skip');
    expect(steps[3].detail).toContain('0:50 (50s)');
    expect(steps[4].detail).toContain('0:25 (25s)');
    expect(steps[5].detail).toContain('10 rounds');
    expect(steps[6].detail).toContain('10x 50s Shuttle / 25s Rest');

    const text = formatAppleWatchRecipeText(edited);
    expect(text).toContain('1. Pick the activity:');
    expect(text).toContain('7. Name & save:');
  });

  it('computes shuttle beat-the-cap delta accurately', () => {
    expect(formatMinSec(60)).toBe('1:00');
    expect(formatMinSec(30)).toBe('0:30');
    expect(computeShuttleCapResult(60, 52)).toEqual({
      beatCap: true,
      deltaSeconds: 8,
      label: 'Beat cap by 8s',
    });
    expect(computeShuttleCapResult(60, 60)).toEqual({
      beatCap: true,
      deltaSeconds: 0,
      label: 'On the 1:00 mark',
    });
    expect(computeShuttleCapResult(60, 64)).toEqual({
      beatCap: false,
      deltaSeconds: -4,
      label: '4s over 1:00 cap',
    });
  });

  it('provides 10 animated AFL speed & explosive running drills that convert into running workouts and drill blueprints', async () => {
    const {
      AFL_SPEED_DRILLS,
      AFL_SPEED_DEFAULT_DRILLS,
      buildRunningWorkoutFromSpeedDrill,
    } = await import('../../data/aflSpeedDrills');

    expect(AFL_SPEED_DRILLS).toHaveLength(10);
    expect(AFL_SPEED_DEFAULT_DRILLS).toHaveLength(10);

    const seenIds = new Set<string>();
    AFL_SPEED_DRILLS.forEach((spec, idx) => {
      expect(spec.number).toBe(idx + 1);
      expect(seenIds.has(spec.id)).toBe(false);
      seenIds.add(spec.id);
      expect(spec.phases.length).toBeGreaterThanOrEqual(3);

      const tpl = buildRunningWorkoutFromSpeedDrill(spec);
      const seq = buildRunningSequence(tpl);
      expect(seq.steps.length).toBeGreaterThanOrEqual(4);
      expect(seq.workSecondsTotal).toBeGreaterThan(0);
    });
  });
});
