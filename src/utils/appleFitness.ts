import { Capacitor, registerPlugin } from '@capacitor/core';

export type AppleFitnessActivityType =
  | 'running'
  | 'walking'
  | 'hiit'
  | 'strength'
  | 'football'
  | 'other';

export interface AppleFitnessWorkout {
  id: string;
  activityType: AppleFitnessActivityType;
  activityLabel: string;
  startDate: string;
  endDate: string;
  durationSec: number;
  distanceMeters: number;
  caloriesKcal: number;
  paceMinPerKm: number;
  sourceName: string;
}

export interface AppleFitnessTodaySummary {
  steps: number;
  distanceMeters: number;
}

export interface SaveAppleFitnessWorkoutInput {
  activityType: AppleFitnessActivityType;
  startDate: string;
  endDate: string;
  durationSec: number;
  distanceMeters?: number;
  caloriesKcal?: number;
  title?: string;
  notes?: string;
}

export interface GpsTrackPoint {
  lat: number;
  lon: number;
  ele?: number;
  timestampMs: number;
}

export interface AppleFitnessHeartRateSample {
  bpm: number;
  timestampMs: number;
  startDate: string;
  sourceName: string;
}

export interface AppleFitnessHeartRateResult {
  samples: AppleFitnessHeartRateSample[];
  avgBpm: number;
  maxBpm: number;
  minBpm: number;
}

interface AppleFitnessNativePlugin {
  isAvailable(): Promise<{ available: boolean }>;
  requestAuthorization(): Promise<{ authorized: boolean; reason?: string }>;
  getTodaySummary(): Promise<AppleFitnessTodaySummary>;
  getWorkouts(options?: { days?: number; limit?: number }): Promise<{ workouts: AppleFitnessWorkout[] }>;
  saveWorkout(options: SaveAppleFitnessWorkoutInput): Promise<{ saved: boolean; workoutId: string; title?: string }>;
  getHeartRateSamples(options?: {
    startDate?: string;
    endDate?: string;
    limit?: number;
  }): Promise<AppleFitnessHeartRateResult>;
}

const AppleFitnessNative = registerPlugin<AppleFitnessNativePlugin>('AppleFitness');

export function isIOSCapacitorShell(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
}

export async function isAppleFitnessAvailable(): Promise<boolean> {
  if (!isIOSCapacitorShell()) return false;
  try {
    const res = await AppleFitnessNative.isAvailable();
    return Boolean(res?.available);
  } catch {
    return false;
  }
}

export async function requestAppleFitnessPermission(): Promise<{ authorized: boolean; reason?: string }> {
  if (!isIOSCapacitorShell()) {
    return {
      authorized: false,
      reason: 'Direct Apple HealthKit sync requires the InterchangeIQ iOS app. You can still record runs/walks here or import Apple Health / GPX files.',
    };
  }
  try {
    return await AppleFitnessNative.requestAuthorization();
  } catch (err) {
    return {
      authorized: false,
      reason: err instanceof Error ? err.message : 'Apple Health authorization failed.',
    };
  }
}

export async function fetchAppleFitnessTodaySummary(): Promise<AppleFitnessTodaySummary | null> {
  if (!isIOSCapacitorShell()) return null;
  try {
    return await AppleFitnessNative.getTodaySummary();
  } catch {
    return null;
  }
}

export async function fetchAppleFitnessWorkouts(days = 30, limit = 30): Promise<AppleFitnessWorkout[]> {
  if (!isIOSCapacitorShell()) return [];
  try {
    const res = await AppleFitnessNative.getWorkouts({ days, limit });
    return Array.isArray(res?.workouts) ? res.workouts : [];
  } catch {
    return [];
  }
}

export async function saveWorkoutToAppleFitness(
  payload: SaveAppleFitnessWorkoutInput
): Promise<{ saved: boolean; workoutId?: string; error?: string }> {
  if (!isIOSCapacitorShell()) {
    return { saved: false, error: 'Apple HealthKit write requires the InterchangeIQ iOS app.' };
  }
  try {
    const res = await AppleFitnessNative.saveWorkout(payload);
    return { saved: Boolean(res?.saved), workoutId: res?.workoutId };
  } catch (err) {
    return {
      saved: false,
      error: err instanceof Error ? err.message : 'Could not write workout to Apple Fitness.',
    };
  }
}

