import { describe, it, expect } from 'vitest';
import {
  parseNumber,
  parseTimeTrialSeconds,
  gradeSprint20m,
  gradeAgility,
  gradeVerticalJump,
  gradeEndurance,
  gradeFootballSkills,
  calculateInterchangeIQGrade,
  classifyHeight,
  classifyHeightByAge,
  resolvePlayerHeightGroup,
  INTERCHANGE_IQ_SCALE,
} from '../interchangeIQRubric';

describe('parseNumber', () => {
  it('parses numeric strings and strips non-digits', () => {
    expect(parseNumber('3.40s')).toBe(3.4);
    expect(parseNumber('52')).toBe(52);
    expect(parseNumber(8.5)).toBe(8.5);
  });

  it('returns null for empty / invalid', () => {
    expect(parseNumber(undefined)).toBeNull();
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
  });
});

describe('parseTimeTrialSeconds', () => {
  it('parses mm:ss', () => {
    expect(parseTimeTrialSeconds('08:45')).toBe(8 * 60 + 45);
    expect(parseTimeTrialSeconds('7:30')).toBe(7 * 60 + 30);
  });

  it('treats bare numbers as minutes', () => {
    expect(parseTimeTrialSeconds('8.5')).toBe(8.5 * 60);
  });

  it('returns null when missing', () => {
    expect(parseTimeTrialSeconds(undefined)).toBeNull();
    expect(parseTimeTrialSeconds('')).toBeNull();
  });
});

describe('gradeSprint20m', () => {
  it('grades elite male U16 sprint under threshold as 5', () => {
    expect(gradeSprint20m(3.1, 'Male', 'U16')).toBe(5);
  });

  it('grades slower times into lower bands', () => {
    // Male U16: r5=3.15, r4Max=3.19, r3Max=3.29, r2Max=3.39
    expect(gradeSprint20m(3.17, 'Male', 'U16')).toBe(4);
    expect(gradeSprint20m(3.25, 'Male', 'U16')).toBe(3);
    expect(gradeSprint20m(3.35, 'Male', 'U16')).toBe(2);
    expect(gradeSprint20m(3.5, 'Male', 'U16')).toBe(1);
  });
});

describe('gradeAgility', () => {
  it('uses cohort benchmarks when present', () => {
    // Male U16 agility: r5=8.50
    expect(gradeAgility(8.4, 'Male', 'U16')).toBe(5);
    expect(gradeAgility(8.55, 'Male', 'U16')).toBe(4);
  });

  it('falls back when cohort has no agility table', () => {
    // Female U12 has no agility in COHORT_BENCHMARKS
    const rating = gradeAgility(9.0, 'Female', 'U12');
    expect(rating).toBeGreaterThanOrEqual(1);
    expect(rating).toBeLessThanOrEqual(5);
  });
});

describe('gradeVerticalJump', () => {
  it('grades higher jumps better', () => {
    // Male U16 vertical: r5=60, r4Min=56, r3Min=52, r2Min=48
    expect(gradeVerticalJump(62, 'Male', 'U16')).toBe(5);
    expect(gradeVerticalJump(57, 'Male', 'U16')).toBe(4);
    expect(gradeVerticalJump(53, 'Male', 'U16')).toBe(3);
    expect(gradeVerticalJump(49, 'Male', 'U16')).toBe(2);
    expect(gradeVerticalJump(40, 'Male', 'U16')).toBe(1);
  });
});

describe('gradeEndurance', () => {
  it('grades 2km time trial bands', () => {
    expect(gradeEndurance('07:30')).toBe(5); // < 7:45
    expect(gradeEndurance('08:00')).toBe(4);
    expect(gradeEndurance('09:00')).toBe(3);
    expect(gradeEndurance('10:00')).toBe(2);
    expect(gradeEndurance('11:00')).toBe(1);
  });

  it('grades yo-yo level when no time trial', () => {
    expect(gradeEndurance(undefined, '17.2')).toBe(5);
    expect(gradeEndurance(undefined, '16.0')).toBe(4);
    expect(gradeEndurance(undefined, '14.8')).toBe(3);
  });

  it('falls back to fitness rating 1-10', () => {
    expect(gradeEndurance(undefined, undefined, 9)).toBe(5);
    expect(gradeEndurance(undefined, undefined, 7)).toBe(4);
    expect(gradeEndurance(undefined, undefined, 5)).toBe(3);
  });

  it('defaults to Developing (3) with no data', () => {
    expect(gradeEndurance()).toBe(3);
  });
});

