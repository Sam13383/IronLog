/**
 * Strength standards — the five anchor lifts and their bodyweight-ratio tiers.
 *
 * ## Where these numbers come from
 *
 * The tables are **community percentile tables**, not clinical norms
 * (`docs/MUSCLE_BALANCE.md` §2.1, tagged *Heuristic* there). Each cell is the
 * ratio of a single-rep maximum to bodyweight at the **5th / 20th / 50th /
 * 80th / 95th percentile** of the logged-lift population, which is what the
 * five tiers Beginner / Novice / Intermediate / Advanced / Elite stand for in
 * this file. The 50th percentile — Intermediate — is the median of people who
 * log their lifts, so it overstates the middle of the general population
 * (§2.1 caveat a). Research date: **2026-12-02** (§9).
 *
 * The published sources disagree slightly (bench "intermediate" is 1.0× on one
 * table and 1.25× on another), and the disagreement cannot be resolved from
 * them. The resolution is a single table in a single file with a version
 * constant: two screens must never read two copies, and changing a threshold
 * bumps {@link STANDARDS_VERSION} so an old rating can be recognised as old
 * rather than silently re-derived (§2.1 caveat c).
 *
 * `exerciseName` values are the seeded exercise names from
 * `src/data/seed/exercises.ts` (verified, not assumed): matching is by name
 * because seed ids are generated per install.
 *
 * Pure data plus pure functions: no I/O, no clock, no React.
 */

import { round } from '@/domain/trend';

/** Bumped whenever a threshold in {@link LIFT_STANDARDS} changes. */
export const STANDARDS_VERSION = '1.0.0';

/** The five lifts that carry a strength standard in v1. */
export type LiftKey = 'benchPress' | 'backSquat' | 'deadlift' | 'overheadPress' | 'barbellRow';

/** 1 Beginner … 5 Elite. `0` is reserved by the caller as the "no data" sentinel. */
export type StrengthTier = 1 | 2 | 3 | 4 | 5;

/** One lift's five ratio thresholds, per reference sex. */
export interface LiftStandard {
  key: LiftKey;
  /** Display name of the lift, e.g. `Bench Press`. */
  name: string;
  /** Seeded exercise name this lift is matched against, e.g. `Barbell Bench Press`. */
  exerciseName: string;
  /** Beginner / Novice / Intermediate / Advanced / Elite, at 5/20/50/80/95th percentile. */
  male: readonly [number, number, number, number, number];
  female: readonly [number, number, number, number, number];
}

/**
 * §2.1, verbatim. Row order is the display order of the strength card.
 *
 * Male:  bench 0.50 / 0.75 / 1.00 / 1.50 / 2.00
 *        squat 0.75 / 1.25 / 1.50 / 2.25 / 2.75
 *        dead  1.00 / 1.50 / 2.00 / 2.50 / 3.00
 *        ohp   0.35 / 0.55 / 0.80 / 1.10 / 1.40
 *        row   0.50 / 0.75 / 1.00 / 1.50 / 1.75
 * Female: bench 0.30 / 0.50 / 0.75 / 1.00 / 1.50
 *        squat 0.50 / 0.75 / 1.25 / 1.50 / 2.00
 *        dead  0.75 / 1.00 / 1.50 / 1.75 / 2.50
 *        ohp   0.20 / 0.35 / 0.50 / 0.75 / 1.00
 *        row   0.30 / 0.45 / 0.65 / 0.90 / 1.20
 */
