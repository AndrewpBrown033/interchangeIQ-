import type { TrainingSessionLog } from '../types';

export interface WeeklyProgressBucket {
  weekStart: string; // YYYY-MM-DD (Monday)
  weekLabel: string; // e.g. "Dec 21"
  sessionCount: number;
  // Heart rate metrics (BPM)
  hrSessionCount: number;
  avgHrBpm: number | null;
  peakHrBpm: number | null;
  workAvgHrBpm: number | null;
  restAvgHrBpm: number | null;
  // Speed & shuttle metrics
  speedEntryCount: number;
  bestSprint20mSec: number | null;
  avgSprint20mSec: number | null;
  avgShuttleSec: number | null;
  bestShuttleSec: number | null;
  beatCapPct: number | null;
}

export interface WeeklyProgressDelta {
  latestWeek: WeeklyProgressBucket | null;
  previousWeek: WeeklyProgressBucket | null;
  hrAvgDelta: number | null; // latest - prev (bpm)
  hrPeakDelta: number | null;
  sprintDeltaSec: number | null; // latest - prev (negative = faster)
  shuttleDeltaSec: number | null; // latest - prev (negative = faster)
}

export interface WeeklyProgressSeries {
  buckets: WeeklyProgressBucket[];
  delta: WeeklyProgressDelta;
  totalHrEntries: number;
  totalSpeedEntries: number;
}

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getMondayWeekStart(dateStr: string): string {
  const parts = dateStr.trim().slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return getMondayWeekStart(new Date().toISOString().slice(0, 10));
  }
  const [y, m, d] = parts;
  const utc = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(utc.getTime())) {
    return dateStr.slice(0, 10);
  }
  const day = utc.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = day === 0 ? -6 : 1 - day;
  utc.setUTCDate(utc.getUTCDate() + offsetToMonday);
  return utc.toISOString().slice(0, 10);
}

export function formatWeekLabel(weekStart: string): string {
  const parts = weekStart.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return weekStart;
  const [, m, d] = parts;
  const monthName = MONTH_ABBR[Math.max(0, Math.min(11, m - 1))] || '';
  return `${monthName} ${d}`;
}

export function parseClockOrSeconds(raw?: string | number | null): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  }
  if (!raw) return null;
  const str = String(raw).trim();
  const mmSsMatch = str.match(/(\d+)\s*:\s*(\d{1,2})/);
  if (mmSsMatch) {
    const mins = parseInt(mmSsMatch[1], 10);
    const secs = parseInt(mmSsMatch[2], 10);
    if (Number.isFinite(mins) && Number.isFinite(secs)) {
      return mins * 60 + secs;
    }
  }
  const numMatch = str.match(/(\d+(?:\.\d+)?)/);
  if (!numMatch) return null;
  const val = parseFloat(numMatch[1]);
  return Number.isFinite(val) && val > 0 ? val : null;
}

export function parseHeartRateNoteFields(
  value?: string,
  note?: string,
  numericValue?: number
): {
  avgBpm: number | null;
  peakBpm: number | null;
  workAvgBpm: number | null;
  restAvgBpm: number | null;
} {
  let avgBpm: number | null =
    typeof numericValue === 'number' && numericValue >= 35 && numericValue <= 240
      ? Math.round(numericValue)
      : null;
  let peakBpm: number | null = null;
  let workAvgBpm: number | null = null;
  let restAvgBpm: number | null = null;

  const valStr = value || '';
  const avgMatch = valStr.match(/(\d{2,3})\s*avg/i);
  if (avgMatch && avgBpm === null) {
    avgBpm = parseInt(avgMatch[1], 10);
  }
  const peakMatch = valStr.match(/(\d{2,3})\s*peak/i);
  if (peakMatch) {
    peakBpm = parseInt(peakMatch[1], 10);
  }

  const noteStr = note || '';
  const workMatch = noteStr.match(/Work Avg:\s*(\d{2,3})\s*bpm/i);
  if (workMatch) {
    workAvgBpm = parseInt(workMatch[1], 10);
  }
  const restMatch = noteStr.match(/Rest Avg:\s*(\d{2,3})\s*bpm/i);
  if (restMatch) {
    restAvgBpm = parseInt(restMatch[1], 10);
  }
  const rangeMatch = noteStr.match(/Range:\s*(\d{2,3})[–-](\d{2,3})\s*bpm/i);
  if (rangeMatch && peakBpm === null) {
    peakBpm = parseInt(rangeMatch[2], 10);
  }

  if (peakBpm === null && avgBpm !== null) {
    peakBpm = avgBpm;
  }

  return { avgBpm, peakBpm, workAvgBpm, restAvgBpm };
}

