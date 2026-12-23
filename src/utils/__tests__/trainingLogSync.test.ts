import { describe, it, expect, beforeEach } from 'vitest';
import { Player, SkillAssessment, TrainingSessionLog } from '../../types';
import {
  loadLocalTrainingLogs,
  saveLocalTrainingLogs,
  upsertLiveCombineAssessment,
} from '../trainingLogSync';

const storageMap = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => (storageMap.has(key) ? storageMap.get(key)! : null),
  setItem: (key: string, val: string) => {
    storageMap.set(key, String(val));
  },
  removeItem: (key: string) => {
    storageMap.delete(key);
  },
  clear: () => {
    storageMap.clear();
  },
};
Object.defineProperty(globalThis, 'localStorage', {
  value: mockLocalStorage,
  configurable: true,
});

const SAMPLE_PLAYERS: Player[] = [
  {
    id: 'p1',
    name: 'Mia Taylor',
    nick: 'Mia',
    number: '7',
    positions: ['C', 'R'],
    primaryZone: 'MID',
    status: 'available',
    active: 0,
    bench: 0,
    note: '',
    gender: 'Female',
    ageGroup: 'U16',
    kickAccuracyRating: 8,
    handballRating: 8,
    markingRating: 7,
    tacklingRating: 7,
    gameSenseRating: 8,
  },
];

describe('trainingLogSync', () => {
  beforeEach(() => {
    storageMap.clear();
  });

  it('persists and reloads training logs per team in localStorage', () => {
    const now = Date.now();
    const sampleLog: TrainingSessionLog = {
      id: 'log-1',
      date: '2026-07-11',
      title: 'Thursday Oval Session',
      teamId: 'team-u16',
      groundCondition: 'Dry',
      attendanceCount: 18,
      sessionNote: 'Strong corridor voice',
      entries: [
        {
          id: 'e1',
          category: 'running',
          activityKey: 'sprint_20m',
          label: '20m Sprint',
          playerId: 'p1',
          playerName: 'Mia Taylor',
          playerNumber: '7',
          value: '3.18',
          numericValue: 3.18,
          unit: 's',
          recordedAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    saveLocalTrainingLogs('team-u16', [sampleLog]);
    const loaded = loadLocalTrainingLogs('team-u16');
    expect(loaded).toHaveLength(1);
    expect(loaded[0].entries[0].numericValue).toBe(3.18);
    expect(loadLocalTrainingLogs('other-team')).toHaveLength(0);
  });

  it('creates and updates a same-day Live Training Session assessment without losing skill ratings', () => {
    const existing: SkillAssessment[] = [
      {
        id: 'sa-prev',
        playerId: 'p1',
        date: '2026-06-01',
        seasonLabel: 'Mid-Season',
        isCombineTest: true,
        assessmentType: 'Combine Test',
        gender: 'Female',
        ageGroup: 'U16',
        timeTrial2km: '08:45',
        yoyoLevel: '15.2',
        sprint20m: '3.40s',
        agilityTime: '8.90s',
        standingVerticalCm: 44,
        fitnessRating: 7,
        preferredFoot: 'Right',
        kickDistanceMeters: 38,
        kickAccuracyRating: 8,
        oppositeFootRating: 6,
        handballRating: 8,
        markingRating: 7,
        tacklingRating: 7,
        gameSenseRating: 8,
        developmentGoals: '',
        coachNotes: '',
      },
    ];

    const afterSprint = upsertLiveCombineAssessment(existing, SAMPLE_PLAYERS, {
      playerId: 'p1',
      date: '2026-07-11',
      sprint20m: '3.22s',
      note: '20m Sprint: 3.22s',
    });
    expect(afterSprint).toHaveLength(2);
    const liveRec = afterSprint.find((r) => r.seasonLabel === 'Live Training Session')!;
    expect(liveRec.sprint20m).toBe('3.22s');
    expect(liveRec.kickAccuracyRating).toBe(8);
    expect(liveRec.overallInterchangeIqScore).toBeGreaterThan(0);
    expect(liveRec.overallRatingBadge).toBeTruthy();

    const afterJumpSameDay = upsertLiveCombineAssessment(afterSprint, SAMPLE_PLAYERS, {
      playerId: 'p1',
      date: '2026-07-11',
      standingVerticalCm: 50,
      note: 'Standing Vertical Jump: 50cm',
    });
    expect(afterJumpSameDay).toHaveLength(2);
    const updatedLive = afterJumpSameDay.find((r) => r.seasonLabel === 'Live Training Session')!;
    expect(updatedLive.sprint20m).toBe('3.22s');
    expect(updatedLive.standingVerticalCm).toBe(50);
    expect(updatedLive.coachNotes).toContain('20m Sprint: 3.22s');
    expect(updatedLive.coachNotes).toContain('Standing Vertical Jump: 50cm');
  });
});
