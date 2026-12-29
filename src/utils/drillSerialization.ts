/**
 * Firestore rejects nested arrays, so drill `steps: [string, string][]`
 * must be converted to `{ title, content }[]` on write and back on read.
 * Extracted from App.tsx so serialization stays consistent everywhere.
 */

export type DrillLike = {
  id?: string;
  title?: string;
  cat?: string;
  mins?: number;
  players?: string;
  overview?: string;
  coachingNote?: string;
  drillType?: string;
  focusPoints?: string[];
  equipment?: string[];
  diagram?: unknown;
  steps?: unknown;
  runningConfig?: {
    activityType?: string;
    workSeconds?: number;
    recoverySeconds?: number;
    rounds?: number;
    distanceMeters?: number;
    warmupSeconds?: number;
    cooldownSeconds?: number;
  } | null;
  authorUid?: string;
  authorName?: string;
  teamId?: string;
  teamName?: string;
  visibility?: 'shared' | 'team';
  updatedAt?: number;
};

export function sanitizeDrillList(drillsList: DrillLike[] | null | undefined) {
  return (drillsList || []).map((drill) => {
    const base: Record<string, unknown> = {
      id: drill.id || '',
      title: drill.title || '',
      cat: drill.cat || 'General',
      mins: Number(drill.mins) || 10,
      players: drill.players || 'Custom',
      overview: drill.overview || '',
      coachingNote: drill.coachingNote || '',
      drillType: drill.drillType || 'standard',
      focusPoints: Array.isArray(drill.focusPoints) ? drill.focusPoints : [],
      equipment: Array.isArray(drill.equipment) ? drill.equipment : [],
      diagram: drill.diagram || null,
      steps: (Array.isArray(drill.steps) ? drill.steps : []).map((step: any) => {
        if (Array.isArray(step)) {
          return { title: step[0] || '', content: step[1] || '' };
        }
        if (step && typeof step === 'object') {
          return { title: step.title || '', content: step.content || '' };
        }
        return { title: '', content: '' };
      }),
    };
    if (drill.runningConfig && typeof drill.runningConfig === 'object') {
      base.runningConfig = {
        activityType: drill.runningConfig.activityType || 'Outdoor Run',
        workSeconds: Number(drill.runningConfig.workSeconds) || 45,
        recoverySeconds: Number(drill.runningConfig.recoverySeconds) || 30,
        rounds: Number(drill.runningConfig.rounds) || 6,
        ...(typeof drill.runningConfig.distanceMeters === 'number'
          ? { distanceMeters: drill.runningConfig.distanceMeters }
          : {}),
        ...(typeof drill.runningConfig.warmupSeconds === 'number'
          ? { warmupSeconds: drill.runningConfig.warmupSeconds }
          : {}),
        ...(typeof drill.runningConfig.cooldownSeconds === 'number'
          ? { cooldownSeconds: drill.runningConfig.cooldownSeconds }
          : {}),
      };
    }
    if (drill.authorUid) base.authorUid = drill.authorUid;
    if (drill.authorName) base.authorName = drill.authorName;
    if (drill.teamId) base.teamId = drill.teamId;
    if (drill.teamName) base.teamName = drill.teamName;
    if (drill.visibility) base.visibility = drill.visibility;
    if (typeof drill.updatedAt === 'number') base.updatedAt = drill.updatedAt;
    return base;
  });
}

export function parseDrillList(drillsList: DrillLike[] | null | undefined) {
  return (drillsList || []).map((d) => ({
    id: d.id,
    title: d.title || '',
    cat: d.cat || 'General',
    mins: Number(d.mins) || 10,
    players: d.players || 'Custom',
    overview: d.overview || '',
    coachingNote: d.coachingNote || undefined,
    drillType: d.drillType || undefined,
    focusPoints: Array.isArray(d.focusPoints) ? d.focusPoints : undefined,
    equipment: Array.isArray(d.equipment) ? d.equipment : undefined,
    diagram: d.diagram || undefined,
    runningConfig: d.runningConfig || undefined,
    authorUid: d.authorUid || undefined,
    authorName: d.authorName || undefined,
    teamId: d.teamId || undefined,
    teamName: d.teamName || undefined,
    visibility: d.visibility || undefined,
    updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : undefined,
    steps: Array.isArray(d.steps)
      ? d.steps.map((step: any): [string, string] => {
          if (Array.isArray(step)) {
            return [step[0] || '', step[1] || ''];
          }
          if (step && typeof step === 'object') {
            return [step.title || '', step.content || ''];
          }
          return ['', ''];
        })
      : ([['Step', '']] as [string, string][]),
  }));
}
