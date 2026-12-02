/**
 * Muscle-status scoring: turns logged workouts into one activity value per
 * muscle, plus the level and colour index the body map renders.
 *
 * Everything here is pure and deterministic. The clock is read only through
 * the optional `now` parameter (defaulting to `new Date()` once, at the entry
 * point); there is no storage access, no mutation of inputs and no React. The
 * caching/querying hook lives outside `src/domain`.
 *
 * Two scoring modes share one 6-step palette:
 *  - `volume`  — how much work a muscle received in the last 7 days.
 *                Grey → green: green means *well trained*.
 *  - `recency` — how long ago a muscle was last trained.
 *                The same palette is logically inverted: green means *fresh*,
 *                red/grey means neglected.
 */

import type { Exercise, WorkoutSession } from '@/domain/types';
import { MUSCLES, type MuscleSlug } from '@/domain/muscles';
import { resolveMuscleTargets } from '@/domain/exerciseMuscles';
import type { MuscleTarget } from '@/domain/exerciseMuscles';
import { addDays, daysBetween, startOfDay, toISODate } from '@/lib/dates';

/** Six discrete activity levels; 0 is "no data / nothing trained". */
export type MuscleLevel = 0 | 1 | 2 | 3 | 4 | 5;

/** Which question the colour answers. */
export type ColorMode = 'volume' | 'recency';

/** Scoring state of one muscle. */
export interface MuscleActivity {
  slug: MuscleSlug;
  /** Weighted working sets in the window; warmups excluded, secondary 0.5. */
  weightedSets7d: number;
  /** `yyyy-mm-dd` of the most recent qualifying session; undefined = never. */
  lastTrainedISO?: string;
  /** Whole calendar days since `lastTrainedISO`; undefined = never. */
  daysSince?: number;
  level: MuscleLevel;
  /**
   * 1-based index into the library's `colors` array, i.e. `level + 1` clamped
   * to 1..6. Level 0 maps to 1 (grey) so an untouched muscle still gets a fill.
   */
  intensity: number;
}

/** One entry of the "what have you been skipping" list. */
export interface NeglectedMuscle {
  slug: MuscleSlug;
  /** Undefined = never trained in the supplied history (the most neglected). */
  daysSince?: number;
}

/** The complete status of all 16 muscles at one point in time. */
export interface MuscleStatusSnapshot {
  bySlug: Record<MuscleSlug, MuscleActivity>;
  /** At most 3 entries, most neglected first. */
  neglected: NeglectedMuscle[];
}

/** Tunable scoring constants. Changing these invalidates the level thresholds. */
export const SCORE_CONFIG = {
  /** Rolling window length in calendar days, today included. */
  windowDays: 7,
  /** Weighted sets at or above this count saturate `activityScore` at 1.0. */
  saturatingSets: 20,
  /** Credit granted to a muscle that assists a movement. */
  secondaryWeight: 0.5,
} as const;

/**
 * Saturation curve: linear in weighted sets up to `saturatingSets`, then flat.
 * `activityScore(0) === 0`, `activityScore(20) === 1`.
 *
 * Because the curve is linear and the palette has 6 steps, the volume level
 * boundaries (see {@link levelForWeightedSets}) land on fixed scores:
 *
 *   0 sets → 0    · 2 sets → 0.10 · 5 sets → 0.25 · 10 sets → 0.50
 *   16 sets → 0.80 · 20 sets → 1.00
 *
 * i.e. level boundaries are the scores 0 / 0.1 / 0.25 / 0.5 / 0.8. This keeps
 * "how full is the curve" and "which colour" consistent: any score below 0.1
 * is level 1, any score at or above 0.8 is level 5.
 */
export function activityScore(weightedSets: number): number {
  if (!Number.isFinite(weightedSets) || weightedSets <= 0) return 0;
  return Math.min(1, weightedSets / SCORE_CONFIG.saturatingSets);
}

/**
 * The 6-step palette, index = level, grey → green.
 *
 * `['#3F3F46','#EF4444','#F97316','#EAB308','#84CC16','#22C55E']`
 * i.e. neutral grey, red, orange, yellow, yellow-green, green. In `volume`
 * mode green means "much trained" and red means "barely trained"; `recency`
 * mode reuses the same colours with inverted meaning (green = trained
 * recently). DO NOT reorder — `MuscleActivity.intensity` is the 1-based index
 * into this array, which is exactly what the SVG library expects.
 */