export function parseShuttleIntervalMetrics(
  value?: string,
  note?: string,
  numericValue?: number
): {
  splitSeconds: number[];
  avgSplitSec: number | null;
  bestSplitSec: number | null;
  beatCapPct: number | null;
} {
  const splitSeconds: number[] = [];
  if (note) {
    const splitRegex = /R\d+:\s*(\d+:\d{1,2}|\d+(?:\.\d+)?s?)/gi;
    let m: RegExpExecArray | null;
    while ((m = splitRegex.exec(note)) !== null) {
      const sec = parseClockOrSeconds(m[1]);
      if (sec !== null && sec >= 3 && sec <= 1200) {
        splitSeconds.push(sec);
      }
    }
  }

  let avgSplitSec: number | null =
    splitSeconds.length > 0
      ? Number((splitSeconds.reduce((a, b) => a + b, 0) / splitSeconds.length).toFixed(1))
      : typeof numericValue === 'number' && numericValue >= 3 && numericValue <= 1200
        ? Number(numericValue.toFixed(1))
        : null;

  const bestSplitSec: number | null =
    splitSeconds.length > 0 ? Math.min(...splitSeconds) : avgSplitSec;

  let beatCapPct: number | null = null;
  const valStr = value || '';
  const shuttlesMatch = valStr.match(/(\d+)\s*\/\s*(\d+)\s*shuttles.*?\((\d+)\s*under/i);
  if (shuttlesMatch) {
    const marked = parseInt(shuttlesMatch[1], 10);
    const beat = parseInt(shuttlesMatch[3], 10);
    if (marked > 0) {
      beatCapPct = Math.round((beat / marked) * 100);
    }
  }

  return { splitSeconds, avgSplitSec, bestSplitSec, beatCapPct };
}

export function generateContiguousWeeks(
  endWeekStart: string,
  weekCount: number
): string[] {
  const safeCount = Math.max(2, Math.min(26, Math.round(weekCount)));
  const parts = endWeekStart.split('-').map(Number);
  const endDate =
    parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
      : new Date();

  const weeks: string[] = [];
  for (let i = safeCount - 1; i >= 0; i--) {
    const d = new Date(endDate.getTime());
    d.setUTCDate(d.getUTCDate() - i * 7);
    weeks.push(d.toISOString().slice(0, 10));
  }
  return weeks;
}

export function buildWeeklyProgressSeries(params: {
  trainingLogs: TrainingSessionLog[];
  playerId?: string | null;
  weeksCount?: number;
  referenceDate?: string;
}): WeeklyProgressSeries {
  const { trainingLogs, playerId, weeksCount = 8, referenceDate } = params;

  const allDates = trainingLogs
    .map((l) => l.date)
    .filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d))
    .sort();
  const latestLogDate = allDates.length > 0 ? allDates[allDates.length - 1] : undefined;
  const anchorDate = referenceDate || latestLogDate || new Date().toISOString().slice(0, 10);
  const endWeek = getMondayWeekStart(anchorDate);
  const weekKeys = generateContiguousWeeks(endWeek, weeksCount);

  interface Accumulator {
    sessionIds: Set<string>;
    hrAvgVals: number[];
    hrPeakVals: number[];
    hrWorkVals: number[];
    hrRestVals: number[];
    sprint20mVals: number[];
    shuttleAvgVals: number[];
    shuttleBestVals: number[];
    beatCapVals: number[];
    hrEntries: number;
    speedEntries: number;
  }

  const map = new Map<string, Accumulator>();
  weekKeys.forEach((wk) => {
    map.set(wk, {
      sessionIds: new Set<string>(),
      hrAvgVals: [],
      hrPeakVals: [],
      hrWorkVals: [],
      hrRestVals: [],
      sprint20mVals: [],
      shuttleAvgVals: [],
      shuttleBestVals: [],
      beatCapVals: [],
      hrEntries: 0,
      speedEntries: 0,
    });
  });

  let totalHrEntries = 0;
  let totalSpeedEntries = 0;

  for (const log of trainingLogs) {
    if (!log.date) continue;
    const wk = getMondayWeekStart(log.date);
    const acc = map.get(wk);
    if (!acc) continue;

    for (const entry of log.entries) {
      if (playerId && entry.playerId && entry.playerId !== playerId) {
        continue;
      }
      if (playerId && !entry.playerId) {
        continue;
      }

      if (entry.activityKey === 'heart_rate' || entry.activityKey === 'heart_rate_drill') {
        const parsedHr = parseHeartRateNoteFields(entry.value, entry.note, entry.numericValue);
        if (parsedHr.avgBpm !== null) {
          acc.sessionIds.add(log.id);
          acc.hrAvgVals.push(parsedHr.avgBpm);
          if (parsedHr.peakBpm !== null) acc.hrPeakVals.push(parsedHr.peakBpm);
          if (parsedHr.workAvgBpm !== null) acc.hrWorkVals.push(parsedHr.workAvgBpm);
          if (parsedHr.restAvgBpm !== null) acc.hrRestVals.push(parsedHr.restAvgBpm);
          acc.hrEntries += 1;
          totalHrEntries += 1;
        }
      } else if (entry.activityKey === 'sprint_20m') {
        const sec = parseClockOrSeconds(entry.numericValue ?? entry.value);
        if (sec !== null && sec >= 1.8 && sec <= 12.0) {
          acc.sessionIds.add(log.id);
          acc.sprint20mVals.push(Number(sec.toFixed(2)));
          acc.speedEntries += 1;
          totalSpeedEntries += 1;
        }
      } else if (entry.activityKey === 'shuttle_intervals') {
        const parsedShuttle = parseShuttleIntervalMetrics(entry.value, entry.note, entry.numericValue);
        if (parsedShuttle.avgSplitSec !== null || parsedShuttle.beatCapPct !== null) {
          acc.sessionIds.add(log.id);
          if (parsedShuttle.avgSplitSec !== null) {
            acc.shuttleAvgVals.push(parsedShuttle.avgSplitSec);
          }
          if (parsedShuttle.bestSplitSec !== null) {
            acc.shuttleBestVals.push(parsedShuttle.bestSplitSec);
          }
          if (parsedShuttle.beatCapPct !== null) {
            acc.beatCapVals.push(parsedShuttle.beatCapPct);
          }
          acc.speedEntries += 1;
          totalSpeedEntries += 1;
        }
      }
    }
  }

  const avgInt = (arr: number[]): number | null =>
    arr.length > 0 ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null;
  const avgFixed = (arr: number[], digits = 2): number | null =>
    arr.length > 0
      ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(digits))
      : null;

  const buckets: WeeklyProgressBucket[] = weekKeys.map((wk) => {
    const acc = map.get(wk)!;
    return {
      weekStart: wk,
      weekLabel: formatWeekLabel(wk),
      sessionCount: acc.sessionIds.size,
      hrSessionCount: acc.hrEntries,
      avgHrBpm: avgInt(acc.hrAvgVals),
      peakHrBpm: acc.hrPeakVals.length > 0 ? Math.max(...acc.hrPeakVals) : null,
      workAvgHrBpm: avgInt(acc.hrWorkVals),
      restAvgHrBpm: avgInt(acc.hrRestVals),
      speedEntryCount: acc.speedEntries,
      bestSprint20mSec:
        acc.sprint20mVals.length > 0 ? Math.min(...acc.sprint20mVals) : null,
      avgSprint20mSec: avgFixed(acc.sprint20mVals, 2),
      avgShuttleSec: avgFixed(acc.shuttleAvgVals, 1),
      bestShuttleSec:
        acc.shuttleBestVals.length > 0 ? Math.min(...acc.shuttleBestVals) : null,
      beatCapPct: avgInt(acc.beatCapVals),
    };
  });

  // Compute deltas from last active week to the prior active week
  const activeHrWeeks = buckets.filter((b) => b.avgHrBpm !== null);
  const latestHr = activeHrWeeks.length >= 1 ? activeHrWeeks[activeHrWeeks.length - 1] : null;
  const prevHr = activeHrWeeks.length >= 2 ? activeHrWeeks[activeHrWeeks.length - 2] : null;

  const activeSprintWeeks = buckets.filter((b) => b.bestSprint20mSec !== null);
  const latestSprint =
    activeSprintWeeks.length >= 1 ? activeSprintWeeks[activeSprintWeeks.length - 1] : null;
  const prevSprint =
    activeSprintWeeks.length >= 2 ? activeSprintWeeks[activeSprintWeeks.length - 2] : null;

  const activeShuttleWeeks = buckets.filter((b) => b.avgShuttleSec !== null);
  const latestShuttle =
    activeShuttleWeeks.length >= 1 ? activeShuttleWeeks[activeShuttleWeeks.length - 1] : null;
  const prevShuttle =
    activeShuttleWeeks.length >= 2 ? activeShuttleWeeks[activeShuttleWeeks.length - 2] : null;

  const activeAnyWeeks = buckets.filter((b) => b.hrSessionCount > 0 || b.speedEntryCount > 0);
  const latestWeek =
    activeAnyWeeks.length >= 1 ? activeAnyWeeks[activeAnyWeeks.length - 1] : null;
  const previousWeek =
    activeAnyWeeks.length >= 2 ? activeAnyWeeks[activeAnyWeeks.length - 2] : null;

  return {
    buckets,
    delta: {
      latestWeek,
      previousWeek,
      hrAvgDelta:
        latestHr?.avgHrBpm != null && prevHr?.avgHrBpm != null
          ? latestHr.avgHrBpm - prevHr.avgHrBpm
          : null,
      hrPeakDelta:
        latestHr?.peakHrBpm != null && prevHr?.peakHrBpm != null
          ? latestHr.peakHrBpm - prevHr.peakHrBpm
          : null,
      sprintDeltaSec:
        latestSprint?.bestSprint20mSec != null && prevSprint?.bestSprint20mSec != null
          ? Number((latestSprint.bestSprint20mSec - prevSprint.bestSprint20mSec).toFixed(2))
          : null,
      shuttleDeltaSec:
        latestShuttle?.avgShuttleSec != null && prevShuttle?.avgShuttleSec != null
          ? Number((latestShuttle.avgShuttleSec - prevShuttle.avgShuttleSec).toFixed(1))
          : null,
    },
    totalHrEntries,
    totalSpeedEntries,
  };
}
