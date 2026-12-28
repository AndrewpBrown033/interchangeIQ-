import type { TrainingPlan } from '../types';

export function renamePlanInList(
  plans: TrainingPlan[],
  planId: string,
  rawName: string
): TrainingPlan[] {
  const trimmed = rawName.trim();
  if (!trimmed) return plans;
  return plans.map((p) => (p.id === planId ? { ...p, name: trimmed } : p));
}

export function addDrillToPlanList(
  plans: TrainingPlan[],
  planId: string,
  drillId: string
): TrainingPlan[] {
  return plans.map((p) => {
    if (p.id !== planId) return p;
    if (p.drills.includes(drillId)) return p;
    return { ...p, drills: [...p.drills, drillId] };
  });
}

export function removeDrillAtIndexFromPlanList(
  plans: TrainingPlan[],
  planId: string,
  index: number
): TrainingPlan[] {
  return plans.map((p) => {
    if (p.id !== planId) return p;
    if (index < 0 || index >= p.drills.length) return p;
    const nextDrills = [...p.drills];
    nextDrills.splice(index, 1);
    return { ...p, drills: nextDrills };
  });
}

export function reorderDrillInPlanList(
  plans: TrainingPlan[],
  planId: string,
  fromIndex: number,
  toIndex: number
): TrainingPlan[] {
  return plans.map((p) => {
    if (p.id !== planId) return p;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= p.drills.length ||
      toIndex >= p.drills.length ||
      fromIndex === toIndex
    ) {
      return p;
    }
    const nextDrills = [...p.drills];
    const [moved] = nextDrills.splice(fromIndex, 1);
    nextDrills.splice(toIndex, 0, moved);
    return { ...p, drills: nextDrills };
  });
}
