import { describe, it, expect } from 'vitest';
import {
  calculatePlanTotalMins,
  canManageTrainingEvents,
  formatEventDateLabel,
  formatTime12h,
  getFriendlyGreeting,
  getUpcomingTrainingEvents,
  mergeTrainingEvents,
} from '../trainingEvents';
import type { Drill, TrainingCalendarEvent, UserProfile } from '../../types';

const sampleDrills: Drill[] = [
  {
    id: 'd1',
    title: '6-Man Handball Loop',
    cat: 'Handball',
    mins: 12,
    players: '6',
    overview: 'Loop work',
    steps: [['Setup', 'Set cones']],
  },
  {
    id: 'd2',
    title: 'Transition Kicking',
    cat: 'Kicking',
    mins: 18,
    players: '12',
    overview: 'Overlap run',
    steps: [['Start', 'Kick long']],
  },
];

describe('trainingEvents utilities', () => {
  it('calculates total minutes for a plan from its drill IDs', () => {
    const mins = calculatePlanTotalMins(
      { id: 'p1', name: 'Tuesday Session', drills: ['d1', 'd2', 'missing'] },
      sampleDrills
    );
    expect(mins).toBe(30);
  });

  it('separates upcoming and past events in chronological order', () => {
    const events: TrainingCalendarEvent[] = [
      {
        id: 'e-past',
        teamId: 't1',
        title: 'Old Session',
        date: '2026-05-01',
        startTime: '17:00',
        durationMins: 60,
        createdAt: 1,
      },
      {
        id: 'e-later',
        teamId: 't1',
        title: 'Thursday Main',
        date: '2026-05-14',
        startTime: '18:00',
        durationMins: 75,
        createdAt: 2,
      },
      {
        id: 'e-today',
        teamId: 't1',
        title: 'Today Evening',
        date: '2026-05-12',
        startTime: '17:30',
        durationMins: 60,
        createdAt: 3,
      },
    ];

    const { upcoming, past } = getUpcomingTrainingEvents(events, '2026-05-12');
    expect(upcoming.map((e) => e.id)).toEqual(['e-today', 'e-later']);
    expect(past.map((e) => e.id)).toEqual(['e-past']);
  });

  it('merges remote and local calendar events without duplicates', () => {
    const local: TrainingCalendarEvent[] = [
      { id: 'e1', teamId: 't1', title: 'Local Copy', date: '2026-05-12', startTime: '17:00', durationMins: 45, createdAt: 1 },
      { id: 'e2', teamId: 't1', title: 'Offline Draft', date: '2026-05-13', startTime: '18:00', durationMins: 60, createdAt: 2 },
    ];
    const remote: TrainingCalendarEvent[] = [
      { id: 'e1', teamId: 't1', title: 'Synced Title', date: '2026-05-12', startTime: '17:00', durationMins: 60, createdAt: 1 },
    ];
    const merged = mergeTrainingEvents(remote, local);
    expect(merged).toHaveLength(2);
    expect(merged.find((e) => e.id === 'e1')?.title).toBe('Synced Title');
    expect(merged.find((e) => e.id === 'e2')?.title).toBe('Offline Draft');
  });

  it('formats times, date labels, and greetings accurately', () => {
    expect(formatTime12h('17:30')).toBe('5:30 PM');
    expect(formatTime12h('09:05')).toBe('9:05 AM');
    expect(formatEventDateLabel('2026-05-12', '2026-05-12')).toBe('Today');
    expect(formatEventDateLabel('2026-05-13', '2026-05-12')).toBe('Tomorrow');

    expect(getFriendlyGreeting(new Date(2026, 4, 12, 9, 0, 0))).toBe('Good morning');
    expect(getFriendlyGreeting(new Date(2026, 4, 12, 14, 0, 0))).toBe('Good afternoon');
    expect(getFriendlyGreeting(new Date(2026, 4, 12, 19, 0, 0))).toBe('Good evening');
  });

  it('enforces coach role check for setting up calendar training events', () => {
    const coach: UserProfile = { uid: '1', email: 'c@test.com', name: 'Coach', role: 'Coach', teamIds: ['t1'] };
    const assistant: UserProfile = { uid: '2', email: 'a@test.com', name: 'Asst', role: 'Assistant Coach', teamIds: ['t1'] };
    const admin: UserProfile = { uid: '3', email: 'ad@test.com', name: 'Admin', role: 'Admin', teamIds: ['t1'] };
    const player: UserProfile = { uid: '4', email: 'p@test.com', name: 'Player', role: 'Player', teamIds: ['t1'] };

    expect(canManageTrainingEvents(coach)).toBe(true);
    expect(canManageTrainingEvents(assistant)).toBe(true);
    expect(canManageTrainingEvents(admin)).toBe(true);
    expect(canManageTrainingEvents(player)).toBe(false);
    expect(canManageTrainingEvents(null)).toBe(true);
  });
});
