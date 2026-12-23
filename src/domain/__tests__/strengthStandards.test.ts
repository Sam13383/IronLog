/// <reference types="jest" />

import {
  ANCHOR_LIFT_KEYS,
  LIFT_STANDARDS,
  STANDARDS_VERSION,
  TIER_LABELS,
  anchorLiftForExerciseName,
  percentOfIntermediate,
  strengthTierProgress,
  thresholdsFor,
  tierForRatio,
  type LiftKey,
} from '@/domain/strengthStandards';
import { SEED_EXERCISES } from '@/data/seed/exercises';

/** Male bench press thresholds, the row most of the boundary tests use. */
const BENCH_MALE = thresholdsFor('benchPress', 'male');
/** Female bench press thresholds. */
const BENCH_FEMALE = thresholdsFor('benchPress', 'female');

// ---------------------------------------------------------------------------
// Tables — the §2.1 contract, verbatim
// ---------------------------------------------------------------------------

describe('LIFT_STANDARDS', () => {
  it('is versioned', () => {
    expect(STANDARDS_VERSION).toBe('1.0.0');
  });

  it('carries the five anchor lifts in display order', () => {
    expect(ANCHOR_LIFT_KEYS).toEqual([
      'benchPress',
      'backSquat',
      'deadlift',
      'overheadPress',
      'barbellRow',
    ]);
    expect(Object.keys(LIFT_STANDARDS).sort()).toEqual([...ANCHOR_LIFT_KEYS].sort());
  });

  it('stores the male table exactly as documented', () => {
    expect(LIFT_STANDARDS.benchPress.male).toEqual([0.5, 0.75, 1.0, 1.5, 2.0]);
    expect(LIFT_STANDARDS.backSquat.male).toEqual([0.75, 1.25, 1.5, 2.25, 2.75]);
    expect(LIFT_STANDARDS.deadlift.male).toEqual([1.0, 1.5, 2.0, 2.5, 3.0]);
    expect(LIFT_STANDARDS.overheadPress.male).toEqual([0.35, 0.55, 0.8, 1.1, 1.4]);
    expect(LIFT_STANDARDS.barbellRow.male).toEqual([0.5, 0.75, 1.0, 1.5, 1.75]);
  });

  it('stores the female table exactly as documented', () => {
    expect(LIFT_STANDARDS.benchPress.female).toEqual([0.3, 0.5, 0.75, 1.0, 1.5]);
    expect(LIFT_STANDARDS.backSquat.female).toEqual([0.5, 0.75, 1.25, 1.5, 2.0]);
    expect(LIFT_STANDARDS.deadlift.female).toEqual([0.75, 1.0, 1.5, 1.75, 2.5]);
    expect(LIFT_STANDARDS.overheadPress.female).toEqual([0.2, 0.35, 0.5, 0.75, 1.0]);
    expect(LIFT_STANDARDS.barbellRow.female).toEqual([0.3, 0.45, 0.65, 0.9, 1.2]);
  });

  it('keeps every row monotonic increasing', () => {
    for (const key of ANCHOR_LIFT_KEYS) {
      for (const sex of ['male', 'female'] as const) {
        const row = LIFT_STANDARDS[key][sex];
        expect(row).toHaveLength(5);
        for (let index = 1; index < row.length; index += 1) {
          expect(row[index]).toBeGreaterThan(row[index - 1]);
        }
      }
    }
  });

  it('names the real seeded exercises, verified against the seed file', () => {
    const seedNames = SEED_EXERCISES.map((exercise) => exercise.name);
    expect(LIFT_STANDARDS.benchPress.exerciseName).toBe('Barbell Bench Press');
    expect(LIFT_STANDARDS.backSquat.exerciseName).toBe('Barbell Back Squat');
    expect(LIFT_STANDARDS.deadlift.exerciseName).toBe('Deadlift');
    expect(LIFT_STANDARDS.overheadPress.exerciseName).toBe('Overhead Press');
    expect(LIFT_STANDARDS.barbellRow.exerciseName).toBe('Barbell Row');
    for (const key of ANCHOR_LIFT_KEYS) {
      expect(seedNames).toContain(LIFT_STANDARDS[key].exerciseName);
    }
  });

  it('labels the five tiers', () => {
    expect(TIER_LABELS).toEqual({
      1: 'Beginner',
      2: 'Novice',
      3: 'Intermediate',
      4: 'Advanced',
      5: 'Elite',
    });
  });
});

