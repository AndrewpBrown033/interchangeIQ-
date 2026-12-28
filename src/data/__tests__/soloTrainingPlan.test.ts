import { describe, expect, it } from 'vitest';
import {
  SOLO_8WK_PLAN,
  SOLO_8WK_PLAN_ID,
  SOLO_8WK_SCHEDULE,
  SOLO_DEFAULT_DRILLS,
  SOLO_KICKING_DRILL_IDS,
  SOLO_RUNNING_30M_DRILL_ID,
  buildSolo8WeekCalendarEvents,
} from '../soloTrainingPlan';
import { DEFAULT_RUNNING_WORKOUTS } from '../../utils/runningWorkouts';

describe('8-Week Twice-Weekly Solo Training Plan', () => {
  it('defines a 30m running drill and 4 solo kicking drills (60m total)', () => {
    expect(SOLO_DEFAULT_DRILLS).toHaveLength(5);
    const runningDrill = SOLO_DEFAULT_DRILLS.find((d) => d.id === SOLO_RUNNING_30M_DRILL_ID);
    expect(runningDrill?.mins).toBe(30);
    expect(runningDrill?.players.toLowerCase()).toContain('1 player');

    const kickingDrills = SOLO_DEFAULT_DRILLS.filter((d) =>
      (SOLO_KICKING_DRILL_IDS as readonly string[]).includes(d.id)
    );
    expect(kickingDrills).toHaveLength(4);
    for (const kd of kickingDrills) {
      expect(kd.cat).toBe('Kicking');
      expect(kd.players.toLowerCase()).toContain('1 player');
      expect(kd.diagram.players).toHaveLength(1);
    }

    const totalPlanMins = SOLO_DEFAULT_DRILLS.reduce((sum, d) => sum + d.mins, 0);
    expect(totalPlanMins).toBe(60);

    expect(SOLO_8WK_PLAN.id).toBe(SOLO_8WK_PLAN_ID);
    expect(SOLO_8WK_PLAN.drills).toHaveLength(5);

    expect(DEFAULT_RUNNING_WORKOUTS.some((w) => w.id === 'run-solo-30min-block')).toBe(true);
  });

  it('structures 8 progressive weeks with 2 sessions per week (16 total)', () => {
    expect(SOLO_8WK_SCHEDULE).toHaveLength(8);
    const events = buildSolo8WeekCalendarEvents({
      startDateStr: '2026-12-28',
      dayPair: 'tue_thu',
      startTime: '17:30',
      teamId: 'team-solo',
    });

    expect(events).toHaveLength(16);
    expect(events.every((ev) => ev.date >= '2026-12-28')).toBe(true);
    expect(events.every((ev) => ev.planId === SOLO_8WK_PLAN_ID)).toBe(true);

    // Confirm strictly chronological non-decreasing dates
    for (let i = 1; i < events.length; i++) {
      expect(events[i].date > events[i - 1].date).toBe(true);
    }
  });
});