export const LIFT_STANDARDS: Record<LiftKey, LiftStandard> = {
  benchPress: {
    key: 'benchPress',
    name: 'Bench Press',
    exerciseName: 'Barbell Bench Press',
    male: [0.5, 0.75, 1.0, 1.5, 2.0],
    female: [0.3, 0.5, 0.75, 1.0, 1.5],
  },
  backSquat: {
    key: 'backSquat',
    name: 'Back Squat',
    exerciseName: 'Barbell Back Squat',
    male: [0.75, 1.25, 1.5, 2.25, 2.75],
    female: [0.5, 0.75, 1.25, 1.5, 2.0],
  },
  deadlift: {
    key: 'deadlift',
    name: 'Deadlift',
    exerciseName: 'Deadlift',
    male: [1.0, 1.5, 2.0, 2.5, 3.0],
    female: [0.75, 1.0, 1.5, 1.75, 2.5],
  },
  overheadPress: {
    key: 'overheadPress',
    name: 'Overhead Press',
    exerciseName: 'Overhead Press',
    male: [0.35, 0.55, 0.8, 1.1, 1.4],
    female: [0.2, 0.35, 0.5, 0.75, 1.0],
  },
  barbellRow: {
    key: 'barbellRow',
    name: 'Barbell Row',
    exerciseName: 'Barbell Row',
    male: [0.5, 0.75, 1.0, 1.5, 1.75],
    female: [0.3, 0.45, 0.65, 0.9, 1.2],
  },
};

/** The five anchor lifts, in display order. */
export const ANCHOR_LIFT_KEYS: readonly LiftKey[] = [
  'benchPress',
  'backSquat',
  'deadlift',
  'overheadPress',
  'barbellRow',
];

/** Tier labels, 1 Beginner … 5 Elite. */
export const TIER_LABELS: Record<StrengthTier, string> = {
  1: 'Beginner',
  2: 'Novice',
  3: 'Intermediate',
  4: 'Advanced',
  5: 'Elite',
};

/**
 * Normalised seed name → lift, built once. Names are compared case-insensitively
 * and trimmed, so a hand-typed "barbell bench press " still matches while a
 * renamed exercise simply produces no standard (§3.1: the feature degrades, it
 * does not guess).
 */
const LIFT_BY_EXERCISE_NAME: ReadonlyMap<string, LiftKey> = new Map(
  ANCHOR_LIFT_KEYS.map((key): [string, LiftKey] => [
    LIFT_STANDARDS[key].exerciseName.trim().toLowerCase(),
    key,
  ]),
);

/**
 * The anchor lift an exercise name belongs to, or `undefined` when the name is
 * not one of the five seeded anchor lifts. Case-insensitive and trimmed.
 */
export function anchorLiftForExerciseName(name: string): LiftKey | undefined {
  return LIFT_BY_EXERCISE_NAME.get(name.trim().toLowerCase());
}

/** The five ratio thresholds for one lift and reference sex. */
export function thresholdsFor(
  key: LiftKey,
  sex: 'male' | 'female',
): readonly [number, number, number, number, number] {
  const standard = LIFT_STANDARDS[key];
  return sex === 'female' ? standard.female : standard.male;
}

/**
 * Tier for a bodyweight ratio:
 * `clamp(count(thresholds ≤ ratio), 1, 5)`.
 *
 * A ratio below the Beginner threshold is **Beginner (1), never 0** — `0` is
 * reserved by the caller as the "no data" sentinel, so a real measurement can
 * never be confused with a missing one. A non-finite ratio is treated as `0`
 * and therefore also lands on Beginner.
 */
export function tierForRatio(
  ratio: number,
  thresholds: readonly [number, number, number, number, number],
): StrengthTier {
  const safe = Number.isFinite(ratio) ? ratio : 0;
  const count = thresholds.filter((threshold) => threshold <= safe).length;
  if (count >= 5) return 5;
  if (count === 4) return 4;
  if (count === 3) return 3;
  if (count === 2) return 2;
  return 1;
}

/**
 * Position of a ratio relative to the Intermediate (median) threshold, in
 * percent: `ratio / thresholds[2] × 100`, capped at **250**.
 *
 * The cap exists so a mis-entered weight cannot produce a five-digit
 * percentage. The value is used for display and ranking only, never as an
 * input to a threshold (§3.1 step 5). A non-finite ratio is treated as `0`.
 */
export function percentOfIntermediate(
  ratio: number,
  thresholds: readonly [number, number, number, number, number],
): number {
  const safe = Number.isFinite(ratio) ? ratio : 0;
  const intermediate = thresholds[2];
  if (!Number.isFinite(intermediate) || intermediate <= 0) return 0;
  return Math.min(250, round((safe / intermediate) * 100, 1));
}

