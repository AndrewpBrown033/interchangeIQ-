import { describe, it, expect } from 'vitest';
import {
  haversineDistanceMeters,
  estimateCaloriesKcal,
  formatDurationClock,
  formatPaceMinPerKm,
  buildGpxWorkoutXml,
  parseAppleHealthOrGpxWorkouts,
} from '../appleFitness';

describe('appleFitness helpers', () => {
  it('calculates haversine distance accurately for ~1km segment', () => {
    const dist = haversineDistanceMeters(-37.8136, 144.9631, -37.8226, 144.9631);
    expect(dist).toBeGreaterThan(990);
    expect(dist).toBeLessThan(1010);
  });

  it('estimates running and walking calories sensibly', () => {
    const runKcal = estimateCaloriesKcal('running', 1500, 5000, 70);
    const walkKcal = estimateCaloriesKcal('walking', 3600, 5000, 70);
    expect(runKcal).toBeGreaterThan(walkKcal);
    expect(runKcal).toBeGreaterThan(300);
  });

  it('formats duration clock and pace per km', () => {
    expect(formatDurationClock(125)).toBe('02:05');
    expect(formatDurationClock(3661)).toBe('1:01:01');
    expect(formatPaceMinPerKm(300, 1000)).toBe('5:00 /km');
    expect(formatPaceMinPerKm(10, 20)).toBe('--:-- /km');
  });

  it('parses Apple Health export.xml workouts', () => {
    const xml = `
      <HealthData>
        <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="22.5" durationUnit="min" totalDistance="4.5" totalDistanceUnit="km" totalEnergyBurned="320" sourceName="Apple Watch" startDate="2026-12-20T07:00:00+11:00" endDate="2026-12-20T07:22:30+11:00" />
        <Workout workoutActivityType="HKWorkoutActivityTypeWalking" duration="30" durationUnit="min" totalDistance="2.4" totalDistanceUnit="km" totalEnergyBurned="140" sourceName="iPhone" startDate="2026-12-21T08:00:00+11:00" endDate="2026-12-21T08:30:00+11:00" />
      </HealthData>
    `;
    const parsed = parseAppleHealthOrGpxWorkouts(xml, 'export.xml');
    expect(parsed).toHaveLength(2);
    expect(parsed[0].activityType).toBe('walking'); // sorted newest first
    expect(parsed[0].distanceMeters).toBe(2400);
    expect(parsed[1].activityType).toBe('running');
    expect(parsed[1].durationSec).toBe(1350);
    expect(parsed[1].distanceMeters).toBe(4500);
    expect(parsed[1].paceMinPerKm).toBeCloseTo(5.0, 2);
  });

  it('builds and parses GPX workout files', () => {
    const gpx = buildGpxWorkoutXml({
      title: 'Morning 1km Run',
      activityType: 'running',
      startDate: '2026-12-22T07:00:00.000Z',
      endDate: '2026-12-22T07:05:00.000Z',
      points: [
        { lat: -37.8136, lon: 144.9631, timestampMs: Date.parse('2026-12-22T07:00:00.000Z') },
        { lat: -37.8226, lon: 144.9631, timestampMs: Date.parse('2026-12-22T07:05:00.000Z') },
      ],
    });
    const parsed = parseAppleHealthOrGpxWorkouts(gpx, 'morning.gpx');
    expect(parsed).toHaveLength(1);
    expect(parsed[0].activityType).toBe('running');
    expect(parsed[0].activityLabel).toBe('Morning 1km Run');
    expect(parsed[0].durationSec).toBe(300);
    expect(parsed[0].distanceMeters).toBeGreaterThan(990);
    expect(parsed[0].distanceMeters).toBeLessThan(1010);
  });
});