export const LEVEL_COLORS: readonly [string, string, string, string, string, string] = [
  '#3F3F46',
  '#EF4444',
  '#F97316',
  '#EAB308',
  '#84CC16',
  '#22C55E',
];

/**
 * Volume mode thresholds, in weighted working sets per window.
 * Stated exactly as implemented (lower bounds, half-open intervals):
 *
 *   weight == 0            → L0  (only reachable with no data)
 *   0 < weight < 2         → L1
 *   2 <= weight < 5        → L2
 *   5 <= weight < 10       → L3
 *   10 <= weight < 16      → L4
 *   weight >= 16           → L5
 */
export function levelForWeightedSets(weightedSets: number): MuscleLevel {
  if (!Number.isFinite(weightedSets) || weightedSets <= 0) return 0;
  if (weightedSets >= 16) return 5;
  if (weightedSets >= 10) return 4;
  if (weightedSets >= 5) return 3;
  if (weightedSets >= 2) return 2;
  return 1;
}

/**
 * Recency mode thresholds, in whole days since the last qualifying set.
 * Stated exactly as implemented (lower bounds):
 *
 *   never trained  → L0 (grey, no data)
 *   days >= 8      → L1
 *   6 <= days < 8  → L2
 *   4 <= days < 6  → L3
 *   2 <= days < 4  → L4
 *   days < 2       → L5 (trained today or yesterday)
 */
export function levelForDaysSince(daysSince: number | undefined): MuscleLevel {
  if (daysSince === undefined || !Number.isFinite(daysSince)) return 0;
  if (daysSince >= 8) return 1;
  if (daysSince >= 6) return 2;
  if (daysSince >= 4) return 3;
  if (daysSince >= 2) return 4;
  return 5;
}

/**
 * The 1-based index into {@link LEVEL_COLORS} for a level: L0 → 1 (grey),
 * L5 → 6 (green).
 *
 * No clamping is needed — `MuscleLevel` is the closed union `0|1|2|3|4|5`, so
 * the result is provably inside 1..6. This is exactly the 1-based index the
 * SVG library expects (`intensity: 1` → `colors[0]`).
 */
export function intensityForLevel(level: MuscleLevel): number {
  return level + 1;
}

/** Rounds to two decimals, mirroring `calc.ts` so derived numbers match. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Collapses an exercise's target list into one weight per slug.
 *
 * If the same slug is listed as both primary and secondary — a data mistake,
 * but cheap to survive — the MAXIMUM weight wins, so the set is worth at most
 * 1.0 for that muscle and never 1.5.
 */
export function collapseTargetWeights(
  targets: readonly MuscleTarget[],
): ReadonlyMap<MuscleSlug, number> {
  const weights = new Map<MuscleSlug, number>();
  for (const target of targets) {
    const weight = target.weight === 1 ? 1 : SCORE_CONFIG.secondaryWeight;
    const previous = weights.get(target.slug);
    if (previous === undefined || weight > previous) {
      weights.set(target.slug, weight);
    }
  }
  return weights;
}

/**
 * Computes the status of all 16 muscles.
 *
 * Rules (all covered by tests):
 *  1. Warmup sets never count.
 *  2. Only `isDone` sets count (same gate as `setVolume`).
 *  3. A contributing set is worth 1.0 for its primary muscles and
 *     `secondaryWeight` (0.5) for its secondary ones; a duplicated slug never
 *     exceeds 1.0. Note that reps/weight are NOT required to be positive here:
 *     a logged bodyweight set is real training stimulus even though `setVolume`
 *     scores it 0.
 *  4. `weightedSets7d` only sums sets in the rolling window — the last
 *     `windowDays` calendar days *including today*, i.e. today-(6) .. today,
 *     compared on local day boundaries (never on raw milliseconds).
 *  5. `daysSince` / `lastTrainedISO` / `neglected` look at the whole history
 *     handed in, not just the window, so recency mode can distinguish "2 days
 *     ago" from "3 weeks ago".
 *  6. Sessions dated in the future are ignored defensively (clock skew, manual
 *     date edit); they cannot invent negative "days since".
 *  7. Sets of exercises missing from `exercises` are skipped, matching
 *     `groupVolumeByMuscle`.
 */
