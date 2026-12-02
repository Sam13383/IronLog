/**
 * Per-exercise muscle targeting.
 *
 * The stored `Exercise` carries exactly one coarse {@link MuscleGroup}. That is
 * enough to group a library and to sum volume, but it cannot distinguish a
 * bench press (chest primary, triceps/deltoids assisting) from a cable fly
 * (chest only). This module layers fine-grained primary/secondary targets on
 * top of the stored group *without touching the stored data*.
 *
 * Derived, not persisted, so no SwiftData/AsyncStorage migration is required
 * for v1.1: `Exercise` and `WorkoutSession` shapes are unchanged, and every
 * target list is computed from (name, muscleGroup) at read time.
 *
 * Pure and I/O-free: data, one lookup function, no clock, no storage.
 */

import type { Exercise, MuscleGroup } from '@/domain/types';
import { MUSCLE_GROUP_TO_SLUGS, type MuscleSlug } from '@/domain/muscles';

/**
 * How strongly one exercise loads one muscle.
 * `1` = primary driver of the movement, `0.5` = meaningful assistance.
 */
export interface MuscleTarget {
  slug: MuscleSlug;
  weight: 1 | 0.5;
}

/**
 * Explicit targeting for the 40 seeded exercises, keyed by exercise NAME.
 *
 * Names are used instead of ids because ids are generated at seed time (see
 * `exerciseRepository.ensureSeeded`) and therefore differ per install, while
 * the curated names are stable. A renamed seed exercise simply falls back to
 * the group mapping — the feature degrades, it does not break.
 */