/** Progress breakdown for a lift's strength standard card. */
export interface StrengthTierProgress {
  /** Current achieved tier (1 Beginner … 5 Elite). */
  tier: StrengthTier;
  /** Label for the current tier, e.g. `Intermediate`. */
  tierLabel: string;
  /** Current e1RM-to-bodyweight ratio, rounded to 2 decimals. */
  ratio: number;
  /** Target tier the progress bar measures toward (next tier, or Elite when already Elite, or Beginner when below Beginner). */
  targetTier: StrengthTier;
  /** Display label of the target tier, e.g. `Advanced`. */
  targetTierLabel: string;
  /** Bodyweight ratio required for `targetTier`, e.g. `1.5`. */
  targetRatio: number;
  /**
   * Percentage of `targetRatio` achieved (0–99.9 while below `targetRatio`,
   * or 100–250 when already at/above Elite).
   */
  percentOfTarget: number;
  /** Progress bar fill fraction in `0..1`. */
  barFill: number;
  /**
   * Optional marker position in `0..1` showing where the current tier's floor
   * sits relative to `targetRatio`.
   */
  currentTierMarker?: number;
}

/**
 * Computes consistent tier, target standard, percentage, and bar fill for a
 * bodyweight ratio so the badge, headline percentage, caption, and meter all
 * describe the exact same milestone.
 */
export function strengthTierProgress(
  ratio: number,
  thresholds: readonly [number, number, number, number, number],
): StrengthTierProgress {
  const safe = Number.isFinite(ratio) && ratio > 0 ? ratio : 0;
  const tier = tierForRatio(safe, thresholds);
  const tierLabel = TIER_LABELS[tier];

  // Below Beginner threshold: measure progress toward Beginner (thresholds[0]).
  if (safe < thresholds[0]) {
    const targetRatio = thresholds[0];
    const rawPct = targetRatio > 0 ? (safe / targetRatio) * 100 : 0;
    return {
      tier,
      tierLabel,
      ratio: round(safe, 2),
      targetTier: 1,
      targetTierLabel: TIER_LABELS[1],
      targetRatio,
      percentOfTarget: Math.min(99.9, round(rawPct, 1)),
      barFill: targetRatio > 0 ? Math.min(1, safe / targetRatio) : 0,
    };
  }

  // Already at Elite (5/5): measure against the Elite threshold (can exceed 100%).
  if (tier === 5) {
    const targetRatio = thresholds[4];
    const rawPct = targetRatio > 0 ? (safe / targetRatio) * 100 : 100;
    return {
      tier,
      tierLabel,
      ratio: round(safe, 2),
      targetTier: 5,
      targetTierLabel: TIER_LABELS[5],
      targetRatio,
      percentOfTarget: Math.min(250, round(rawPct, 1)),
      barFill: 1,
    };
  }

  // Tiers 1..4 (at or above current floor, below next tier): measure toward next tier.
  const currentFloor = thresholds[tier - 1];
  const nextTier = (tier + 1) as StrengthTier;
  const targetRatio = thresholds[tier];
  const rawPct = targetRatio > 0 ? (safe / targetRatio) * 100 : 0;
  // Never round to 100.0% while still strictly below the next tier threshold.
  const percentOfTarget = Math.min(99.9, round(rawPct, 1));
  const barFill = targetRatio > 0 ? Math.min(1, safe / targetRatio) : 0;
  const currentTierMarker =
    targetRatio > 0 && currentFloor > 0 && currentFloor < targetRatio
      ? currentFloor / targetRatio
      : undefined;

  return {
    tier,
    tierLabel,
    ratio: round(safe, 2),
    targetTier: nextTier,
    targetTierLabel: TIER_LABELS[nextTier],
    targetRatio,
    percentOfTarget,
    barFill,
    ...(currentTierMarker === undefined ? {} : { currentTierMarker }),
  };
}
