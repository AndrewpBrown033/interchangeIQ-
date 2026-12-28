import { describe, expect, it } from 'vitest';
import type { TrainingSessionLog } from '../../types';
import {
  buildWeeklyProgressSeries,
  formatWeekLabel,
  getMondayWeekStart,
  parseHeartRateNoteFields,
  parseShuttleIntervalMetrics,
} from '../weeklyProgress';

describe('weeklyProgress aggregation', () => {
  it('normalizes dates to Monday-aligned ISO weeks', () => {
    // 2026-12-28 is a Monday; 2026-12-27 is Sunday of week starting 2026-12-21
    expect(getMondayWeekStart('2026-12-28')).toBe('2026-12-28');
    expect(getMondayWeekStart('2026-12-27')).toBe('2026-12-21');
    expect(getMondayWeekStart('2026-12-23')).toBe('2026-12-21');
    expect(formatWeekLabel('2026-12-21')).toBe('Dec 21');
  });

  it('parses Watch HR note fields and shuttle split strings accurately', () => {
    const hr = parseHeartRateNoteFields(
      '162 avg / 184 peak',
      'Plan: Speed · Work Avg: 174 bpm · Rest Avg: 138 bpm · Range: 128–184 bpm · 18 readings',
      162
    );
    expect(hr.avgBpm).toBe(162);
    expect(hr.peakBpm).toBe(184);
    expect(hr.workAvgBpm).toBe(174);
    expect(hr.restAvgBpm).toBe(138);

    const shuttle = parseShuttleIntervalMetrics(
      '4/4 shuttles marked (3 under 1:00 cap)',
      'R1: 0:52, R2: 0:54, R3: 0:58, R4: 1:02',
      undefined
    );
    expect(shuttle.splitSeconds).toEqual([52, 54, 58, 62]);
    expect(shuttle.avgSplitSec).toBe(56.5);
    expect(shuttle.bestSplitSec).toBe(52);
    expect(shuttle.beatCapPct).toBe(75);
  });

  it('builds contiguous week-on-week HR and speed progression filtered by playerId', () => {
    const logs: TrainingSessionLog[] = [
      {
        id: 'log-w1',
        teamId: 't1',
        date: '2026-12-15', // Week of 2026-12-14
        title: 'Speed Wk1',
        sessionNote: '',
        createdAt: 1000,
        updatedAt: 1000,
        entries: [
          {
            id: 'e1',
            category: 'running',
            activityKey: 'heart_rate',
            label: '60s Shuttle · Heart Rate',
            playerId: 'p-7',
            playerName: 'Mia Chen',
            value: '168 avg / 188 peak',
            numericValue: 168,
            unit: 'bpm',
            note: 'Work Avg: 176 bpm · Rest Avg: 146 bpm',
            recordedAt: 1000,
          },
          {
            id: 'e2',
            category: 'running',
            activityKey: 'sprint_20m',
            label: '20m Sprint',
            playerId: 'p-7',
            playerName: 'Mia Chen',
            value: '3.34',
            numericValue: 3.34,
            unit: 's',
            recordedAt: 1100,
          },
          {
            id: 'e-other',
            category: 'running',
            activityKey: 'sprint_20m',
            label: '20m Sprint',
            playerId: 'p-99',
            playerName: 'Other Player',
            value: '2.95',
            numericValue: 2.95,
            unit: 's',
            recordedAt: 1200,
          },
        ],
      },
      {
        id: 'log-w2',
        teamId: 't1',
        date: '2026-12-28', // Week of 2026-12-28
        title: 'Speed Wk3',
        sessionNote: '',
        createdAt: 2000,
        updatedAt: 2000,
        entries: [
          {
            id: 'e3',
            category: 'running',
            activityKey: 'heart_rate',
            label: 'T-Drill · Heart Rate',
            playerId: 'p-7',
            playerName: 'Mia Chen',
            value: '158 avg / 182 peak',
            numericValue: 158,
            unit: 'bpm',
            note: 'Work Avg: 171 bpm · Rest Avg: 136 bpm',
            recordedAt: 2000,
          },
          {
            id: 'e4',
            category: 'running',
            activityKey: 'sprint_20m',
            label: '20m Sprint',
            playerId: 'p-7',
            playerName: 'Mia Chen',
            value: '3.19',
            numericValue: 3.19,
            unit: 's',
            recordedAt: 2100,
          },
        ],
      },
    ];

    const series = buildWeeklyProgressSeries({
      trainingLogs: logs,
      playerId: 'p-7',
      weeksCount: 4,
      referenceDate: '2026-12-28',
    });

    expect(series.buckets).toHaveLength(4);
    expect(series.buckets.map((b) => b.weekStart)).toEqual([
      '2026-12-07',
      '2026-12-14',
      '2026-12-21',
      '2026-12-28',
    ]);
    expect(series.totalHrEntries).toBe(2);
    expect(series.totalSpeedEntries).toBe(2);

    // Excludes p-99 from Mia Chen's 20m sprint stats
    expect(series.buckets[1].avgHrBpm).toBe(168);
    expect(series.buckets[1].bestSprint20mSec).toBe(3.34);
    expect(series.buckets[3].avgHrBpm).toBe(158);
    expect(series.buckets[3].bestSprint20mSec).toBe(3.19);

    expect(series.delta.hrAvgDelta).toBe(-10);
    expect(series.delta.hrPeakDelta).toBe(-6);
    expect(series.delta.sprintDeltaSec).toBe(-0.15);
  });
});
