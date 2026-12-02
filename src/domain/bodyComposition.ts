/**
 * Body-composition maths: BMI, lean mass, FFMI and their interpretations.
 *
 * Pure and dependency free: no I/O, no clock, no React, no mutation of inputs.
 * Every function that can be handed nonsense returns `undefined` instead of
 * `NaN` or `0`, so a caller can branch on presence rather than sanity-check a
 * number. Derived values are rounded to one decimal AT THE END of each
 * computation, never mid-formula, so a chained result cannot accumulate the
 * error of an intermediate round.
 *
 * Units: weight in kilograms, height in centimetres, body fat in percent.
 */

/** WHO body-mass-index band. */
export type BmiCategory = 'underweight' | 'normal' | 'overweight' | 'obese';

/** Interpretation band of the height-normalized FFMI. */
export type FfmiCategory =
  | 'belowAverage'
  | 'average'
  | 'aboveAverage'
  | 'excellent'
  | 'superior'
  | 'exceptional';

/** Everything {@link computeBodyComposition} can derive from its three inputs. */
export interface BodyComposition {
  /** Body mass index, one decimal. Always present when the result exists. */
  bmi: number;
  /** WHO band of {@link bmi}. */
  bmiCategory: BmiCategory;
  /** Fat-free mass in kilograms, one decimal. Absent without a body fat input. */
  leanMassKg?: number;
  /** Raw fat-free mass index, one decimal. Absent without a body fat input. */
  ffmi?: number;
  /** Height-normalized FFMI, one decimal. Absent without a body fat input. */
  ffmiNormalized?: number;
  /** Interpretation of {@link ffmiNormalized}; needs the body fat input. */
  ffmiCategory?: FfmiCategory;
}

/** Tallest height accepted, in centimetres. Anything above is a typo or a unit mix-up. */
const MAX_HEIGHT_CM = 300;

/** Lowest body-fat percentage that is still a percentage. */
const MIN_BODY_FAT_PERCENT = 0;

/** Body fat at or above this is not a survivable percentage. */
const MAX_BODY_FAT_PERCENT = 100;

/** Rounds to one decimal. All public results pass through here exactly once. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** A weight is usable when it is a finite, positive number of kilograms. */
function isUsableWeight(weightKg: number): boolean {
  if (!Number.isFinite(weightKg)) return false;
  return weightKg > 0;
}

/** A height is usable when it is finite and inside (0, 300] centimetres. */
function isUsableHeight(heightCm: number): boolean {
  if (!Number.isFinite(heightCm)) return false;
  if (heightCm <= 0) return false;
  return heightCm <= MAX_HEIGHT_CM;
}

/** A body-fat value is usable when it is finite and inside [0, 100) percent. */
function isUsableBodyFat(bodyFatPercent: number): boolean {
  if (!Number.isFinite(bodyFatPercent)) return false;
  if (bodyFatPercent < MIN_BODY_FAT_PERCENT) return false;
  return bodyFatPercent < MAX_BODY_FAT_PERCENT;
}

/** Height in metres. Callers must have validated `heightCm` first. */
function heightInMetres(heightCm: number): number {
  return heightCm / 100;
}

/** Unrounded lean mass. Callers must have validated both inputs first. */
function rawLeanMassKg(weightKg: number, bodyFatPercent: number): number {
  return weightKg * (1 - bodyFatPercent / 100);
}

/** Unrounded FFMI. Callers must have validated all three inputs first. */
function rawFfmi(weightKg: number, heightCm: number, bodyFatPercent: number): number {
  const heightM = heightInMetres(heightCm);
  return rawLeanMassKg(weightKg, bodyFatPercent) / (heightM * heightM);
}

/**
 * Body mass index: `weightKg / heightM^2`.
 *
 * Returns `undefined` for a non-positive or non-finite weight, or a height
 * outside (0, 300] cm.
 */
export function computeBmi(weightKg: number, heightCm: number): number | undefined {
  if (!isUsableWeight(weightKg)) return undefined;
  if (!isUsableHeight(heightCm)) return undefined;
  const heightM = heightInMetres(heightCm);
  return round1(weightKg / (heightM * heightM));
}

/**
 * WHO band of a BMI value: `<18.5` underweight, `<25` normal, `<30`
 * overweight, everything else obese. A non-finite value has no meaningful band
 * and is reported as the lowest one rather than silently landing in `obese`.
 */
export function bmiCategory(bmi: number): BmiCategory {
  if (!Number.isFinite(bmi)) return 'underweight';
  if (bmi < 18.5) return 'underweight';
  if (bmi < 25) return 'normal';
  if (bmi < 30) return 'overweight';
  return 'obese';
}

/**
 * Lean (fat-free) mass: `weightKg * (1 - bodyFatPercent / 100)`, one decimal.
 *
 * Returns `undefined` for a non-positive/non-finite weight or a body fat
 * outside `[0, 100)` percent. `0 %` is a valid percentage (it simply means no
 * fat was measured); the settings layer separately refuses anything below its
 * own realistic floor of 3 %.
 */
export function leanMassKg(weightKg: number, bodyFatPercent: number): number | undefined {
  if (!isUsableWeight(weightKg)) return undefined;
  if (!isUsableBodyFat(bodyFatPercent)) return undefined;
  return round1(rawLeanMassKg(weightKg, bodyFatPercent));
}

/**
 * Fat-free mass index: `leanMassKg / heightM^2`, one decimal.
 *
 * Returns `undefined` when any input is unusable, i.e. when the lean mass or
 * the height it is indexed to is unavailable.
 */
