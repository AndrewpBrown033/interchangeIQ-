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
};

export function sanitizeDrillList(drillsList: DrillLike[] | null | undefined) {
  return (drillsList || []).map((drill) => ({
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
  }));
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
