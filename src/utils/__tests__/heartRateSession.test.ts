import { describe, expect, it } from 'vitest';
import type { Player, TrainingSessionLog } from '../../types';
import {
  applyWatchHeartRateSummaryEventsToLogs,
  buildPlayerHeartRateTrainingEntries,
  clampHeartRateBpm,
  classifyHeartRateZone,
  parseBleHeartRateMeasurement,
  summarizeHeartRateSamples,
  upsertPlayerHeartRateSessionLog,
  type HeartRateSample,
} from '../heartRateSession';

const SAMPLE_PLAYER: Player = {
  id: 'p-7',
  name: 'Mia Chen',
  nick: 'Mia',
  number: '7',
  positions: ['MID'],
  primaryZone: 'MID',
  status: 'available',
  active: 0,
  bench: 0,
  note: '',
};

describe('heartRateSession helpers', () => {
  it('validates realistic BPM bounds cleanly', () => {
    expect(clampHeartRateBpm(164.4)).toBe(164);
    expect(clampHeartRateBpm(30)).toBeNull();
    expect(clampHeartRateBpm(260)).toBeNull();
    expect(clampHeartRateBpm(Number.NaN)).toBeNull();
  });

  it('classifies AFL training HR zones correctly', () => {
    expect(classifyHeartRateZone(182, 195).zone).toBe(5);
    expect(classifyHeartRateZone(162, 195).zone).toBe(4);
    expect(classifyHeartRateZone(142, 195).zone).toBe(3);
    expect(classifyHeartRateZone(122, 195).zone).toBe(2);
    expect(classifyHeartRateZone(105, 195).zone).toBe(1);
  });

  it('summarizes work vs rest HR and per-drill breakdown', () => {
    const samples: HeartRateSample[] = [
      {
        id: '1',
        bpm: 170,
        timestampMs: 1000,
        source: 'watch',
        drillId: 'afl-speed-t-drill-box',
        drillTitle: '6. T-Drill Explosive Cuts',
        phase: 'work',
      },
      {
        id: '2',
        bpm: 180,
        timestampMs: 2000,
        source: 'watch',
        drillId: 'afl-speed-t-drill-box',
        drillTitle: '6. T-Drill Explosive Cuts',
        phase: 'work',
      },
      {
        id: '3',
        bpm: 140,
        timestampMs: 3000,
        source: 'watch',
        drillId: 'afl-speed-t-drill-box',
        drillTitle: '6. T-Drill Explosive Cuts',
        phase: 'rest',
      },
    ];

    const summary = summarizeHeartRateSamples(samples);
    expect(summary.count).toBe(3);
    expect(summary.currentBpm).toBe(140);
    expect(summary.avgBpm).toBe(163);
    expect(summary.maxBpm).toBe(180);
    expect(summary.minBpm).toBe(140);
    expect(summary.workAvgBpm).toBe(175);
    expect(summary.restAvgBpm).toBe(140);
    expect(summary.byDrill).toHaveLength(1);
    expect(summary.byDrill[0].drillId).toBe('afl-speed-t-drill-box');
  });

  it('parses both 8-bit and 16-bit BLE GATT Heart Rate Measurement packets', () => {
    const buf8 = new ArrayBuffer(2);
    const dv8 = new DataView(buf8);
    dv8.setUint8(0, 0x00);
    dv8.setUint8(1, 158);
    expect(parseBleHeartRateMeasurement(dv8)).toBe(158);

    const buf16 = new ArrayBuffer(3);
    const dv16 = new DataView(buf16);
    dv16.setUint8(0, 0x01);
    dv16.setUint16(1, 184, true);
    expect(parseBleHeartRateMeasurement(dv16)).toBe(184);
  });

  it('records connected player heart rate metrics into a TrainingSessionLog synced with planId', () => {
    const samples: HeartRateSample[] = [
      {
        id: 's1',
        bpm: 172,
        timestampMs: 1000,
        source: 'watch',
        drillId: 'afl-speed-t-drill-box',
        drillTitle: '6. T-Drill Explosive Cuts',
        phase: 'work',
      },
      {
        id: 's2',
        bpm: 146,
        timestampMs: 2000,
        source: 'watch',
        drillId: 'afl-speed-t-drill-box',
        drillTitle: '6. T-Drill Explosive Cuts',
        phase: 'rest',
      },
    ];

    const entries = buildPlayerHeartRateTrainingEntries({
      player: SAMPLE_PLAYER,
      samples,
      workoutTitle: '6. T-Drill Explosive Cuts',
      planId: 'plan-speed-1',
      planName: 'Speed Session',
      recordedAt: 5000,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0].playerId).toBe('p-7');
    expect(entries[0].playerName).toBe('Mia Chen');
    expect(entries[0].activityKey).toBe('heart_rate');
    expect(entries[0].numericValue).toBe(159);
    expect(entries[0].unit).toBe('bpm');

    const initialLogs: TrainingSessionLog[] = [];
    const nextLogs = upsertPlayerHeartRateSessionLog({
      trainingLogs: initialLogs,
      teamId: 'team-u16',
      teamName: 'U16 Girls',
      coachName: 'Coach Sam',
      date: '2026-12-28',
      planId: 'plan-speed-1',
      planName: 'Speed Session',
      workoutTitle: '6. T-Drill Explosive Cuts',
      player: SAMPLE_PLAYER,
      samples,
    });

    expect(nextLogs).toHaveLength(1);
    expect(nextLogs[0].planId).toBe('plan-speed-1');
    expect(nextLogs[0].entries[0].playerId).toBe('p-7');
    expect(nextLogs[0].sessionNote).toContain('Mia Chen');
  });

  it('deduplicates deferred offline Watch workouts by sessionId and attributes original date', () => {
    const yesterdayMs = new Date(2026, 11, 20, 16, 30, 0).getTime();
    const samples: HeartRateSample[] = [
      {
        id: 'off-1',
        bpm: 168,
        timestampMs: yesterdayMs,
        source: 'watch',
        drillId: 'solo-30min-running-block',
        drillTitle: 'Solo 30-Min Running & Repeat Tempo',
        phase: 'work',
      },
    ];

    const first = upsertPlayerHeartRateSessionLog({
      trainingLogs: [],
      teamId: 'team-u16',
      planId: 'tp_solo_8wk_running_kicking',
      planName: '8-Week Solo Plan',
      workoutTitle: 'Solo 30-Min Running & Repeat Tempo',
      player: SAMPLE_PLAYER,
      samples,
      recordedAt: yesterdayMs,
      sessionId: 'watch-offline-uuid-1',
    });

    expect(first).toHaveLength(1);
    expect(first[0].date).toBe('2026-12-20');
    expect(first[0].entries[0].tags).toContain('session:watch-offline-uuid-1');

    // Re-draining the same sessionId must be an idempotent no-op
    const second = upsertPlayerHeartRateSessionLog({
      trainingLogs: first,
      teamId: 'team-u16',
      planId: 'tp_solo_8wk_running_kicking',
      planName: '8-Week Solo Plan',
      workoutTitle: 'Solo 30-Min Running & Repeat Tempo',
      player: SAMPLE_PLAYER,
      samples,
      recordedAt: yesterdayMs,
      sessionId: 'watch-offline-uuid-1',
    });

    expect(second).toBe(first);
    expect(second[0].entries).toHaveLength(1);
  });

  it('applies batch deferred Watch summaries with player matching, fallback resolution, and sessionId ack dedupe', () => {
    const day1Ms = new Date(2026, 11, 21, 17, 0, 0).getTime();
    const day2Ms = new Date(2026, 11, 23, 17, 30, 0).getTime();

    const firstPass = applyWatchHeartRateSummaryEventsToLogs({
      events: [
        {
          sessionId: 'watch-batch-1',
          endedAtMs: day1Ms,
          playerId: 'p-7',
          planId: 'tp_solo_8wk_running_kicking',
          planName: '8-Week Solo Running + Kicking',
          drillId: 'solo-30min-running-block',
          drillTitle: 'Solo 30-Min Running & Repeat Tempo',
          samples: [
            { bpm: 162, timestampMs: day1Ms - 60000, phase: 'work' },
            { bpm: 138, timestampMs: day1Ms - 30000, phase: 'rest' },
          ],
        },
        {
          sessionId: 'watch-batch-2',
          endedAtMs: day2Ms,
          playerName: 'Alex Mercer',
          playerNumber: '12',
          drillId: 'afl-speed-t-drill-box',
          drillTitle: '6. T-Drill Explosive Cuts',
          samples: [
            { bpm: 174, timestampMs: day2Ms - 10000, phase: 'work' },
          ],
        },
      ],
      trainingLogs: [],
      players: [SAMPLE_PLAYER],
      teamId: 'team-u16',
      teamName: 'U16 Girls',
      coachName: 'Coach Sam',
      fallbackPlanId: 'tp-default',
      fallbackPlanName: 'Default Plan',
    });

    expect(firstPass.savedSessionCount).toBe(2);
    expect(firstPass.acknowledgedSessionIds).toEqual(['watch-batch-1', 'watch-batch-2']);
    expect(firstPass.nextLogs).toHaveLength(2);

    const logByDate = new Map(firstPass.nextLogs.map((l) => [l.date, l]));
    expect(logByDate.get('2026-12-21')?.entries[0].playerId).toBe('p-7');
    expect(logByDate.get('2026-12-23')?.entries[0].playerName).toBe('Alex Mercer');
    expect(logByDate.get('2026-12-23')?.planId).toBe('tp-default');

    // Second pass with same sessionIds must save 0 new sessions while still returning IDs to ACK
    const secondPass = applyWatchHeartRateSummaryEventsToLogs({
      events: [
        {
          sessionId: 'watch-batch-1',
          endedAtMs: day1Ms,
          playerId: 'p-7',
          samples: [{ bpm: 162, timestampMs: day1Ms - 60000, phase: 'work' }],
        },
      ],
      trainingLogs: firstPass.nextLogs,
      players: [SAMPLE_PLAYER],
      teamId: 'team-u16',
    });

    expect(secondPass.savedSessionCount).toBe(0);
    expect(secondPass.nextLogs).toBe(firstPass.nextLogs);
    expect(secondPass.acknowledgedSessionIds).toEqual(['watch-batch-1']);
  });
});
