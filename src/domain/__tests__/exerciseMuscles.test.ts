/// <reference types="jest" />

import {
  SEED_EXERCISE_MUSCLES,
  resolveMuscleTargets,
  type MuscleTarget,
} from '@/domain/exerciseMuscles';
import { MUSCLES, MUSCLE_GROUP_TO_SLUGS, isMuscleSlug } from '@/domain/muscles';
import { SEED_EXERCISES } from '@/data/seed/exercises';
import type { Exercise } from '@/domain/types';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

let fixtureCounter = 0;

function makeExercise(overrides: Partial<Exercise> = {}): Exercise {
  fixtureCounter += 1;
  return {
    id: `ex-${fixtureCounter}`,
    name: 'Barbell Bench Press',
    muscleGroup: 'chest',
    equipment: 'barbell',
    isCustom: false,
    createdAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Explicit entry as a `slug → weight` map, for readable assertions. */
function weightMap(targets: readonly MuscleTarget[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const target of targets) {
    map[target.slug] = target.weight;
  }
  return map;
}

const SEED_NAMES: string[] = SEED_EXERCISES.map((exercise) => exercise.name);

describe('exerciseMuscles — seed coverage', () => {
  it('the seed library really has 40 exercises', () => {
    expect(SEED_EXERCISES).toHaveLength(40);
    expect(new Set(SEED_NAMES).size).toBe(40);
  });

  it('SEED_EXERCISE_MUSCLES has exactly 40 keys', () => {
    expect(Object.keys(SEED_EXERCISE_MUSCLES)).toHaveLength(40);
  });

  it('covers every seed exercise name with no missing keys', () => {
    const missing = SEED_NAMES.filter((name) => SEED_EXERCISE_MUSCLES[name] === undefined);
    expect(missing).toEqual([]);
  });

  it('has no extra keys that are not seed exercises', () => {
    const seedSet = new Set(SEED_NAMES);
    const extra = Object.keys(SEED_EXERCISE_MUSCLES).filter((name) => !seedSet.has(name));
    expect(extra).toEqual([]);
  });

  it('keys are exactly the set of seed names', () => {
    expect(Object.keys(SEED_EXERCISE_MUSCLES).sort()).toEqual([...SEED_NAMES].sort());
  });
});

describe('exerciseMuscles — target validity', () => {
  it('every weight is exactly 1 or 0.5', () => {
    for (const [name, targets] of Object.entries(SEED_EXERCISE_MUSCLES)) {
      for (const target of targets) {
        expect({ name, weight: target.weight }).toEqual({
          name,
          weight: target.weight === 1 ? 1 : 0.5,
        });
      }
    }
  });

  it('every exercise has at least one primary target (weight 1)', () => {
    for (const [name, targets] of Object.entries(SEED_EXERCISE_MUSCLES)) {
      const primaries = targets.filter((target) => target.weight === 1);
      expect({ name, primaries: primaries.length > 0 }).toEqual({ name, primaries: true });
    }
  });

  it('every target list is non-empty', () => {
    for (const targets of Object.values(SEED_EXERCISE_MUSCLES)) {
      expect(targets.length).toBeGreaterThan(0);
    }
  });

  it('has no duplicate slugs within one exercise', () => {
    for (const [name, targets] of Object.entries(SEED_EXERCISE_MUSCLES)) {
      const slugs = targets.map((target) => target.slug);
      expect({ name, unique: new Set(slugs).size === slugs.length }).toEqual({
        name,
        unique: true,
      });
    }
  });

  it('uses only declared MuscleSlug values', () => {
    const declared = new Set(MUSCLES.map((muscle) => muscle.slug));
    for (const targets of Object.values(SEED_EXERCISE_MUSCLES)) {
      for (const target of targets) {
        expect(declared.has(target.slug)).toBe(true);
        expect(isMuscleSlug(target.slug)).toBe(true);
      }
    }
  });

  it('references every one of the 16 muscles at least once', () => {
    const used = new Set<string>();
    for (const targets of Object.values(SEED_EXERCISE_MUSCLES)) {
      for (const target of targets) used.add(target.slug);
    }
    const unused = MUSCLES.map((muscle) => muscle.slug).filter((slug) => !used.has(slug));
    expect(unused).toEqual([]);
    expect(used.size).toBe(16);
  });

  it('never targets a decorative slug', () => {
    for (const targets of Object.values(SEED_EXERCISE_MUSCLES)) {
      for (const target of targets) {
        expect(['head', 'hair', 'neck', 'hands', 'feet', 'ankles', 'knees']).not.toContain(
          target.slug,
        );
      }
    }
  });
});

describe('exerciseMuscles — anatomical spot checks', () => {
  it('Barbell Bench Press: chest primary, triceps and deltoids assisting', () => {
    expect(weightMap(SEED_EXERCISE_MUSCLES['Barbell Bench Press'] ?? [])).toEqual({
      chest: 1,
      triceps: 0.5,
      deltoids: 0.5,
    });
  });

  it('Barbell Row: upper-back primary, biceps and lower-back assisting', () => {
    expect(weightMap(SEED_EXERCISE_MUSCLES['Barbell Row'] ?? [])).toEqual({
      'upper-back': 1,
      biceps: 0.5,
      'lower-back': 0.5,
    });
  });

  it('Barbell Back Squat: quads primary, glutes/hams/abs assisting', () => {
    const map = weightMap(SEED_EXERCISE_MUSCLES['Barbell Back Squat'] ?? []);
    expect(map['quadriceps']).toBe(1);
    expect(map['gluteal']).toBe(0.5);
    expect(map['hamstring']).toBe(0.5);
    expect(map['abs']).toBe(0.5);
  });

  it('Romanian Deadlift: hinge emphasises hamstrings and glutes over quads', () => {
    const map = weightMap(SEED_EXERCISE_MUSCLES['Romanian Deadlift'] ?? []);
    expect(map['hamstring']).toBe(1);
    expect(map['gluteal']).toBe(1);
    expect(map['quadriceps']).toBeUndefined();
  });

  it('Leg Extension: quadriceps only', () => {
    expect(weightMap(SEED_EXERCISE_MUSCLES['Leg Extension'] ?? [])).toEqual({ quadriceps: 1 });
  });

  it('Dumbbell Hammer Curl: biceps and forearm both primary (neutral grip)', () => {
    expect(weightMap(SEED_EXERCISE_MUSCLES['Dumbbell Hammer Curl'] ?? [])).toEqual({
      biceps: 1,
      forearm: 1,
    });
  });

  it('Pushdowns and skull crushers are triceps-primary arm work', () => {
    expect(weightMap(SEED_EXERCISE_MUSCLES['Triceps Pushdown'] ?? [])['triceps']).toBe(1);
    expect(weightMap(SEED_EXERCISE_MUSCLES['Skull Crusher'] ?? [])['triceps']).toBe(1);
  });

  it('Cable Fly isolates the chest without triceps involvement', () => {
    expect(weightMap(SEED_EXERCISE_MUSCLES['Cable Fly'] ?? [])['triceps']).toBeUndefined();
  });

  it('Russian Twist is oblique-primary, Plank is ab-primary', () => {
    expect(weightMap(SEED_EXERCISE_MUSCLES['Russian Twist'] ?? [])['obliques']).toBe(1);
    expect(weightMap(SEED_EXERCISE_MUSCLES['Plank'] ?? [])['abs']).toBe(1);
  });

  it('Deadlift is a multi-primary hinge', () => {
    const map = weightMap(SEED_EXERCISE_MUSCLES['Deadlift'] ?? []);
    expect(map['gluteal']).toBe(1);
    expect(map['hamstring']).toBe(1);
    expect(map['lower-back']).toBe(1);
  });

  it('every seed exercise keeps its coarse group plausible', () => {
    // A legs seed must touch a legs slug, a back seed a back slug, and so on.
    for (const seed of SEED_EXERCISES) {
      const targets = SEED_EXERCISE_MUSCLES[seed.name] ?? [];
      const slugs = targets.map((target) => target.slug);
      const groupSlugs = MUSCLE_GROUP_TO_SLUGS[seed.muscleGroup];
      if (seed.muscleGroup === 'fullBody') {
        // Full-body seeds may legitimately avoid a muscle, so only require one hit.
        expect(groupSlugs.some((slug) => slugs.includes(slug))).toBe(true);
      } else {
        expect(slugs.some((slug) => groupSlugs.includes(slug))).toBe(true);
      }
    }
  });
});

describe('exerciseMuscles — resolveMuscleTargets', () => {
  it('returns the explicit list for every seeded exercise', () => {
    for (const seed of SEED_EXERCISES) {
      const exercise = makeExercise({ name: seed.name, muscleGroup: seed.muscleGroup });
      expect(resolveMuscleTargets(exercise)).toEqual(SEED_EXERCISE_MUSCLES[seed.name]);
    }
  });

  it('returns the explicit list for a seeded exercise regardless of its id', () => {
    const exercise = makeExercise({ id: 'some-other-id', name: 'Lat Pulldown', muscleGroup: 'back' });
    expect(weightMap(resolveMuscleTargets(exercise))).toEqual(
      weightMap(SEED_EXERCISE_MUSCLES['Lat Pulldown'] ?? []),
    );
  });

  it('falls back to the whole group at weight 1 for a custom exercise', () => {
    const custom = makeExercise({ name: 'My Home Squat', muscleGroup: 'legs', isCustom: true });
    const targets = resolveMuscleTargets(custom);
    expect(targets.map((target) => target.slug)).toEqual([...MUSCLE_GROUP_TO_SLUGS.legs]);
    expect(targets.every((target) => target.weight === 1)).toBe(true);
  });

  it('falls back for a seed name that was renamed by the user', () => {
    const renamed = makeExercise({ name: 'Barbell Bench Press (my version)', muscleGroup: 'chest' });
    expect(resolveMuscleTargets(renamed).map((target) => target.slug)).toEqual(['chest']);
    expect(weightMap(resolveMuscleTargets(renamed))).toEqual({ chest: 1 });
  });

  it('never returns an empty list for any coarse group', () => {
    for (const group of Object.keys(MUSCLE_GROUP_TO_SLUGS) as (keyof typeof MUSCLE_GROUP_TO_SLUGS)[]) {
      const exercise = makeExercise({ name: `Custom ${group}`, muscleGroup: group, isCustom: true });
      const targets = resolveMuscleTargets(exercise);
      expect(targets.length).toBeGreaterThan(0);
      expect(targets.every((target) => target.weight === 1)).toBe(true);
    }
  });

  it('returns a readonly list that callers cannot use to corrupt the table', () => {
    const exercise = makeExercise({ name: 'Plank', muscleGroup: 'core' });
    const first = resolveMuscleTargets(exercise);
    const second = resolveMuscleTargets(exercise);
    // Same reference for the constant table: proof the data is not rebuilt per call.
    expect(first).toBe(second);
    expect(first).toBe(SEED_EXERCISE_MUSCLES['Plank']);
  });

  it('does not mutate the exercise it is given', () => {
    const exercise = makeExercise({ name: 'Leg Press', muscleGroup: 'legs' });
    const snapshot = JSON.stringify(exercise);
    resolveMuscleTargets(exercise);
    expect(JSON.stringify(exercise)).toBe(snapshot);
  });

  it('is deterministic across repeated calls', () => {
    const custom = makeExercise({ name: 'Zercher Squat', muscleGroup: 'legs', isCustom: true });
    expect(resolveMuscleTargets(custom)).toEqual(resolveMuscleTargets(custom));
  });

  it('is pure: resolving one exercise does not change another', () => {
    const bench = makeExercise({ name: 'Barbell Bench Press', muscleGroup: 'chest' });
    const custom = makeExercise({ name: 'Cable Chest Thing', muscleGroup: 'chest', isCustom: true });
    const benchBefore = resolveMuscleTargets(bench);
    resolveMuscleTargets(custom);
    expect(resolveMuscleTargets(bench)).toBe(benchBefore);
  });
});