export function computeMuscleStatus(input: {
  sessions: readonly WorkoutSession[];
  exercises: readonly Exercise[];
  now?: Date;
  mode?: ColorMode;
}): MuscleStatusSnapshot {
  const now = input.now ?? new Date();
  const mode: ColorMode = input.mode ?? 'volume';
  const today = startOfDay(now);

  const weightsByExercise = new Map<string, ReadonlyMap<MuscleSlug, number>>();
  for (const exercise of input.exercises) {
    weightsByExercise.set(exercise.id, collapseTargetWeights(resolveMuscleTargets(exercise)));
  }

  /** Weighted sets inside the window, per slug. */
  const windowWeights = new Map<MuscleSlug, number>();
  /** Smallest `daysSince` seen per slug, across the full history. */
  const lastTrained = new Map<MuscleSlug, number>();

  for (const session of input.sessions) {
    // Calendar-day distance from the session to today, in whole local days.
    const daysAgo = daysBetween(session.date, today);
    if (daysAgo < 0) continue; // future-dated: ignore
    const inWindow = daysAgo <= SCORE_CONFIG.windowDays - 1;

    for (const set of session.sets) {
      if (!set.isDone || set.isWarmup) continue;
      const weights = weightsByExercise.get(set.exerciseId);
      if (weights === undefined) continue;

      weights.forEach((weight, slug) => {
        if (inWindow) {
          windowWeights.set(slug, (windowWeights.get(slug) ?? 0) + weight);
        }
        const previous = lastTrained.get(slug);
        if (previous === undefined || daysAgo < previous) {
          lastTrained.set(slug, daysAgo);
        }
      });
    }
  }

  /** Builds the status of one muscle from the aggregates collected above. */
  const activityFor = (slug: MuscleSlug): MuscleActivity => {
    const weightedSets7d = round2(windowWeights.get(slug) ?? 0);
    const daysSince = lastTrained.get(slug);
    const level =
      mode === 'recency' ? levelForDaysSince(daysSince) : levelForWeightedSets(weightedSets7d);
    return {
      slug,
      weightedSets7d,
      lastTrainedISO: daysSince === undefined ? undefined : toISODate(addDays(today, -daysSince)),
      daysSince,
      level,
      intensity: intensityForLevel(level),
    };
  };

  // Written as an exhaustive literal rather than `Object.fromEntries`, so the
  // compiler proves at build time that no slug is missing from the record.
  const bySlug: Record<MuscleSlug, MuscleActivity> = {
    abs: activityFor('abs'),
    obliques: activityFor('obliques'),
    'lower-back': activityFor('lower-back'),
    chest: activityFor('chest'),
    'upper-back': activityFor('upper-back'),
    trapezius: activityFor('trapezius'),
    deltoids: activityFor('deltoids'),
    biceps: activityFor('biceps'),
    triceps: activityFor('triceps'),
    forearm: activityFor('forearm'),
    quadriceps: activityFor('quadriceps'),
    hamstring: activityFor('hamstring'),
    gluteal: activityFor('gluteal'),
    adductors: activityFor('adductors'),
    calves: activityFor('calves'),
    tibialis: activityFor('tibialis'),
  };

  // Never-trained muscles are the MOST neglected, so they sort first. Among
  // themselves they keep `MUSCLES` order (Array#sort is stable), which makes the
  // list deterministic: abs, obliques, lower-back for a brand new install.
  const candidates: NeglectedMuscle[] = MUSCLES.map(
    (muscle): NeglectedMuscle => ({ slug: muscle.slug, daysSince: lastTrained.get(muscle.slug) }),
  )
    // A muscle trained today is not neglected at all.
    .filter((entry) => entry.daysSince === undefined || entry.daysSince > 0)
    .sort((a, b) => {
      if (a.daysSince === undefined && b.daysSince === undefined) return 0;
      if (a.daysSince === undefined) return -1;
      if (b.daysSince === undefined) return 1;
      return b.daysSince - a.daysSince;
    });

  return { bySlug, neglected: candidates.slice(0, 3) };
}
