import { describe, it, expect } from 'vitest';
import { sanitizeDrillList, parseDrillList } from '../drillSerialization';

describe('drillSerialization', () => {
  it('round-trips steps between tuple and object forms', () => {
    const original = [
      {
        id: 'd1',
        title: 'Handball Square',
        cat: 'Skills',
        mins: 12,
        players: '8+',
        overview: 'Quick hands',
        coachingNote: 'Eyes up',
        drillType: 'continuous_loop' as const,
        focusPoints: ['Hands', 'Talk'],
        equipment: ['Balls', 'Cones'],
        diagram: { surface: 'aussie' },
        steps: [
          ['Setup', 'Four cones'],
          ['Go', 'Handball around'],
        ] as [string, string][],
      },
    ];

    const forFirestore = sanitizeDrillList(original);
    expect(forFirestore[0].steps[0]).toEqual({ title: 'Setup', content: 'Four cones' });
    expect(forFirestore[0].diagram).toEqual({ surface: 'aussie' });
    expect(forFirestore[0].focusPoints).toEqual(['Hands', 'Talk']);

    const back = parseDrillList(forFirestore);
    expect(back[0].steps).toEqual([
      ['Setup', 'Four cones'],
      ['Go', 'Handball around'],
    ]);
    expect(back[0].title).toBe('Handball Square');
    expect(back[0].diagram).toEqual({ surface: 'aussie' });
  });

  it('handles empty input', () => {
    expect(sanitizeDrillList(null)).toEqual([]);
    expect(parseDrillList(undefined)).toEqual([]);
  });
});
