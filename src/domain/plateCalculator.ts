/**
 * Pure barbell plate calculator.
 *
 * Computes the per-side plate breakdown for a target total weight in either
 * kilograms or pounds, using standard gym plate denominations. Always rounds
 * down to the nearest achievable load so the user never accidentally overloads
 * the bar, and reports the exact remainder when the target is not a multiple
 * of the smallest available pair.
 */

import type { WeightUnit } from '@/lib/units';

/** Standard metric plates (kg), heaviest first. */
export const METRIC_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25] as const;

/** Standard imperial plates (lb), heaviest first. */
export const IMPERIAL_PLATES = [45, 35, 25, 10, 5, 2.5] as const;

/** Common barbell weights per unit. */
export const BAR_WEIGHT_PRESETS: Record<WeightUnit, readonly number[]> = {
  kg: [20, 15, 10],
  lbs: [45, 35, 15],
};

/** One plate denomination and how many of it go on EACH side of the bar. */
export interface PlateStackItem {
  weight: number;
  countPerSide: number;
}

/** Result of calculating a barbell load. */
export interface PlateCalculation {
  unit: WeightUnit;
  targetWeight: number;
  barWeight: number;
  /** Achieved total weight (bar + both sides). */
  achievedWeight: number;
  /** Weight loaded on one sleeve (sum of `perSide`). */
  perSideWeight: number;
  /** `targetWeight - achievedWeight`; 0 when exact, positive when rounded down. */
  remainder: number;
  /** True when `targetWeight <= barWeight`. */
  barOnly: boolean;
  /** Ordered heaviest-first list of plates for one side of the bar. */
  perSide: PlateStackItem[];
}

/** Default plate set for a unit. */
export function defaultPlatesForUnit(unit: WeightUnit): readonly number[] {
  return unit === 'kg' ? METRIC_PLATES : IMPERIAL_PLATES;
}

/** Default Olympic barbell weight for a unit (20 kg / 45 lb). */
export function defaultBarWeight(unit: WeightUnit): number {
  return unit === 'kg' ? 20 : 45;
}

/** Rounds to 2 decimal places to eliminate IEEE-754 drift (e.g. 1.25 * 3). */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Calculates the plates needed per side to reach `targetWeight` on a bar of
 * `barWeight` in `unit`.
 */
export function calculateBarbellPlates(
  targetWeight: number,
  unit: WeightUnit,
  barWeight: number = defaultBarWeight(unit),
  availablePlates: readonly number[] = defaultPlatesForUnit(unit),
): PlateCalculation {
  const safeBar = Number.isFinite(barWeight) && barWeight >= 0 ? round2(barWeight) : defaultBarWeight(unit);
  const safeTarget = Number.isFinite(targetWeight) && targetWeight > 0 ? round2(targetWeight) : 0;

  if (safeTarget <= safeBar) {
    return {
      unit,
      targetWeight: safeTarget,
      barWeight: safeBar,
      achievedWeight: safeBar,
      perSideWeight: 0,
      remainder: 0,
      barOnly: true,
      perSide: [],
    };
  }

  const platesSorted = [...availablePlates]
    .filter((p) => Number.isFinite(p) && p > 0)
    .sort((a, b) => b - a);

  let remainingPerSide = round2((safeTarget - safeBar) / 2);
  const perSide: PlateStackItem[] = [];

  for (const plate of platesSorted) {
    if (remainingPerSide + 1e-6 < plate) continue;
    const count = Math.floor((remainingPerSide + 1e-6) / plate);
    if (count > 0) {
      perSide.push({ weight: plate, countPerSide: count });
      remainingPerSide = round2(remainingPerSide - count * plate);
    }
  }

  const perSideWeight = round2(
    perSide.reduce((sum, item) => sum + item.weight * item.countPerSide, 0),
  );
  const achievedWeight = round2(safeBar + perSideWeight * 2);
  const remainder = round2(Math.max(0, safeTarget - achievedWeight));

  return {
    unit,
    targetWeight: safeTarget,
    barWeight: safeBar,
    achievedWeight,
    perSideWeight,
    remainder,
    barOnly: perSide.length === 0,
    perSide,
  };
}
