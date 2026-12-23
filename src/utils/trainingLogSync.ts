import { Player, SkillAssessment, TrainingSessionLog } from '../types';
import { calculateInterchangeIQGrade } from './interchangeIQRubric';

export interface LiveCombineSyncPayload {
  playerId: string;
  date: string;
  sprint20m?: string;
  agilityTime?: string;
  standingVerticalCm?: number;
  timeTrial2km?: string;
  yoyoLevel?: string;
  note?: string;
}

export function loadLocalTrainingLogs(teamId?: string): TrainingSessionLog[] {
  const key = `iiq_training_logs_${teamId || 'default'}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export function saveLocalTrainingLogs(teamId: string | undefined, logs: TrainingSessionLog[]) {
  const key = `iiq_training_logs_${teamId || 'default'}`;
  try {
    localStorage.setItem(key, JSON.stringify(logs));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Merges a combine metric recorded in Live Field Mode into the athlete's
 * Player Growth / SkillAssessment records without overwriting existing skill ratings.
 */
export function upsertLiveCombineAssessment(
  existingRecords: SkillAssessment[],
  players: Player[],
  payload: LiveCombineSyncPayload
): SkillAssessment[] {
  const player = players.find((p) => p.id === payload.playerId);
  const playerHistory = existingRecords
    .filter((r) => r.playerId === payload.playerId)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const latest = playerHistory[0];

  const existingSameDay = existingRecords.find(
    (r) =>
      r.playerId === payload.playerId &&
      r.date === payload.date &&
      r.seasonLabel === 'Live Training Session'
  );

  const gender = (player?.gender || latest?.gender || 'Female') as 'Male' | 'Female';
  const ageGroup = (player?.ageGroup || latest?.ageGroup || 'U16') as
    | 'U10'
    | 'U12'
    | 'U14'
    | 'U16'
    | 'U18'
    | 'Seniors';

  const baseRecord: SkillAssessment = existingSameDay
    ? { ...existingSameDay }
    : {
        id: `sa-live-${payload.playerId}-${Date.now()}`,
        playerId: payload.playerId,
        date: payload.date,
        seasonLabel: 'Live Training Session',
        isCombineTest: true,
        assessmentType: 'Combine Test',
        gender,
        ageGroup,
        timeTrial2km: latest?.timeTrial2km || '09:00',
        yoyoLevel: latest?.yoyoLevel || '14.0',
        sprint20m: latest?.sprint20m || '3.60s',
        agilityTime: latest?.agilityTime || '9.00s',
        standingVerticalCm: latest?.standingVerticalCm || 42,
        fitnessRating: latest?.fitnessRating || 6,
        preferredFoot: player?.preferredFoot || latest?.preferredFoot || 'Right',
        kickDistanceMeters: player?.kickDistanceMeters || latest?.kickDistanceMeters || 30,
        kickAccuracyRating: player?.kickAccuracyRating || latest?.kickAccuracyRating || 6,
        oppositeFootRating: player?.oppositeFootRating || latest?.oppositeFootRating || 5,
        handballRating: player?.handballRating || latest?.handballRating || 6,
        markingRating: player?.markingRating || latest?.markingRating || 6,
        tacklingRating: player?.tacklingRating || latest?.tacklingRating || 6,
        gameSenseRating: player?.gameSenseRating || latest?.gameSenseRating || 6,
        developmentGoals: latest?.developmentGoals || '',
        coachNotes: payload.note || '',
      };

  if (payload.sprint20m) baseRecord.sprint20m = payload.sprint20m;
  if (payload.agilityTime) baseRecord.agilityTime = payload.agilityTime;
  if (typeof payload.standingVerticalCm === 'number') {
    baseRecord.standingVerticalCm = payload.standingVerticalCm;
  }
  if (payload.timeTrial2km) baseRecord.timeTrial2km = payload.timeTrial2km;
  if (payload.yoyoLevel) baseRecord.yoyoLevel = payload.yoyoLevel;
  if (payload.note) {
    baseRecord.coachNotes = baseRecord.coachNotes
      ? `${baseRecord.coachNotes} | ${payload.note}`
      : payload.note;
  }

  const grade = calculateInterchangeIQGrade({
    sprint20m: baseRecord.sprint20m,
    agilityTime: baseRecord.agilityTime,
    standingVerticalCm: baseRecord.standingVerticalCm,
    timeTrial2km: baseRecord.timeTrial2km,
    yoyoLevel: baseRecord.yoyoLevel,
    fitnessRating: baseRecord.fitnessRating,
    kickAccuracyRating: baseRecord.kickAccuracyRating,
    oppositeFootRating: baseRecord.oppositeFootRating,
    handballRating: baseRecord.handballRating,
    markingRating: baseRecord.markingRating,
    tacklingRating: baseRecord.tacklingRating,
    gameSenseRating: baseRecord.gameSenseRating,
    gender,
    ageGroup,
  });

  baseRecord.overallInterchangeIqScore = grade.overallScore;
  baseRecord.overallRatingBadge = grade.overallTier.title as SkillAssessment['overallRatingBadge'];

  if (existingSameDay) {
    return existingRecords.map((r) => (r.id === existingSameDay.id ? baseRecord : r));
  }
  return [...existingRecords, baseRecord];
}
