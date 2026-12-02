/**
 * Anatomy taxonomy — the single source of truth for muscle slugs.
 *
 * The slug vocabulary is dictated by `react-native-body-highlighter@3.2.0`,
 * whose SVG assets declare exactly 23 slugs (`dist/index.d.ts` → `Slug`). Of
 * those, 16 are skeletal muscle and 7 are decorative body landmarks that exist
 * only so the silhouette looks complete (head, hair, neck, hands, feet, ankles,
 * knees). Decorative slugs are never scored, never coloured and never mapped
 * from a {@link MuscleGroup}.
 *
 * The female and male assets ship the same slug vocabulary; only the geometry
 * differs, so `sides` below is gender-independent. The lists were measured
 * from the shipped assets, not taken from the README:
 *
 *   front: abs, adductors, ankles, biceps, calves, chest, deltoids, feet,
 *          forearm, hair, hands, head, knees, neck, obliques, quadriceps,
 *          tibialis, trapezius, triceps
 *   back:  adductors, ankles, calves, deltoids, feet, forearm, gluteal, hair,
 *          hamstring, hands, head, lower-back, neck, trapezius, triceps,
 *          upper-back
 *
 * Note `adductors`, `calves`, `deltoids`, `forearm`, `trapezius` and `triceps`
 * appear on both views; `chest`, `abs`, `obliques`, `biceps`, `quadriceps` and
 * `tibialis` are front-only; `upper-back`, `lower-back`, `gluteal` and
 * `hamstring` are back-only.
 *
 * This module is pure data plus pure predicates: no I/O, no React, no clock.
 */

import type { MuscleGroup } from '@/domain/types';

/** A body view: the library renders a front and a back silhouette. */
export type BodySide = 'front' | 'back';

/**
 * Every slug the shipped SVG assets declare, verbatim (23 entries).
 * Mirrors the library's own `Slug` union; kept local so the domain layer never
 * imports component code.
 */
export type BodySlug =
  | 'abs'
  | 'adductors'
  | 'ankles'
  | 'biceps'
  | 'calves'
  | 'chest'
  | 'deltoids'
  | 'feet'
  | 'forearm'
  | 'gluteal'
  | 'hamstring'
  | 'hands'
  | 'hair'
  | 'head'
  | 'knees'
  | 'lower-back'
  | 'neck'
  | 'obliques'
  | 'quadriceps'
  | 'tibialis'
  | 'trapezius'
  | 'triceps'
  | 'upper-back';

/** The 16 slugs that denote skeletal muscle and can therefore be scored. */
export type MuscleSlug =
  | 'abs'
  | 'adductors'
  | 'biceps'
  | 'calves'
  | 'chest'
  | 'deltoids'
  | 'forearm'
  | 'gluteal'
  | 'hamstring'
  | 'lower-back'
  | 'obliques'
  | 'quadriceps'
  | 'tibialis'
  | 'trapezius'
  | 'triceps'
  | 'upper-back';

/** Which coarse body region a muscle belongs to, used for grouping in the UI. */
export type MuscleRegion = 'upper' | 'lower' | 'core';

/** Static description of one muscle slug. */
export interface MuscleDefinition {
  slug: MuscleSlug;
  /** English display name, singular and capitalised, e.g. `Quadriceps`. */
  label: string;
  region: MuscleRegion;
  /** Body views whose SVG asset actually contains a path for this slug. */
  sides: BodySide[];
}

/**
 * The 16 scored muscles, in a stable display order: core first, then upper
 * body, then lower body. Ordering matters because {@link computeMuscleStatus}
 * iterates it to decide which never-trained muscles lead the `neglected` list.
 */
