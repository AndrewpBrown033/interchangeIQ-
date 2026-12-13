import type { Rotation } from '../types';

/**
 * Pure helpers for rotation planning. Keep UI components thin by moving
 * validation and grouping logic here as it is extracted from screens.
 */

export function isRotationApplied(rotation: Pick<Rotation, 'applied' | 'status'>): boolean {
  return rotation.applied === true || rotation.status === 'applied';
}

export function sortRotationsChronologically(rotations: Rotation[]): Rotation[] {
  return [...rotations].sort((a, b) => {
    if (a.quarter !== b.quarter) return a.quarter - b.quarter;
    if (a.isUntimed && !b.isUntimed) return 1;
    if (!a.isUntimed && b.isUntimed) return -1;
    return (a.minute || 0) - (b.minute || 0);
  });
}

export function groupRotationsByQuarter(rotations: Rotation[]): Record<number, Rotation[]> {
  const groups: Record<number, Rotation[]> = {};
  for (const r of rotations) {
    const q = r.quarter || 1;
    if (!groups[q]) groups[q] = [];
    groups[q].push(r);
  }
  for (const q of Object.keys(groups)) {
    groups[Number(q)] = sortRotationsChronologically(groups[Number(q)]);
  }
  return groups;
}

/** Rotations that form a 3-way swap share groupId + groupType === '3-way'. */
export function getThreeWayGroups(rotations: Rotation[]): Map<string, Rotation[]> {
  const map = new Map<string, Rotation[]>();
  for (const r of rotations) {
    if (r.groupType === '3-way' && r.groupId) {
      const list = map.get(r.groupId) || [];
      list.push(r);
      map.set(r.groupId, list);
    }
  }
  return map;
}

export function validateRotationPair(
  rotation: Pick<Rotation, 'outId' | 'inId' | 'outSlot' | 'inSlot'>
): { ok: boolean; reason?: string } {
  if (!rotation.outId || !rotation.inId) {
    return { ok: false, reason: 'Both out and in player ids are required.' };
  }
  if (rotation.outId === rotation.inId) {
    return { ok: false, reason: 'Cannot rotate a player with themselves.' };
  }
  return { ok: true };
}

export function pendingRotations(rotations: Rotation[]): Rotation[] {
  return rotations.filter((r) => !isRotationApplied(r));
}