export async function fetchAppleFitnessHeartRateSamples(
  startDate?: string,
  endDate?: string,
  limit = 400
): Promise<AppleFitnessHeartRateResult> {
  if (!isIOSCapacitorShell()) {
    return { samples: [], avgBpm: 0, maxBpm: 0, minBpm: 0 };
  }
  try {
    const res = await AppleFitnessNative.getHeartRateSamples({
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
      limit,
    });
    return {
      samples: Array.isArray(res?.samples) ? res.samples : [],
      avgBpm: Number(res?.avgBpm) || 0,
      maxBpm: Number(res?.maxBpm) || 0,
      minBpm: Number(res?.minBpm) || 0,
    };
  } catch {
    return { samples: [], avgBpm: 0, maxBpm: 0, minBpm: 0 };
  }
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function estimateCaloriesKcal(
  activityType: AppleFitnessActivityType,
  durationSec: number,
  distanceMeters = 0,
  weightKg = 70
): number {
  const hours = Math.max(0, durationSec) / 3600;
  const distKm = Math.max(0, distanceMeters) / 1000;
  if (distKm > 0.05 && (activityType === 'running' || activityType === 'walking')) {
    const factor = activityType === 'running' ? 1.036 : 0.72;
    return Math.max(1, Math.round(weightKg * distKm * factor));
  }
  const metMap: Record<AppleFitnessActivityType, number> = {
    running: 9.8,
    walking: 3.8,
    hiit: 8.5,
    strength: 5.5,
    football: 8.0,
    other: 6.0,
  };
  return Math.max(1, Math.round(metMap[activityType] * weightKg * hours));
}

export function formatDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatPaceMinPerKm(durationSec: number, distanceMeters: number): string {
  if (distanceMeters < 50 || durationSec <= 0) return '--:-- /km';
  const paceMins = durationSec / 60 / (distanceMeters / 1000);
  if (!Number.isFinite(paceMins) || paceMins <= 0 || paceMins > 60) return '--:-- /km';
  const wholeMins = Math.floor(paceMins);
  const secs = Math.round((paceMins - wholeMins) * 60);
  const adjMins = secs === 60 ? wholeMins + 1 : wholeMins;
  const adjSecs = secs === 60 ? 0 : secs;
  return `${adjMins}:${String(adjSecs).padStart(2, '0')} /km`;
}

export function buildGpxWorkoutXml(params: {
  title: string;
  activityType: AppleFitnessActivityType;
  startDate: string;
  endDate: string;
  points: GpsTrackPoint[];
}): string {
  const safeName = params.title.replace(/[<>&'"]/g, '');
  const gpxPoints = params.points
    .map((pt) => {
      const eleTag = typeof pt.ele === 'number' ? `<ele>${pt.ele.toFixed(1)}</ele>` : '';
      return `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lon.toFixed(6)}">${eleTag}<time>${new Date(pt.timestampMs).toISOString()}</time></trkpt>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="InterchangeIQ" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${safeName}</name>
    <time>${params.startDate}</time>
  </metadata>
  <trk>
    <name>${safeName}</name>
    <type>${params.activityType}</type>
    <trkseg>
${gpxPoints}
    </trkseg>
  </trk>
</gpx>`;
}

function mapAppleHealthActivityRaw(raw: string): { key: AppleFitnessActivityType; label: string } {
  const lower = raw.toLowerCase();
  if (lower.includes('running') || lower.includes('trackandfield')) return { key: 'running', label: 'Run' };
  if (lower.includes('walking') || lower.includes('hiking')) return { key: 'walking', label: 'Walk' };
  if (lower.includes('highintensity') || lower.includes('hiit')) return { key: 'hiit', label: 'HIIT' };
  if (lower.includes('strength') || lower.includes('core')) return { key: 'strength', label: 'Strength' };
  if (lower.includes('australianfootball') || lower.includes('soccer') || lower.includes('football')) {
    return { key: 'football', label: 'AFL / Field' };
  }
  return { key: 'other', label: 'Workout' };
}

function parseXmlAttr(tag: string, attr: string): string | undefined {
  const match = tag.match(new RegExp(`${attr}\\s*=\\s*"([^"]*)"`, 'i'));
  return match ? match[1] : undefined;
}

/**
 * Parses workouts exported from Apple Health (export.xml) or standard .gpx route files.
 */
export function parseAppleHealthOrGpxWorkouts(
  rawText: string,
  fileName = 'workout'
): AppleFitnessWorkout[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const workouts: AppleFitnessWorkout[] = [];

  // 1. Apple Health export.xml <Workout ...> tags
  const workoutTags = trimmed.match(/<Workout\b[^>]*>/gi) || [];
  workoutTags.forEach((tag, idx) => {
    const rawType = parseXmlAttr(tag, 'workoutActivityType') || 'other';
    const mapped = mapAppleHealthActivityRaw(rawType);
    const startRaw = parseXmlAttr(tag, 'startDate');
    const endRaw = parseXmlAttr(tag, 'endDate');
    const durationVal = parseFloat(parseXmlAttr(tag, 'duration') || '0');
    const durationUnit = (parseXmlAttr(tag, 'durationUnit') || 'min').toLowerCase();
    const durationSec = durationUnit.startsWith('s')
      ? durationVal
      : durationUnit.startsWith('hr')
      ? durationVal * 3600
      : durationVal * 60;

    const distVal = parseFloat(parseXmlAttr(tag, 'totalDistance') || '0');
    const distUnit = (parseXmlAttr(tag, 'totalDistanceUnit') || 'km').toLowerCase();
    const distanceMeters =
      distUnit === 'm'
        ? distVal
        : distUnit === 'mi'
        ? distVal * 1609.344
        : distVal * 1000;

    const energyVal = parseFloat(parseXmlAttr(tag, 'totalEnergyBurned') || '0');
    const sourceName = parseXmlAttr(tag, 'sourceName') || 'Apple Health';
    const startIso = startRaw ? new Date(startRaw).toISOString() : new Date().toISOString();
    const endIso = endRaw
      ? new Date(endRaw).toISOString()
      : new Date(new Date(startIso).getTime() + durationSec * 1000).toISOString();
    const paceMinPerKm =
      distanceMeters > 50 && durationSec > 0
        ? durationSec / 60 / (distanceMeters / 1000)
        : 0;

    if (durationSec > 0) {
      workouts.push({
        id: `ah-xml-${idx}-${startIso}`,
        activityType: mapped.key,
        activityLabel: mapped.label,
        startDate: startIso,
        endDate: endIso,
        durationSec,
        distanceMeters: Number.isFinite(distanceMeters) ? distanceMeters : 0,
        caloriesKcal: Number.isFinite(energyVal) ? Math.round(energyVal) : 0,
        paceMinPerKm,
        sourceName,
      });
    }
  });

  if (workouts.length > 0) {
    return workouts
      .sort((a, b) => new Date(b.endDate).getTime() - new Date(a.endDate).getTime())
      .slice(0, 50);
  }

  // 2. Standard GPX file (<trkpt lat="..." lon="...">...</trkpt>)
  const trkNameMatch = trimmed.match(/<trk>[\s\S]*?<name>([^<]+)<\/name>/i);
  const trkTypeMatch = trimmed.match(/<trk>[\s\S]*?<type>([^<]+)<\/type>/i);
  const trkPtRegex = /<trkpt\b[^>]*lat="([^"]+)"[^>]*lon="([^"]+)"[^>]*>([\s\S]*?)<\/trkpt>/gi;

  const points: { lat: number; lon: number; timeMs?: number }[] = [];
  let match: RegExpExecArray | null;
  while ((match = trkPtRegex.exec(trimmed)) !== null) {
    const lat = parseFloat(match[1]);
    const lon = parseFloat(match[2]);
    const timeMatch = match[3].match(/<time>([^<]+)<\/time>/i);
    const timeMs = timeMatch ? Date.parse(timeMatch[1]) : undefined;
    if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
      points.push({ lat, lon, timeMs: timeMs && !Number.isNaN(timeMs) ? timeMs : undefined });
    }
  }

  if (points.length >= 2) {
    let totalDist = 0;
    for (let i = 1; i < points.length; i++) {
      totalDist += haversineDistanceMeters(
        points[i - 1].lat,
        points[i - 1].lon,
        points[i].lat,
        points[i].lon
      );
    }
    const timed = points.filter((p) => typeof p.timeMs === 'number');
    const startMs = timed.length >= 2 ? timed[0].timeMs! : Date.now() - 1800000;
    const endMs = timed.length >= 2 ? timed[timed.length - 1].timeMs! : Date.now();
    const durationSec = Math.max(1, (endMs - startMs) / 1000);
    const mapped = mapAppleHealthActivityRaw(trkTypeMatch?.[1] || trkNameMatch?.[1] || fileName);
    const calories = estimateCaloriesKcal(mapped.key, durationSec, totalDist);
    const paceMinPerKm = totalDist > 50 ? durationSec / 60 / (totalDist / 1000) : 0;

    workouts.push({
      id: `gpx-${startMs}`,
      activityType: mapped.key,
      activityLabel: trkNameMatch?.[1]?.trim() || mapped.label,
      startDate: new Date(startMs).toISOString(),
      endDate: new Date(endMs).toISOString(),
      durationSec,
      distanceMeters: Math.round(totalDist),
      caloriesKcal: calories,
      paceMinPerKm,
      sourceName: 'GPX Import',
    });
  }

  return workouts;
}
