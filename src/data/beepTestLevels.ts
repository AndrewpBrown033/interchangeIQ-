export interface BeepTestLevelSpec {
  level: number;
  shuttles: number;
  speedKmh: number;
  shuttleSeconds: number;
  cumulativeShuttlesBefore: number;
  levelDurationSeconds: number;
}

// Standard 20m Multi-Stage Fitness Test (Leger & Lambert / Australian Sports Commission)
const RAW_BEEP_LEVELS: { level: number; shuttles: number; speedKmh: number }[] = [
  { level: 1, shuttles: 7, speedKmh: 8.5 },
  { level: 2, shuttles: 8, speedKmh: 9.0 },
  { level: 3, shuttles: 8, speedKmh: 9.5 },
  { level: 4, shuttles: 9, speedKmh: 10.0 },
  { level: 5, shuttles: 9, speedKmh: 10.5 },
  { level: 6, shuttles: 10, speedKmh: 11.0 },
  { level: 7, shuttles: 10, speedKmh: 11.5 },
  { level: 8, shuttles: 11, speedKmh: 12.0 },
  { level: 9, shuttles: 11, speedKmh: 12.5 },
  { level: 10, shuttles: 11, speedKmh: 13.0 },
  { level: 11, shuttles: 12, speedKmh: 13.5 },
  { level: 12, shuttles: 12, speedKmh: 14.0 },
  { level: 13, shuttles: 13, speedKmh: 14.5 },
  { level: 14, shuttles: 13, speedKmh: 15.0 },
  { level: 15, shuttles: 13, speedKmh: 15.5 },
  { level: 16, shuttles: 14, speedKmh: 16.0 },
  { level: 17, shuttles: 14, speedKmh: 16.5 },
  { level: 18, shuttles: 15, speedKmh: 17.0 },
  { level: 19, shuttles: 15, speedKmh: 17.5 },
  { level: 20, shuttles: 16, speedKmh: 18.0 },
  { level: 21, shuttles: 16, speedKmh: 18.5 },
];

export const BEEP_TEST_LEVELS: BeepTestLevelSpec[] = (() => {
  let cumulative = 0;
  return RAW_BEEP_LEVELS.map((row) => {
    const shuttleSeconds = Number(((20 / (row.speedKmh / 3.6))).toFixed(2));
    const levelDurationSeconds = Number((shuttleSeconds * row.shuttles).toFixed(2));
    const spec: BeepTestLevelSpec = {
      level: row.level,
      shuttles: row.shuttles,
      speedKmh: row.speedKmh,
      shuttleSeconds,
      cumulativeShuttlesBefore: cumulative,
      levelDurationSeconds,
    };
    cumulative += row.shuttles;
    return spec;
  });
})();

export function getBeepLevelSpec(level: number): BeepTestLevelSpec {
  return (
    BEEP_TEST_LEVELS.find((l) => l.level === level) ||
    BEEP_TEST_LEVELS[0]
  );
}

/**
 * Estimates VO2 max (ml/kg/min) using the Ramsbottom et al. (1988)
 * 20m shuttle run table correlation.
 */
export function estimateBeepVo2Max(level: number, completedShuttlesInLevel: number): number {
  const spec = getBeepLevelSpec(level);
  const fraction = Math.max(0, Math.min(1, completedShuttlesInLevel / spec.shuttles));
  const continuousLevel = level + fraction;
  const vo2 = 12.2 + 3.46 * continuousLevel;
  return Number(vo2.toFixed(1));
}

/**
 * Formats a completed Beep Test score string such as "10.4" (Level 10, 4 shuttles).
 */
export function formatBeepScore(level: number, shuttle: number): string {
  return `${level}.${shuttle}`;
}

export function getTotalCompletedShuttles(
  level: number,
  shuttleInLevel: number,
  startLevel = 1
): number {
  const currentSpec = getBeepLevelSpec(level);
  const startSpec = getBeepLevelSpec(startLevel);
  return Math.max(
    0,
    currentSpec.cumulativeShuttlesBefore + shuttleInLevel - startSpec.cumulativeShuttlesBefore
  );
}