describe('gradeFootballSkills', () => {
  it('averages 1-10 skills into 1-5 scale', () => {
    // avg 8 / 2 = 4
    expect(
      gradeFootballSkills({
        kickAcc: 8,
        oppFoot: 8,
        handball: 8,
        marking: 8,
        tackling: 8,
        gameSense: 8,
      })
    ).toBe(4);
  });

  it('returns 3.0 when no skills provided', () => {
    expect(gradeFootballSkills({})).toBe(3.0);
  });
});

describe('calculateInterchangeIQGrade', () => {
  it('produces a coherent overall score and tier', () => {
    const result = calculateInterchangeIQGrade({
      sprint20m: 3.1,
      agilityTime: 8.4,
      standingVerticalCm: 62,
      timeTrial2km: '07:40',
      kickAccuracyRating: 9,
      oppositeFootRating: 8,
      handballRating: 9,
      markingRating: 8,
      tacklingRating: 8,
      gameSenseRating: 9,
      gender: 'Male',
      ageGroup: 'U16',
    });

    expect(result.sprintRating).toBe(5);
    expect(result.agilityRating).toBe(5);
    expect(result.jumpRating).toBe(5);
    expect(result.enduranceRating).toBe(5);
    expect(result.overallScore).toBeGreaterThanOrEqual(4.5);
    expect(result.overallTier.rating).toBe(5);
    expect(result.overallTier.title).toBe(INTERCHANGE_IQ_SCALE[5].title);
  });

  it('handles partial inputs without throwing', () => {
    const result = calculateInterchangeIQGrade({
      fitnessRating: 6,
      gender: 'Female',
      ageGroup: 'U14',
    });
    expect(result.overallScore).toBeGreaterThanOrEqual(1);
    expect(result.overallScore).toBeLessThanOrEqual(5);
    expect(result.overallTier).toBeDefined();
  });
});

describe('height classification', () => {
  it('classifyHeight places medium band athletes as Medium', () => {
    // Male U16 medium: 170-182
    const mid = classifyHeight(176, 'Male', 'U16');
    expect(mid?.group).toBe('Medium');
    expect(mid?.rating).toBe(3);
  });

  it('classifyHeight marks very tall athletes as Tall / high rating', () => {
    const tall = classifyHeight(190, 'Male', 'U16');
    expect(tall?.group).toBe('Tall');
    expect(tall?.rating).toBe(5);
  });

  it('classifyHeight returns null for invalid height', () => {
    expect(classifyHeight(0, 'Male', 'U16')).toBeNull();
    expect(classifyHeight(-1, 'Male', 'U16')).toBeNull();
  });

  it('classifyHeightByAge uses single-year table', () => {
    // 15yo male medium: 167-179
    const r = classifyHeightByAge(173, 'Male', 15);
    expect(r?.group).toBe('Medium');
    expect(r?.rating).toBe(3);
  });

  it('resolvePlayerHeightGroup prefers calculated height over override', () => {
    const resolved = resolvePlayerHeightGroup({
      heightCm: 176,
      gender: 'Male',
      ageGroup: 'U16',
      heightGroupOverride: 'Small',
    });
    expect(resolved?.source).toBe('calculated');
    expect(resolved?.group).toBe('Medium');
  });

  it('resolvePlayerHeightGroup falls back to manual override', () => {
    const resolved = resolvePlayerHeightGroup({
      heightCm: 0,
      heightGroupOverride: 'Tall',
    });
    expect(resolved?.source).toBe('manual');
    expect(resolved?.group).toBe('Tall');
    expect(resolved?.rating).toBeNull();
  });

  it('resolvePlayerHeightGroup returns null with no data', () => {
    expect(resolvePlayerHeightGroup({})).toBeNull();
  });
});
