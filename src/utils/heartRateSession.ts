import type {
  LiveActivityMetricEntry,
  Player,
  TrainingSessionLog,
} from '../types';

export type HeartRatePhase = 'work' | 'rest' | 'drill' | 'alert';
export type HeartRateSource = 'watch' | 'healthkit' | 'ble' | 'manual';

export interface HeartRateSample {
  id: string;
  bpm: number;
  timestampMs: number;
  source: HeartRateSource;
  drillId?: string;
  drillTitle?: string;
  phase?: HeartRatePhase;
  round?: number;
  playerId?: string;
  playerName?: string;
  planId?: string;
  planName?: string;
}

export interface HeartRateDrillSummary {
  drillId: string;
  drillTitle: string;
  sampleCount: number;
  avgBpm: number;
  maxBpm: number;
  minBpm: number;
}

export interface HeartRateSummary {
  count: number;
  currentBpm: number | null;
  avgBpm: number | null;
  maxBpm: number | null;
  minBpm: number | null;
  workAvgBpm: number | null;
  restAvgBpm: number | null;
  byDrill: HeartRateDrillSummary[];
}

export interface HeartRateZoneInfo {
  zone: 1 | 2 | 3 | 4 | 5;
  label: string;
  percentMax: number;
}

export function clampHeartRateBpm(raw: number): number | null {
  if (!Number.isFinite(raw)) return null;
  const rounded = Math.round(raw);
  if (rounded < 35 || rounded > 240) return null;
  return rounded;
}

export function classifyHeartRateZone(bpm: number, maxHr = 195): HeartRateZoneInfo {
  const safeMax = Math.max(120, Math.min(230, Math.round(maxHr)));
  const pct = Math.max(0, Math.min(100, Math.round((bpm / safeMax) * 100)));
  if (pct >= 90) return { zone: 5, label: 'Zone 5 · Max Sprint', percentMax: pct };
  if (pct >= 80) return { zone: 4, label: 'Zone 4 · Threshold', percentMax: pct };
  if (pct >= 70) return { zone: 3, label: 'Zone 3 · Tempo', percentMax: pct };
  if (pct >= 60) return { zone: 2, label: 'Zone 2 · Aerobic', percentMax: pct };
  return { zone: 1, label: 'Zone 1 · Recovery', percentMax: pct };
}

export function summarizeHeartRateSamples(samples: HeartRateSample[]): HeartRateSummary {
  const valid = samples
    .map((s) => ({ ...s, bpm: clampHeartRateBpm(s.bpm) }))
    .filter((s): s is HeartRateSample & { bpm: number } => s.bpm !== null)
    .sort((a, b) => a.timestampMs - b.timestampMs);

  if (valid.length === 0) {
    return {
      count: 0,
      currentBpm: null,
      avgBpm: null,
      maxBpm: null,
      minBpm: null,
      workAvgBpm: null,
      restAvgBpm: null,
      byDrill: [],
    };
  }

  let sum = 0;
  let maxBpm = valid[0].bpm;
  let minBpm = valid[0].bpm;
  let workSum = 0;
  let workCount = 0;
  let restSum = 0;
  let restCount = 0;

  const byDrillMap = new Map<
    string,
    { title: string; bpms: number[] }
  >();

  for (const s of valid) {
    sum += s.bpm;
    if (s.bpm > maxBpm) maxBpm = s.bpm;
    if (s.bpm < minBpm) minBpm = s.bpm;

    if (s.phase === 'work') {
      workSum += s.bpm;
      workCount += 1;
    } else if (s.phase === 'rest') {
      restSum += s.bpm;
      restCount += 1;
    }

    const dId = (s.drillId || 'session').trim() || 'session';
    const dTitle = (s.drillTitle || 'Running Session').trim() || 'Running Session';
    const bucket = byDrillMap.get(dId) || { title: dTitle, bpms: [] };
    bucket.bpms.push(s.bpm);
    if (s.drillTitle) bucket.title = s.drillTitle;
    byDrillMap.set(dId, bucket);
  }

  const byDrill: HeartRateDrillSummary[] = Array.from(byDrillMap.entries()).map(
    ([drillId, info]) => {
      const total = info.bpms.reduce((acc, v) => acc + v, 0);
      return {
        drillId,
        drillTitle: info.title,
        sampleCount: info.bpms.length,
        avgBpm: Math.round(total / info.bpms.length),
        maxBpm: Math.max(...info.bpms),
        minBpm: Math.min(...info.bpms),
      };
    }
  );

  return {
    count: valid.length,
    currentBpm: valid[valid.length - 1].bpm,
    avgBpm: Math.round(sum / valid.length),
    maxBpm,
    minBpm,
    workAvgBpm: workCount > 0 ? Math.round(workSum / workCount) : null,
    restAvgBpm: restCount > 0 ? Math.round(restSum / restCount) : null,
    byDrill,
  };
}