export const SEED_EXERCISE_MUSCLES: Record<string, readonly MuscleTarget[]> = {
  // --- Chest -------------------------------------------------------------
  'Barbell Bench Press': [
    { slug: 'chest', weight: 1 },
    { slug: 'triceps', weight: 0.5 },
    { slug: 'deltoids', weight: 0.5 },
  ],
  'Incline Dumbbell Press': [
    { slug: 'chest', weight: 1 },
    { slug: 'deltoids', weight: 0.5 },
    { slug: 'triceps', weight: 0.5 },
  ],
  'Cable Fly': [
    { slug: 'chest', weight: 1 },
    { slug: 'deltoids', weight: 0.5 },
  ],
  'Push-Up': [
    { slug: 'chest', weight: 1 },
    { slug: 'triceps', weight: 0.5 },
    { slug: 'deltoids', weight: 0.5 },
    { slug: 'abs', weight: 0.5 },
  ],
  'Machine Chest Press': [
    { slug: 'chest', weight: 1 },
    { slug: 'triceps', weight: 0.5 },
    { slug: 'deltoids', weight: 0.5 },
  ],

  // --- Back --------------------------------------------------------------
  'Barbell Row': [
    { slug: 'upper-back', weight: 1 },
    { slug: 'biceps', weight: 0.5 },
    { slug: 'lower-back', weight: 0.5 },
  ],
  'Lat Pulldown': [
    { slug: 'upper-back', weight: 1 },
    { slug: 'biceps', weight: 0.5 },
  ],
  'Pull-Up': [
    { slug: 'upper-back', weight: 1 },
    { slug: 'biceps', weight: 0.5 },
    { slug: 'forearm', weight: 0.5 },
  ],
  'Seated Cable Row': [
    { slug: 'upper-back', weight: 1 },
    { slug: 'biceps', weight: 0.5 },
    { slug: 'trapezius', weight: 0.5 },
  ],
  Deadlift: [
    { slug: 'lower-back', weight: 1 },
    { slug: 'gluteal', weight: 1 },
    { slug: 'hamstring', weight: 1 },
    { slug: 'upper-back', weight: 0.5 },
    { slug: 'trapezius', weight: 0.5 },
    { slug: 'quadriceps', weight: 0.5 },
    { slug: 'forearm', weight: 0.5 },
  ],
  'Chest-Supported Row': [
    { slug: 'upper-back', weight: 1 },
    { slug: 'biceps', weight: 0.5 },
    { slug: 'trapezius', weight: 0.5 },
  ],
  'Back Extension': [
    { slug: 'lower-back', weight: 1 },
    { slug: 'gluteal', weight: 0.5 },
    { slug: 'hamstring', weight: 0.5 },
  ],

  // --- Legs --------------------------------------------------------------
  'Barbell Back Squat': [
    { slug: 'quadriceps', weight: 1 },
    { slug: 'gluteal', weight: 0.5 },
    { slug: 'hamstring', weight: 0.5 },
    { slug: 'abs', weight: 0.5 },
    { slug: 'lower-back', weight: 0.5 },
  ],
  'Front Squat': [
    { slug: 'quadriceps', weight: 1 },
    { slug: 'gluteal', weight: 0.5 },
    { slug: 'abs', weight: 0.5 },
    { slug: 'upper-back', weight: 0.5 },
  ],
  'Leg Press': [
    { slug: 'quadriceps', weight: 1 },
    { slug: 'gluteal', weight: 0.5 },
    { slug: 'hamstring', weight: 0.5 },
    { slug: 'adductors', weight: 0.5 },
  ],
  'Romanian Deadlift': [
    { slug: 'hamstring', weight: 1 },
    { slug: 'gluteal', weight: 1 },
    { slug: 'lower-back', weight: 0.5 },
    { slug: 'forearm', weight: 0.5 },
    { slug: 'trapezius', weight: 0.5 },
  ],
  'Leg Extension': [{ slug: 'quadriceps', weight: 1 }],
  'Leg Curl': [
    { slug: 'hamstring', weight: 1 },
    { slug: 'calves', weight: 0.5 },
  ],
  'Walking Lunge': [
    { slug: 'quadriceps', weight: 1 },
    { slug: 'gluteal', weight: 1 },
    { slug: 'hamstring', weight: 0.5 },
    { slug: 'calves', weight: 0.5 },
    { slug: 'abs', weight: 0.5 },
  ],
  'Standing Calf Raise': [
    { slug: 'calves', weight: 1 },
    { slug: 'tibialis', weight: 0.5 },
  ],
  'Hip Thrust': [
    { slug: 'gluteal', weight: 1 },
    { slug: 'hamstring', weight: 0.5 },
    { slug: 'quadriceps', weight: 0.5 },
    { slug: 'abs', weight: 0.5 },
  ],
  'Bulgarian Split Squat': [
    { slug: 'quadriceps', weight: 1 },
    { slug: 'gluteal', weight: 1 },
    { slug: 'hamstring', weight: 0.5 },
    { slug: 'adductors', weight: 0.5 },
    { slug: 'abs', weight: 0.5 },
  ],
  'Smith Machine Squat': [
    { slug: 'quadriceps', weight: 1 },
    { slug: 'gluteal', weight: 0.5 },
    { slug: 'hamstring', weight: 0.5 },
    { slug: 'abs', weight: 0.5 },
  ],

  // --- Shoulders ---------------------------------------------------------
  'Overhead Press': [
    { slug: 'deltoids', weight: 1 },
    { slug: 'triceps', weight: 0.5 },
    { slug: 'trapezius', weight: 0.5 },
    { slug: 'abs', weight: 0.5 },
  ],
  'Dumbbell Lateral Raise': [
    { slug: 'deltoids', weight: 1 },
    { slug: 'trapezius', weight: 0.5 },
  ],
  'Face Pull': [
    { slug: 'deltoids', weight: 1 },
    { slug: 'trapezius', weight: 1 },
    { slug: 'upper-back', weight: 0.5 },
    { slug: 'biceps', weight: 0.5 },
  ],
  'Arnold Press': [
    { slug: 'deltoids', weight: 1 },
    { slug: 'triceps', weight: 0.5 },
    { slug: 'chest', weight: 0.5 },
    { slug: 'trapezius', weight: 0.5 },
  ],

  // --- Arms --------------------------------------------------------------
  'Barbell Curl': [
    { slug: 'biceps', weight: 1 },
    { slug: 'forearm', weight: 0.5 },
  ],
  'Dumbbell Hammer Curl': [
    { slug: 'biceps', weight: 1 },
    { slug: 'forearm', weight: 1 },
  ],
  'Triceps Pushdown': [
    { slug: 'triceps', weight: 1 },
    { slug: 'forearm', weight: 0.5 },
  ],
  'Skull Crusher': [
    { slug: 'triceps', weight: 1 },
    { slug: 'forearm', weight: 0.5 },
  ],
  Dips: [
    { slug: 'chest', weight: 1 },
    { slug: 'triceps', weight: 1 },
    { slug: 'deltoids', weight: 0.5 },
  ],
  'Preacher Curl': [
    { slug: 'biceps', weight: 1 },
    { slug: 'forearm', weight: 0.5 },
  ],

  // --- Core --------------------------------------------------------------
  Plank: [
    { slug: 'abs', weight: 1 },
    { slug: 'obliques', weight: 0.5 },
    { slug: 'lower-back', weight: 0.5 },
    { slug: 'deltoids', weight: 0.5 },
  ],
  'Hanging Leg Raise': [
    { slug: 'abs', weight: 1 },
    { slug: 'obliques', weight: 0.5 },
    { slug: 'forearm', weight: 0.5 },
  ],
  'Cable Crunch': [
    { slug: 'abs', weight: 1 },
    { slug: 'obliques', weight: 0.5 },
  ],
  'Russian Twist': [
    { slug: 'obliques', weight: 1 },
    { slug: 'abs', weight: 0.5 },
  ],
  'Ab Wheel Rollout': [
    { slug: 'abs', weight: 1 },
    { slug: 'obliques', weight: 0.5 },
    { slug: 'lower-back', weight: 0.5 },
    { slug: 'deltoids', weight: 0.5 },
  ],

  // --- Full body ---------------------------------------------------------
  "Farmer's Carry": [
    { slug: 'forearm', weight: 1 },
    { slug: 'trapezius', weight: 1 },
    { slug: 'abs', weight: 0.5 },
    { slug: 'obliques', weight: 0.5 },
    { slug: 'calves', weight: 0.5 },
  ],
  'Kettlebell Swing': [
    { slug: 'gluteal', weight: 1 },
    { slug: 'hamstring', weight: 1 },
    { slug: 'lower-back', weight: 0.5 },
    { slug: 'abs', weight: 0.5 },
    { slug: 'trapezius', weight: 0.5 },
  ],
};

