import { describe, it, expect } from 'vitest';
import {
  isRotationApplied,
  sortRotationsChronologically,
  groupRotationsByQuarter,
  getThreeWayGroups,
  validateRotationPair,
  pendingRotations,
} from '../rotationHelpers';
import type { Rotation } from '../../types';

function rot(partial: Partial<Rotation> & Pick<Rotation, 'id'>): Rotation {
  return {
    planId: 'p1',
    quarter: 1,
    minute: 0,
    type: 'bench',
    outId: 'a',
    inId: 'b',
    out: 'A',
    inn: 'B',
    note: '',
    applied: false,
    status: 'scheduled',
    ...partial,
  };
}

describe('isRotationApplied', () => {
  it('detects applied flag or status', () => {
    expect(isRotationApplied(rot({ id: '1', applied: true }))).toBe(true);
    expect(isRotationApplied(rot({ id: '2', status: 'applied' }))).toBe(true);
    expect(isRotationApplied(rot({ id: '3' }))).toBe(false);
  });
});

describe('sortRotationsChronologically', () => {
  it('sorts by quarter then minute; untimed last within quarter', () => {
    const sorted = sortRotationsChronologically([
      rot({ id: 'c', quarter: 2, minute: 5 }),
      rot({ id: 'a', quarter: 1, minute: 10 }),
      rot({ id: 'b', quarter: 1, minute: 3 }),
      rot({ id: 'u', quarter: 1, minute: 0, isUntimed: true }),
    ]);
    expect(sorted.map((r) => r.id)).toEqual(['b', 'a', 'u', 'c']);
  });
});

describe('groupRotationsByQuarter', () => {
  it('groups and sorts within each quarter', () => {
    const groups = groupRotationsByQuarter([
      rot({ id: 'q2', quarter: 2, minute: 1 }),
      rot({ id: 'q1b', quarter: 1, minute: 8 }),
      rot({ id: 'q1a', quarter: 1, minute: 2 }),
    ]);
    expect(groups[1].map((r) => r.id)).toEqual(['q1a', 'q1b']);
    expect(groups[2].map((r) => r.id)).toEqual(['q2']);
  });
});

describe('getThreeWayGroups', () => {
  it('collects 3-way groups by groupId', () => {
    const map = getThreeWayGroups([
      rot({ id: '1', groupId: 'g1', groupType: '3-way' }),
      rot({ id: '2', groupId: 'g1', groupType: '3-way' }),
      rot({ id: '3', groupType: 'pair', groupId: 'g2' }),
    ]);
    expect(map.get('g1')?.length).toBe(2);
    expect(map.has('g2')).toBe(false);
  });
});

describe('validateRotationPair', () => {
  it('rejects missing or identical players', () => {
    expect(validateRotationPair({ outId: '', inId: 'b' }).ok).toBe(false);
    expect(validateRotationPair({ outId: 'a', inId: 'a' }).ok).toBe(false);
    expect(validateRotationPair({ outId: 'a', inId: 'b' }).ok).toBe(true);
  });
});

describe('pendingRotations', () => {
  it('filters out applied rotations', () => {
    const list = pendingRotations([
      rot({ id: '1', applied: true }),
      rot({ id: '2', status: 'scheduled' }),
    ]);
    expect(list.map((r) => r.id)).toEqual(['2']);
  });
});