export function computeFfmi(
  weightKg: number,
  heightCm: number,
  bodyFatPercent: number,
): number | undefined {
  if (!isUsableWeight(weightKg)) return undefined;
  if (!isUsableHeight(heightCm)) return undefined;
  if (!isUsableBodyFat(bodyFatPercent)) return undefined;
  return round1(rawFfmi(weightKg, heightCm, bodyFatPercent));
}

/**
 * Kouri-style height normalization: `ffmi + 6.1 * (1.8 - heightM)`.
 *
 * FFMI scales with height (taller bodies carry more lean mass at the same
 * muscularity), so a raw FFMI is only comparable between people of similar
 * height. This shifts every value to a 1.80 m reference frame and rounds to one
 * decimal. An unusable height leaves the value unshifted (rounded); a
 * non-finite `ffmi` yields `0`.
 */
export function normalizeFfmi(ffmi: number, heightCm: number): number {
  if (!Number.isFinite(ffmi)) return 0;
  if (!isUsableHeight(heightCm)) return round1(ffmi);
  return round1(ffmi + 6.1 * (1.8 - heightInMetres(heightCm)));
}

/** One interpretation band of the normalized FFMI. */
interface FfmiBand {
  /** Upper bound, exclusive: a value below this belongs to `category`. */
  limit: number;
  category: FfmiCategory;
}

/**
 * Reference bands for men, applied to the NORMALIZED FFMI.
 *
 * These are fitness-interpretation reference points commonly quoted for
 * natural lifters, NOT a medical classification: they say nothing about
 * health and are not diagnostic. Values at or above the last limit are
 * `exceptional`.
 */
const MALE_FFMI_BANDS: readonly FfmiBand[] = [
  { limit: 18, category: 'belowAverage' },
  { limit: 20, category: 'average' },
  { limit: 22, category: 'aboveAverage' },
  { limit: 24, category: 'excellent' },
  { limit: 26, category: 'superior' },
];

/**
 * Reference bands for women, applied to the NORMALIZED FFMI. Same caveat as
 * {@link MALE_FFMI_BANDS}: a fitness interpretation, not a medical one.
 */
const FEMALE_FFMI_BANDS: readonly FfmiBand[] = [
  { limit: 15, category: 'belowAverage' },
  { limit: 17, category: 'average' },
  { limit: 19, category: 'aboveAverage' },
  { limit: 21, category: 'excellent' },
  { limit: 23, category: 'superior' },
];

/**
 * Gender-aware interpretation of the NORMALIZED FFMI.
 *
 * The thresholds differ by gender, so the same normalized value can land in
 * different bands (e.g. 20 is `aboveAverage` for a man and `excellent` for a
 * woman). A non-finite value is reported as `belowAverage`.
 */
export function ffmiCategory(
  normalizedFfmi: number,
  gender: 'male' | 'female',
): FfmiCategory {
  if (!Number.isFinite(normalizedFfmi)) return 'belowAverage';
  const bands = gender === 'male' ? MALE_FFMI_BANDS : FEMALE_FFMI_BANDS;
  for (const band of bands) {
    if (normalizedFfmi < band.limit) return band.category;
  }
  return 'exceptional';
}

/**
 * Assembles every derivable number from the three inputs.
 *
 * Body weight and height are the minimum, because BMI needs both: without them
 * the result is `undefined`. Body fat is optional — when it is missing or
 * unusable, `bmi`/`bmiCategory` still populate and the FFMI fields stay
 * `undefined`, which is what lets the UI show a BMI card before the user has
 * entered anything else. `gender` only selects the FFMI band.
 */
export function computeBodyComposition(input: {
  weightKg?: number;
  heightCm?: number;
  bodyFatPercent?: number;
  gender: 'male' | 'female';
}): BodyComposition | undefined {
  const { weightKg, heightCm, bodyFatPercent, gender } = input;

  if (weightKg === undefined) return undefined;
  if (heightCm === undefined) return undefined;

  // Validates weight and height in one place; both are needed from here on.
  const bmi = computeBmi(weightKg, heightCm);
  if (bmi === undefined) return undefined;

  const composition: BodyComposition = { bmi, bmiCategory: bmiCategory(bmi) };

  if (bodyFatPercent === undefined) return composition;
  if (!isUsableBodyFat(bodyFatPercent)) return composition;

  // Weight, height and body fat are all validated at this point, so the raw
  // helpers and `normalizeFfmi` cannot fail; each result is rounded once, here.
  const normalizedFfmi = normalizeFfmi(rawFfmi(weightKg, heightCm, bodyFatPercent), heightCm);

  return {
    ...composition,
    leanMassKg: round1(rawLeanMassKg(weightKg, bodyFatPercent)),
    ffmi: round1(rawFfmi(weightKg, heightCm, bodyFatPercent)),
    ffmiNormalized: normalizedFfmi,
    ffmiCategory: ffmiCategory(normalizedFfmi, gender),
  };
}

/** Display labels for {@link BmiCategory}, in ascending order. */
export const BMI_CATEGORY_LABELS: Record<BmiCategory, string> = {
  underweight: 'Underweight',
  normal: 'Normal',
  overweight: 'Overweight',
  obese: 'Obese',
};

/** Display labels for {@link FfmiCategory}, in ascending order. */
export const FFMI_CATEGORY_LABELS: Record<FfmiCategory, string> = {
  belowAverage: 'Below average',
  average: 'Average',
  aboveAverage: 'Above average',
  excellent: 'Excellent',
  superior: 'Superior',
  exceptional: 'Exceptional',
};
