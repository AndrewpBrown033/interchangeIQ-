import { describe, expect, it } from 'vitest';
import type { Drill } from '../../types';
import { filterDrills, matchesDrillSearch } from '../drillSearch';

const SAMPLE_DRILLS: Drill[] = [
  {
    id: 'solo-kick-target-bins',
    title: 'Solo 4-Zone Target Kicking',
    cat: 'Kicking',
    mins: 8,
    players: '1 player (Solo)',
    focusPoints: ['Ball drop precision'],
    overview: 'Hit left and right short targets before resetting.',
    coachingNote: 'Keep eyes over the ball drop.',
    steps: [['Step 1', 'Mark bins at 20m and 30m']],
  },
  {
    id: 'afl-speed-t-drill-box',
    title: '6. T-Drill Explosive Cuts',
    cat: 'Speed & Agility',
    mins: 10,
    players: '6–12 players',
    focusPoints: ['Deceleration & lateral burst'],
    overview: '25s work / 45s rest high-tempo agility box.',
    coachingNote: 'Stay low through the T-cone turn.',
    steps: [['Step 1', 'Sprint forward 10m']],
  },
  {
    id: 'solo-30min-running-block',
    title: 'Solo 30-Min Running & Repeat Tempo',
    cat: 'Running',
    mins: 30,
    players: '1 player (Solo)',
    focusPoints: ['Aerobic base & shuttle repeatability'],
    overview: 'Progressive 30-minute conditioning block.',
    coachingNote: 'Hold steady stride cadence.',
    steps: [['Step 1', 'Warmup jog 5 mins']],
  },
];

describe('drillSearch helpers', () => {
  it('matches multi-word queries across title, category, focusPoints, notes, steps, and players', () => {
    expect(matchesDrillSearch(SAMPLE_DRILLS[0], 'solo kicking')).toBe(true);
    expect(matchesDrillSearch(SAMPLE_DRILLS[0], 'ball drop bins')).toBe(true);
    expect(matchesDrillSearch(SAMPLE_DRILLS[1], 't-drill agility')).toBe(true);
    expect(matchesDrillSearch(SAMPLE_DRILLS[2], '30m solo')).toBe(true);
    expect(matchesDrillSearch(SAMPLE_DRILLS[1], 'solo kicking')).toBe(false);
  });

  it('filters drills by both category and search query cleanly', () => {
    const soloAll = filterDrills(SAMPLE_DRILLS, { query: 'solo', category: 'All' });
    expect(soloAll.map((d) => d.id)).toEqual([
      'solo-kick-target-bins',
      'solo-30min-running-block',
    ]);

    const soloKicking = filterDrills(SAMPLE_DRILLS, { query: 'solo', category: 'Kicking' });
    expect(soloKicking.map((d) => d.id)).toEqual(['solo-kick-target-bins']);
  });
});
