import { describe, it, expect } from 'vitest';
import {
  buildWatchDrillRotationQueue,
  computeRemainingSecondsFromTarget,
  computeTargetEndTimeMs,
  formatCountdownClock,
  formatLockScreenSubtitle,
} from '../lockScreenTimer';
import type { Drill } from '../../types';

describe('lockScreenTimer helpers', () => {
  it('computes accurate wall-clock target end timestamps and remaining seconds', () => {
    const now = 1_700_000_000_000;
    const targetEnd = computeTargetEndTimeMs(300, now);
    expect(targetEnd).toBe(now + 300_000);

    expect(computeRemainingSecondsFromTarget(targetEnd, now)).toBe(300);
    expect(computeRemainingSecondsFromTarget(targetEnd, now + 125_400)).toBe(175);
    expect(computeRemainingSecondsFromTarget(targetEnd, now + 400_000)).toBe(0);
  });

  it('formats countdown clock cleanly', () => {
    expect(formatCountdownClock(0)).toBe('00:00');
    expect(formatCountdownClock(65)).toBe('01:05');
    expect(formatCountdownClock(600)).toBe('10:00');
  });

  it('formats readable Lock Screen status subtitles', () => {
    expect(formatLockScreenSubtitle(true, 'Handball Loop')).toBe('Handball Loop · Running');
    expect(formatLockScreenSubtitle(false, 'Handball Loop')).toBe('Handball Loop · Paused');
    expect(formatLockScreenSubtitle(true)).toBe('Running');
    expect(formatLockScreenSubtitle(false)).toBe('Paused');
  });

  it('builds a Watch drill rotation queue including a custom Alert Timer drill', () => {
    const sampleDrills = [
      {
        id: 'd1',
        title: 'Lane Work Warm-Up',
        cat: 'Warm-Up',
        mins: 5,
        players: 'Full Squad',
        overview: 'Warmup',
        steps: [],
        coachingNote: '',
        diagram: { ballPositions: [] },
      },
      {
        id: 'd2',
        title: 'Quick Hands Box',
        cat: 'Handball',
        mins: 8,
        players: '8 Players',
        overview: 'Handball',
        steps: [],
        coachingNote: '',
        diagram: { ballPositions: [] },
      },
    ] as Drill[];

    const queue = buildWatchDrillRotationQueue(sampleDrills, {
      alertTimerSeconds: 180,
      alertTimerTitle: 'Station Alert Timer',
    });

    expect(queue).toHaveLength(3);
    expect(queue[0]).toMatchObject({
      id: 'd1',
      title: 'Lane Work Warm-Up',
      durationSeconds: 300,
      kind: 'drill',
    });
    expect(queue[1]).toMatchObject({
      id: 'd2',
      title: 'Quick Hands Box',
      durationSeconds: 480,
      kind: 'drill',
    });
    expect(queue[2]).toMatchObject({
      id: 'watch-alert-timer',
      title: 'Station Alert Timer',
      durationSeconds: 180,
      kind: 'timer',
    });
  });
});