// ---------------------------------------------------------------------------
// anchorLiftForExerciseName
// ---------------------------------------------------------------------------

describe('anchorLiftForExerciseName', () => {
  it('matches every anchor lift by its seeded name', () => {
    expect(anchorLiftForExerciseName('Barbell Bench Press')).toBe('benchPress');
    expect(anchorLiftForExerciseName('Barbell Back Squat')).toBe('backSquat');
    expect(anchorLiftForExerciseName('Deadlift')).toBe('deadlift');
    expect(anchorLiftForExerciseName('Overhead Press')).toBe('overheadPress');
    expect(anchorLiftForExerciseName('Barbell Row')).toBe('barbellRow');
  });

  it('ignores case and surrounding whitespace', () => {
    expect(anchorLiftForExerciseName('  barbell bench press  ')).toBe('benchPress');
    expect(anchorLiftForExerciseName('BARBELL BACK SQUAT')).toBe('backSquat');
    expect(anchorLiftForExerciseName('\tdeadlift\n')).toBe('deadlift');
  });

  it('returns undefined for non-anchor exercises', () => {
    expect(anchorLiftForExerciseName('Incline Dumbbell Press')).toBeUndefined();
    expect(anchorLiftForExerciseName('Front Squat')).toBeUndefined();
    expect(anchorLiftForExerciseName('Romanian Deadlift')).toBeUndefined();
    expect(anchorLiftForExerciseName('Leg Press')).toBeUndefined();
    expect(anchorLiftForExerciseName('')).toBeUndefined();
  });

  it('does not match a partial name', () => {
    expect(anchorLiftForExerciseName('Bench Press')).toBeUndefined();
    expect(anchorLiftForExerciseName('Deadlift (trap bar)')).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// thresholdsFor
// ---------------------------------------------------------------------------

describe('thresholdsFor', () => {
  it('selects the row for the reference sex', () => {
    expect(thresholdsFor('deadlift', 'male')).toBe(LIFT_STANDARDS.deadlift.male);
    expect(thresholdsFor('deadlift', 'female')).toBe(LIFT_STANDARDS.deadlift.female);
  });

  it('reports the same five values for every lift', () => {
    for (const key of ANCHOR_LIFT_KEYS) {
      expect(thresholdsFor(key, 'male')).toHaveLength(5);
      expect(thresholdsFor(key, 'female')).toHaveLength(5);
    }
  });
});

// ---------------------------------------------------------------------------
// tierForRatio — boundaries, both sexes
// ---------------------------------------------------------------------------

describe('tierForRatio', () => {
  it('clamps a ratio below the first threshold to Beginner, never 0', () => {
    // 0 is reserved by the caller as the "no data" sentinel.
    expect(tierForRatio(0.49, BENCH_MALE)).toBe(1);
    expect(tierForRatio(0.1, BENCH_MALE)).toBe(1);
    expect(tierForRatio(0, BENCH_MALE)).toBe(1);
    expect(tierForRatio(-5, BENCH_MALE)).toBe(1);
  });

  it('steps through every male bench boundary', () => {
    expect(tierForRatio(0.5, BENCH_MALE)).toBe(1);
    expect(tierForRatio(0.74, BENCH_MALE)).toBe(1);
    expect(tierForRatio(0.75, BENCH_MALE)).toBe(2);
    expect(tierForRatio(0.99, BENCH_MALE)).toBe(2);
    expect(tierForRatio(1.0, BENCH_MALE)).toBe(3);
    expect(tierForRatio(1.49, BENCH_MALE)).toBe(3);
    expect(tierForRatio(1.5, BENCH_MALE)).toBe(4);
    expect(tierForRatio(1.99, BENCH_MALE)).toBe(4);
    expect(tierForRatio(2.0, BENCH_MALE)).toBe(5);
    expect(tierForRatio(99, BENCH_MALE)).toBe(5);
  });

  it('steps through every female bench boundary', () => {
    expect(tierForRatio(0.29, BENCH_FEMALE)).toBe(1);
    expect(tierForRatio(0.3, BENCH_FEMALE)).toBe(1);
    expect(tierForRatio(0.5, BENCH_FEMALE)).toBe(2);
    expect(tierForRatio(0.75, BENCH_FEMALE)).toBe(3);
    expect(tierForRatio(1.0, BENCH_FEMALE)).toBe(4);
    expect(tierForRatio(1.5, BENCH_FEMALE)).toBe(5);
    expect(tierForRatio(99, BENCH_FEMALE)).toBe(5);
  });

  it('applies the squat, deadlift, press and row tables', () => {
    expect(tierForRatio(1.9, thresholdsFor('backSquat', 'male'))).toBe(3);
    expect(tierForRatio(2.3, thresholdsFor('backSquat', 'male'))).toBe(4);
    expect(tierForRatio(2.6, thresholdsFor('deadlift', 'male'))).toBe(4);
    expect(tierForRatio(1.0, thresholdsFor('overheadPress', 'male'))).toBe(3);
    expect(tierForRatio(1.2, thresholdsFor('barbellRow', 'male'))).toBe(3);
    expect(tierForRatio(1.6, thresholdsFor('barbellRow', 'male'))).toBe(4);
  });

  it('treats a non-finite ratio as 0, i.e. Beginner', () => {
    expect(tierForRatio(Number.NaN, BENCH_MALE)).toBe(1);
    expect(tierForRatio(Number.POSITIVE_INFINITY, BENCH_MALE)).toBe(1);
  });

  it('reproduces the §7 acceptance ratios', () => {
    // Bench 121 / 80 = 1.5125, squat 210 / 80 = 2.625, deadlift 234.67 / 80,
    // press 77 / 80 = 0.9625, row 114 / 80 = 1.425.
    expect(tierForRatio(1.5125, thresholdsFor('benchPress', 'male'))).toBe(4);
    expect(tierForRatio(2.625, thresholdsFor('backSquat', 'male'))).toBe(4);
    expect(tierForRatio(234.67 / 80, thresholdsFor('deadlift', 'male'))).toBe(4);
    expect(tierForRatio(0.9625, thresholdsFor('overheadPress', 'male'))).toBe(3);
    expect(tierForRatio(1.425, thresholdsFor('barbellRow', 'male'))).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// percentOfIntermediate
// ---------------------------------------------------------------------------

describe('percentOfIntermediate', () => {
  it('is 100 at the Intermediate threshold', () => {
    expect(percentOfIntermediate(1.0, BENCH_MALE)).toBe(100);
    expect(percentOfIntermediate(1.5, thresholdsFor('backSquat', 'male'))).toBe(100);
  });

  it('scales linearly around the Intermediate threshold', () => {
    expect(percentOfIntermediate(0.5, BENCH_MALE)).toBe(50);
    expect(percentOfIntermediate(1.5, BENCH_MALE)).toBe(150);
    expect(percentOfIntermediate(0.75, BENCH_FEMALE)).toBe(100);
    expect(percentOfIntermediate(1.5125, BENCH_MALE)).toBe(151.3);
  });

  it('rounds to one decimal', () => {
    // 114 / 80 = 1.425 against an intermediate of 1.0 → 142.5
    expect(percentOfIntermediate(1.425, BENCH_MALE)).toBe(142.5);
    // 234.67 / 80 = 2.933375 against 2.0 → 146.66875
    expect(percentOfIntermediate(234.67 / 80, thresholdsFor('deadlift', 'male'))).toBe(146.7);
  });

  it('caps at 250 so a mis-entered weight cannot produce a huge number', () => {
    expect(percentOfIntermediate(2.5, BENCH_MALE)).toBe(250);
    expect(percentOfIntermediate(3.0, BENCH_MALE)).toBe(250);
    expect(percentOfIntermediate(99, BENCH_MALE)).toBe(250);
  });

  it('treats non-finite and zero ratios as 0', () => {
    expect(percentOfIntermediate(Number.NaN, BENCH_MALE)).toBe(0);
    expect(percentOfIntermediate(0, BENCH_MALE)).toBe(0);
  });

  it('reproduces the §7 acceptance percentages', () => {
    expect(percentOfIntermediate(1.5125, BENCH_MALE)).toBe(151.3);
    expect(percentOfIntermediate(2.625, thresholdsFor('backSquat', 'male'))).toBe(175);
    expect(percentOfIntermediate(234.67 / 80, thresholdsFor('deadlift', 'male'))).toBe(146.7);
    expect(percentOfIntermediate(0.9625, thresholdsFor('overheadPress', 'male'))).toBe(120.3);
    expect(percentOfIntermediate(1.425, thresholdsFor('barbellRow', 'male'))).toBe(142.5);
  });
});

// ---------------------------------------------------------------------------
// Type-level guard: the keys exported are the documented ones
// ---------------------------------------------------------------------------

describe('LiftKey coverage', () => {
  it('records a key on every standard that matches its record key', () => {
    for (const key of ANCHOR_LIFT_KEYS) {
      const standard: (typeof LIFT_STANDARDS)[LiftKey] = LIFT_STANDARDS[key];
      expect(standard.key).toBe(key);
      expect(standard.name.length).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// strengthTierProgress
// ---------------------------------------------------------------------------

describe('strengthTierProgress', () => {
  const BENCH_MALE = thresholdsFor('benchPress', 'male');

  it('computes consistent Intermediate -> Advanced progress for 116.7 kg / 81.2 kg male bench', () => {
    const ratio = 116.7 / 81.2;
    const progress = strengthTierProgress(ratio, BENCH_MALE);

    expect(progress.tier).toBe(3);
    expect(progress.tierLabel).toBe('Intermediate');
    expect(progress.targetTier).toBe(4);
    expect(progress.targetTierLabel).toBe('Advanced');
    expect(progress.targetRatio).toBe(1.5);
    expect(progress.percentOfTarget).toBeCloseTo(95.8, 1);
    expect(progress.barFill).toBeCloseTo(ratio / 1.5, 3);
    expect(progress.currentTierMarker).toBeCloseTo(1.0 / 1.5, 3);
  });

  it('measures progress toward Beginner when below Beginner threshold', () => {
    const progress = strengthTierProgress(0.25, BENCH_MALE);
    expect(progress.tier).toBe(1);
    expect(progress.targetTier).toBe(1);
    expect(progress.targetTierLabel).toBe('Beginner');
    expect(progress.targetRatio).toBe(0.5);
    expect(progress.percentOfTarget).toBe(50);
    expect(progress.barFill).toBeCloseTo(0.5, 3);
  });

  it('measures Elite lifts against the Elite standard with full bar fill', () => {
    const progress = strengthTierProgress(2.2, BENCH_MALE);
    expect(progress.tier).toBe(5);
    expect(progress.tierLabel).toBe('Elite');
    expect(progress.targetTier).toBe(5);
    expect(progress.targetRatio).toBe(2.0);
    expect(progress.percentOfTarget).toBe(110);
    expect(progress.barFill).toBe(1);
  });

  it('never rounds to 100.0% while strictly below the next tier threshold', () => {
    const progress = strengthTierProgress(1.4999, BENCH_MALE);
    expect(progress.tier).toBe(3);
    expect(progress.percentOfTarget).toBe(99.9);
  });
});