function formatLocalYmdFromMs(tsMs: number): string {
  const d = new Date(Number.isFinite(tsMs) && tsMs > 0 ? tsMs : Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildPlayerHeartRateTrainingEntries(params: {
  player: Player;
  samples: HeartRateSample[];
  workoutTitle: string;
  planId?: string;
  planName?: string;
  recordedAt?: number;
  sessionId?: string;
}): LiveActivityMetricEntry[] {
  const summary = summarizeHeartRateSamples(params.samples);
  if (summary.count === 0 || summary.avgBpm === null || summary.maxBpm === null || summary.minBpm === null) {
    return [];
  }

  const now = params.recordedAt ?? Date.now();
  const entries: LiveActivityMetricEntry[] = [];

  const splitParts: string[] = [];
  if (params.planName) splitParts.push(`Plan: ${params.planName}`);
  if (summary.workAvgBpm !== null) splitParts.push(`Work Avg: ${summary.workAvgBpm} bpm`);
  if (summary.restAvgBpm !== null) splitParts.push(`Rest Avg: ${summary.restAvgBpm} bpm`);
  splitParts.push(`Range: ${summary.minBpm}–${summary.maxBpm} bpm`);
  splitParts.push(`${summary.count} readings`);

  entries.push({
    id: params.sessionId
      ? `hr-summary-${params.player.id}-${params.sessionId}`
      : `hr-summary-${params.player.id}-${now}`,
    category: 'running',
    activityKey: 'heart_rate',
    label: `${params.workoutTitle} · Heart Rate`,
    drillId: summary.byDrill.length === 1 ? summary.byDrill[0].drillId : undefined,
    playerId: params.player.id,
    playerName: params.player.name,
    playerNumber: params.player.number,
    value: `${summary.avgBpm} avg / ${summary.maxBpm} peak`,
    numericValue: summary.avgBpm,
    unit: 'bpm',
    tags: [
      ...(params.sessionId ? [`session:${params.sessionId}`] : []),
      ...(params.planId ? [`plan:${params.planId}`] : []),
      ...(params.planName ? [params.planName] : []),
    ],
    note: splitParts.join(' · '),
    recordedAt: now,
  });

  if (summary.byDrill.length > 1) {
    summary.byDrill.forEach((drillSummary, idx) => {
      entries.push({
        id: params.sessionId
          ? `hr-drill-${params.player.id}-${drillSummary.drillId}-${params.sessionId}-${idx}`
          : `hr-drill-${params.player.id}-${drillSummary.drillId}-${now}-${idx}`,
        category: 'running',
        activityKey: 'heart_rate_drill',
        label: `${drillSummary.drillTitle} · Heart Rate`,
        drillId: drillSummary.drillId,
        playerId: params.player.id,
        playerName: params.player.name,
        playerNumber: params.player.number,
        value: `${drillSummary.avgBpm} avg / ${drillSummary.maxBpm} peak`,
        numericValue: drillSummary.avgBpm,
        unit: 'bpm',
        tags: [
          ...(params.sessionId ? [`session:${params.sessionId}`] : []),
          ...(params.planName ? [params.planName] : []),
        ],
        note: `Min ${drillSummary.minBpm} bpm · ${drillSummary.sampleCount} samples`,
        recordedAt: now,
      });
    });
  }

  return entries;
}

export function upsertPlayerHeartRateSessionLog(params: {
  trainingLogs: TrainingSessionLog[];
  teamId?: string;
  teamName?: string;
  coachName?: string;
  date?: string;
  planId?: string;
  planName?: string;
  workoutTitle: string;
  player: Player;
  samples: HeartRateSample[];
  extraEntries?: LiveActivityMetricEntry[];
  recordedAt?: number;
  sessionId?: string;
}): TrainingSessionLog[] {
  const sampleTimestampMs =
    params.recordedAt ??
    (params.samples.length > 0 ? params.samples[params.samples.length - 1].timestampMs : undefined) ??
    Date.now();
  const targetDate = params.date || formatLocalYmdFromMs(sampleTimestampMs);
  const resolvedTeamId = params.teamId || 'default';
  const now = Date.now();

  if (params.sessionId) {
    const sessionTag = `session:${params.sessionId}`;
    const alreadySaved = params.trainingLogs.some((log) =>
      log.entries.some((entry) => Array.isArray(entry.tags) && entry.tags.includes(sessionTag))
    );
    if (alreadySaved) {
      return params.trainingLogs;
    }
  }

  const hrEntries = buildPlayerHeartRateTrainingEntries({
    player: params.player,
    samples: params.samples,
    workoutTitle: params.workoutTitle,
    planId: params.planId,
    planName: params.planName,
    recordedAt: sampleTimestampMs,
    sessionId: params.sessionId,
  });

  const combinedNew = [...hrEntries, ...(params.extraEntries || [])];
  if (combinedNew.length === 0) return params.trainingLogs;

  const existingIdx = params.trainingLogs.findIndex(
    (log) =>
      log.date === targetDate &&
      (log.teamId || 'default') === resolvedTeamId &&
      ((params.planId && log.planId === params.planId) || (!params.planId && !log.planId))
  );

  if (existingIdx >= 0) {
    const existing = params.trainingLogs[existingIdx];
    const nextLog: TrainingSessionLog = {
      ...existing,
      planId: existing.planId || params.planId,
      entries: [...combinedNew, ...existing.entries],
      updatedAt: now,
    };
    return params.trainingLogs.map((log, idx) => (idx === existingIdx ? nextLog : log));
  }

  const createdLog: TrainingSessionLog = {
    id: `session-hr-${now}`,
    teamId: resolvedTeamId,
    date: targetDate,
    title: params.planName
      ? `${params.planName} · ${params.player.name}`
      : `${params.workoutTitle} (${params.teamName || 'Squad'})`,
    planId: params.planId,
    coachName: params.coachName || 'Coach',
    sessionNote: `Connected Athlete: #${params.player.number || '-'} ${params.player.name}${
      params.planName ? ` · Plan: ${params.planName}` : ''
    }`,
    entries: combinedNew,
    createdAt: sampleTimestampMs,
    updatedAt: now,
  };

  return [createdLog, ...params.trainingLogs];
}

export interface WatchHeartRateSummaryEventInput {
  sessionId?: string;
  startedAtMs?: number;
  endedAtMs?: number;
  timestampMs?: number;
  drillId?: string;
  drillTitle?: string;
  playerId?: string;
  playerName?: string;
  playerNumber?: string;
  planId?: string;
  planName?: string;
  samples?: {
    bpm: number;
    timestampMs: number;
    drillId?: string;
    drillTitle?: string;
    phase?: HeartRatePhase;
    round?: number;
  }[];
}

export function applyWatchHeartRateSummaryEventsToLogs(params: {
  events: WatchHeartRateSummaryEventInput[];
  trainingLogs: TrainingSessionLog[];
  players: Player[];
  fallbackPlayer?: Player | null;
  teamId?: string;
  teamName?: string;
  coachName?: string;
  fallbackPlanId?: string;
  fallbackPlanName?: string;
  fallbackWorkoutTitle?: string;
}): {
  nextLogs: TrainingSessionLog[];
  savedSessionCount: number;
  acknowledgedSessionIds: string[];
} {
  let updatedLogs = params.trainingLogs;
  let savedSessionCount = 0;
  const acknowledgedSessionIds: string[] = [];

  for (const ev of params.events) {
    const targetPlayer: Player | null =
      (ev.playerId ? params.players.find((p) => p.id === ev.playerId) : undefined) ||
      params.fallbackPlayer ||
      (ev.playerName
        ? {
            id: ev.playerId || `watch-player-${Date.now()}`,
            name: ev.playerName,
            nick: ev.playerName,
            number: ev.playerNumber || '-',
            positions: [],
            primaryZone: 'MID',
            status: 'available',
            active: 0,
            bench: 0,
            note: '',
          }
        : null);

    if (!targetPlayer) continue;

    const rawSamples = Array.isArray(ev.samples) ? ev.samples : [];
    const mappedSamples: HeartRateSample[] = rawSamples
      .map((pt, idx): HeartRateSample | null => {
        const bpm = clampHeartRateBpm(pt.bpm);
        if (bpm === null) return null;
        return {
          id: `watch-sum-${pt.timestampMs || Date.now()}-${idx}`,
          bpm,
          timestampMs: pt.timestampMs || ev.endedAtMs || ev.timestampMs || Date.now(),
          source: 'watch',
          drillId: pt.drillId || ev.drillId,
          drillTitle: pt.drillTitle || ev.drillTitle || params.fallbackWorkoutTitle,
          phase: pt.phase || 'work',
          round: pt.round,
          playerId: targetPlayer.id,
          playerName: targetPlayer.name,
          planId: ev.planId || params.fallbackPlanId,
          planName: ev.planName || params.fallbackPlanName,
        };
      })
      .filter((item): item is HeartRateSample => item !== null);

    if (mappedSamples.length === 0) {
      if (ev.sessionId) acknowledgedSessionIds.push(ev.sessionId);
      continue;
    }

    const prevRef = updatedLogs;
    updatedLogs = upsertPlayerHeartRateSessionLog({
      trainingLogs: updatedLogs,
      teamId: params.teamId,
      teamName: params.teamName,
      coachName: params.coachName,
      planId: ev.planId || params.fallbackPlanId,
      planName: ev.planName || params.fallbackPlanName,
      workoutTitle: ev.drillTitle || params.fallbackWorkoutTitle || 'Watch Workout',
      player: targetPlayer,
      samples: mappedSamples,
      recordedAt: ev.endedAtMs || ev.timestampMs || mappedSamples[mappedSamples.length - 1].timestampMs,
      sessionId: ev.sessionId,
    });
    if (updatedLogs !== prevRef) {
      savedSessionCount += 1;
    }
    if (ev.sessionId) {
      acknowledgedSessionIds.push(ev.sessionId);
    }
  }

  return {
    nextLogs: updatedLogs,
    savedSessionCount,
    acknowledgedSessionIds,
  };
}

export function parseBleHeartRateMeasurement(dataView: DataView): number | null {
  if (!dataView || dataView.byteLength < 2) return null;
  const flags = dataView.getUint8(0);
  const isUint16 = (flags & 0x01) !== 0;
  const raw = isUint16 && dataView.byteLength >= 3
    ? dataView.getUint16(1, true)
    : dataView.getUint8(1);
  return clampHeartRateBpm(raw);
}

export function isWebBluetoothHeartRateSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export interface BleHeartRateConnection {
  deviceName: string;
  disconnect: () => void;
}

export async function connectBluetoothHeartRateMonitor(
  onBpm: (bpm: number) => void,
  onDisconnected?: () => void
): Promise<BleHeartRateConnection> {
  if (!isWebBluetoothHeartRateSupported()) {
    throw new Error('Bluetooth Heart Rate pairing requires a supported browser or iOS Watch.');
  }

  const bt = (navigator as unknown as {
    bluetooth: {
      requestDevice: (opts: { filters: { services: (number | string)[] }[] }) => Promise<{
        name?: string;
        addEventListener: (ev: string, cb: () => void) => void;
        gatt?: {
          connected: boolean;
          disconnect: () => void;
          connect: () => Promise<{
            getPrimaryService: (service: number | string) => Promise<{
              getCharacteristic: (char: number | string) => Promise<{
                startNotifications: () => Promise<unknown>;
                addEventListener: (ev: string, cb: (e: Event) => void) => void;
              }>;
            }>;
          }>;
        };
      }>;
    };
  }).bluetooth;

  const device = await bt.requestDevice({
    filters: [{ services: [0x180d] }],
  });

  if (!device.gatt) {
    throw new Error('Heart rate monitor GATT profile unavailable.');
  }

  const server = await device.gatt.connect();
  const service = await server.getPrimaryService(0x180d);
  const characteristic = await service.getCharacteristic(0x2a37);

  characteristic.addEventListener('characteristicvaluechanged', (event: Event) => {
    const target = event.target as unknown as { value?: DataView };
    if (!target?.value) return;
    const bpm = parseBleHeartRateMeasurement(target.value);
    if (bpm !== null) {
      onBpm(bpm);
    }
  });

  device.addEventListener('gattserverdisconnected', () => {
    onDisconnected?.();
  });

  await characteristic.startNotifications();

  return {
    deviceName: device.name || 'HR Monitor',
    disconnect: () => {
      try {
        if (device.gatt?.connected) {
          device.gatt.disconnect();
        }
      } catch {
        // Ignore disconnect errors
      }
    },
  };
}
