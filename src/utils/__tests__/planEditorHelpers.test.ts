import { describe, expect, it } from 'vitest';
import type { TrainingPlan } from '../../types';
import {
  addDrillToPlanList,
  removeDrillAtIndexFromPlanList,
  renamePlanInList,
  reorderDrillInPlanList,
} from '../planEditorHelpers';

const INITIAL_PLANS: TrainingPlan[] = [
  { id: 'p1', name: 'Tuesday Speed', drills: ['d1', 'd2', 'd3'] },
  { id: 'p2', name: 'Thursday Skills', drills: ['d4'] },
];

describe('planEditorHelpers', () => {
  it('renames only the targeted plan and ignores blank names', () => {
    const renamed = renamePlanInList(INITIAL_PLANS, 'p1', '  Tuesday Sprint & Kicking  ');
    expect(renamed[0].name).toBe('Tuesday Sprint & Kicking');
    expect(renamed[1].name).toBe('Thursday Skills');

    expect(renamePlanInList(INITIAL_PLANS, 'p1', '   ')).toBe(INITIAL_PLANS);
  });

  it('adds unique drills and removes by index cleanly', () => {
    const added = addDrillToPlanList(INITIAL_PLANS, 'p1', 'd5');
    expect(added[0].drills).toEqual(['d1', 'd2', 'd3', 'd5']);

    // Duplicate drill id should not duplicate
    const deduped = addDrillToPlanList(added, 'p1', 'd2');
    expect(deduped[0].drills).toEqual(['d1', 'd2', 'd3', 'd5']);

    const removed = removeDrillAtIndexFromPlanList(deduped, 'p1', 1);
    expect(removed[0].drills).toEqual(['d1', 'd3', 'd5']);
  });

  it('reorders drills up and down safely within bounds', () => {
    const movedDown = reorderDrillInPlanList(INITIAL_PLANS, 'p1', 0, 2);
    expect(movedDown[0].drills).toEqual(['d2', 'd3', 'd1']);

    const outOfBounds = reorderDrillInPlanList(INITIAL_PLANS, 'p1', 0, 10);
    expect(outOfBounds[0].drills).toEqual(['d1', 'd2', 'd3']);
  });
});