export const MUSCLES: readonly MuscleDefinition[] = [
  // Core
  { slug: 'abs', label: 'Abs', region: 'core', sides: ['front'] },
  { slug: 'obliques', label: 'Obliques', region: 'core', sides: ['front'] },
  { slug: 'lower-back', label: 'Lower Back', region: 'core', sides: ['back'] },

  // Upper body
  { slug: 'chest', label: 'Chest', region: 'upper', sides: ['front'] },
  { slug: 'upper-back', label: 'Upper Back', region: 'upper', sides: ['back'] },
  { slug: 'trapezius', label: 'Trapezius', region: 'upper', sides: ['front', 'back'] },
  { slug: 'deltoids', label: 'Deltoids', region: 'upper', sides: ['front', 'back'] },
  { slug: 'biceps', label: 'Biceps', region: 'upper', sides: ['front'] },
  { slug: 'triceps', label: 'Triceps', region: 'upper', sides: ['front', 'back'] },
  { slug: 'forearm', label: 'Forearm', region: 'upper', sides: ['front', 'back'] },

  // Lower body
  { slug: 'quadriceps', label: 'Quadriceps', region: 'lower', sides: ['front'] },
  { slug: 'hamstring', label: 'Hamstring', region: 'lower', sides: ['back'] },
  { slug: 'gluteal', label: 'Gluteal', region: 'lower', sides: ['back'] },
  { slug: 'adductors', label: 'Adductors', region: 'lower', sides: ['front', 'back'] },
  { slug: 'calves', label: 'Calves', region: 'lower', sides: ['front', 'back'] },
  { slug: 'tibialis', label: 'Tibialis', region: 'lower', sides: ['front'] },
];

/**
 * Non-muscle slugs of the silhouette: they exist so the figure reads as a
 * human body. They are always rendered in the neutral colour and are excluded
 * from scoring, from the legend and from any {@link MuscleGroup} mapping.
 */
export const DECORATIVE_SLUGS: readonly BodySlug[] = [
  'head',
  'hair',
  'neck',
  'hands',
  'feet',
  'ankles',
  'knees',
];

/** Fast membership set, built once from {@link MUSCLES}. */
const MUSCLE_SLUG_SET: ReadonlySet<string> = new Set(MUSCLES.map((muscle) => muscle.slug));

/**
 * Type guard: true when `slug` is one of the 16 scored muscles.
 * Decorative slugs and arbitrary strings return false.
 */
export function isMuscleSlug(slug: string): slug is MuscleSlug {
  return MUSCLE_SLUG_SET.has(slug);
}

/** The muscle slugs that the given body view can actually render. */
export function musclesForView(side: BodySide): readonly MuscleSlug[] {
  return MUSCLES.filter((muscle) => muscle.sides.includes(side)).map((muscle) => muscle.slug);
}

/**
 * Maps the app's coarse {@link MuscleGroup} onto fine-grained body slugs.
 *
 * WHY MANY-TO-ONE: `Exercise` stores exactly one coarse `muscleGroup` (a value
 * chosen when the user created the exercise and persisted since v1), while the
 * highlighter draws 16 individual muscles. The library has no sub-groups — no
 * upperChest, frontDeltoid or rearDeltoid — so a coarse group cannot be
 * narrowed at the taxonomy level and must distribute across every plausible
 * fine slug. The `chest` group is the only one that collapses to a single slug
 * because the asset models the chest as one region.
 *
 * This table is the *fallback*. The real per-exercise refinement lives in
 * `src/domain/exerciseMuscles.ts`, which assigns primary (1.0) and secondary
 * (0.5) weights per exercise name and thereby distinguishes "bench press"
 * (chest primary, triceps secondary) from "fly" (chest only). Every stored
 * exercise keeps its coarse group, so nothing has to be migrated.
 */
export const MUSCLE_GROUP_TO_SLUGS: Record<MuscleGroup, readonly MuscleSlug[]> = {
  chest: ['chest'],
  back: ['upper-back', 'lower-back', 'trapezius'],
  legs: ['quadriceps', 'hamstring', 'gluteal', 'calves', 'adductors'],
  shoulders: ['deltoids', 'trapezius'],
  arms: ['biceps', 'triceps', 'forearm'],
  core: ['abs', 'obliques'],
  fullBody: [
    'abs',
    'obliques',
    'lower-back',
    'chest',
    'upper-back',
    'trapezius',
    'deltoids',
    'biceps',
    'triceps',
    'forearm',
    'quadriceps',
    'hamstring',
    'gluteal',
    'adductors',
    'calves',
    'tibialis',
  ],
};