/**
 * Fallback targets for exercises without an explicit entry (custom exercises,
 * renamed seeds, anything imported from a backup).
 *
 * DELIBERATE SIMPLIFICATION: every slug of the exercise's coarse muscle group
 * gets full weight 1.0. We cannot know which of, say, five leg slugs a custom
 * "Machine Hack Squat" really loads, so we spread credit evenly over the
 * plausible ones instead of guessing a primary. Consequences: a custom `back`
 * exercise credits upper-back, lower-back and trapezius equally, which
 * over-credits the spine extensors a little. That is acceptable for v1 — a
 * custom exercise still shows up as "trained", and only the shading of
 * neighbouring muscles is slightly generous.
 */
function groupTargets(group: MuscleGroup): readonly MuscleTarget[] {
  return MUSCLE_GROUP_TO_SLUGS[group].map(
    (slug): MuscleTarget => ({ slug, weight: 1 }),
  );
}

/**
 * Precomputed fallback list per coarse group, so resolution allocates nothing.
 * Written as an exhaustive literal (rather than built with `Object.fromEntries`)
 * so the compiler rejects a missing group when `MuscleGroup` gains a member.
 */
const GROUP_TARGETS: Record<MuscleGroup, readonly MuscleTarget[]> = {
  chest: groupTargets('chest'),
  back: groupTargets('back'),
  legs: groupTargets('legs'),
  shoulders: groupTargets('shoulders'),
  arms: groupTargets('arms'),
  core: groupTargets('core'),
  fullBody: groupTargets('fullBody'),
};

/**
 * Resolves the muscle targets of any exercise: an explicit, weight-aware entry
 * for the 40 seed exercises first, otherwise the coarse group mapping at full
 * weight for every slug of that group.
 *
 * Never returns an empty list, because every {@link MuscleGroup} maps to at
 * least one slug.
 */
export function resolveMuscleTargets(exercise: Exercise): readonly MuscleTarget[] {
  const explicit = SEED_EXERCISE_MUSCLES[exercise.name];
  if (explicit !== undefined) return explicit;
  return GROUP_TARGETS[exercise.muscleGroup];
}
