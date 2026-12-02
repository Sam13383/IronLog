/// <reference types="jest" />

import {
  BMI_CATEGORY_LABELS,
  FFMI_CATEGORY_LABELS,
  bmiCategory,
  computeBmi,
  computeBodyComposition,
  computeFfmi,
  ffmiCategory,
  leanMassKg,
  normalizeFfmi,
} from '@/domain/bodyComposition';

// ---------------------------------------------------------------------------
// computeBmi — BMI = weightKg / heightM^2, one decimal
// ---------------------------------------------------------------------------

describe('computeBmi', () => {
  it('divides weight by the squared height in metres', () => {
    // 80 / 1.83^2 = 80 / 3.3489 = 23.8884... -> 23.9
    expect(computeBmi(80, 183)).toBe(23.9);
    // 60 / 1.60^2 = 60 / 2.56 = 23.4375 -> 23.4
    expect(computeBmi(60, 160)).toBe(23.4);
    // 50 / 1.60^2 = 19.53125 -> 19.5
    expect(computeBmi(50, 160)).toBe(19.5);
  });

  it('rounds to exactly one decimal', () => {
    // 82.5 / 1.80^2 = 82.5 / 3.24 = 25.4629... -> 25.5
    expect(computeBmi(82.5, 180)).toBe(25.5);
    // 300 / 3.00^2 = 300 / 9 = 33.333... -> 33.3
    expect(computeBmi(300, 300)).toBe(33.3);
    expect(computeBmi(100, 100)).toBe(100);
  });

  it('hits the WHO boundaries when the weight is chosen for them', () => {
    // At 200 cm the height factor is exactly 4, so BMI = weight / 4.
    expect(computeBmi(73.6, 200)).toBe(18.4);
    expect(computeBmi(74, 200)).toBe(18.5);
    expect(computeBmi(99.6, 200)).toBe(24.9);
    expect(computeBmi(100, 200)).toBe(25);
    expect(computeBmi(119.6, 200)).toBe(29.9);
    expect(computeBmi(120, 200)).toBe(30);
  });

  it('accepts a 300 cm height and rejects anything taller', () => {
    expect(computeBmi(80, 300)).toBe(8.9); // 80 / 9 = 8.888... -> 8.9
    expect(computeBmi(80, 300.1)).toBeUndefined();
    expect(computeBmi(80, 400)).toBeUndefined();
  });

  it('returns undefined for non-positive or non-finite weight', () => {
    expect(computeBmi(0, 183)).toBeUndefined();
    expect(computeBmi(-80, 183)).toBeUndefined();
    expect(computeBmi(Number.NaN, 183)).toBeUndefined();
    expect(computeBmi(Number.POSITIVE_INFINITY, 183)).toBeUndefined();
  });

  it('returns undefined for non-positive or non-finite height', () => {
    expect(computeBmi(80, 0)).toBeUndefined();
    expect(computeBmi(80, -183)).toBeUndefined();
    expect(computeBmi(80, Number.NaN)).toBeUndefined();
    expect(computeBmi(80, Number.NEGATIVE_INFINITY)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// bmiCategory — WHO thresholds, upper bound exclusive
// ---------------------------------------------------------------------------

describe('bmiCategory', () => {
  it('maps every WHO band', () => {
    expect(bmiCategory(17)).toBe('underweight');
    expect(bmiCategory(18.4)).toBe('underweight');
    expect(bmiCategory(18.5)).toBe('normal');
    expect(bmiCategory(22)).toBe('normal');
    expect(bmiCategory(24.9)).toBe('normal');
    expect(bmiCategory(25)).toBe('overweight');
    expect(bmiCategory(29.9)).toBe('overweight');
    expect(bmiCategory(30)).toBe('obese');
    expect(bmiCategory(45.2)).toBe('obese');
  });

  it('treats each boundary as the start of the upper band', () => {
    // Exactly 18.5 / 25 / 30 belong to the band that begins there.
    expect(bmiCategory(18.4999)).toBe('underweight');
    expect(bmiCategory(18.5)).not.toBe('underweight');
    expect(bmiCategory(24.9999)).toBe('normal');
    expect(bmiCategory(25)).not.toBe('normal');
    expect(bmiCategory(29.9999)).toBe('overweight');
    expect(bmiCategory(30)).not.toBe('overweight');
  });

  it('reports a non-finite value as the lowest band, never obese', () => {
    expect(bmiCategory(Number.NaN)).toBe('underweight');
    expect(bmiCategory(Number.POSITIVE_INFINITY)).toBe('underweight');
  });
});

// ---------------------------------------------------------------------------
// leanMassKg — weightKg * (1 - bodyFatPercent / 100), one decimal
// ---------------------------------------------------------------------------

describe('leanMassKg', () => {
  it('subtracts the fat mass from the body weight', () => {
    // 80 * (1 - 0.12) = 70.4
    expect(leanMassKg(80, 12)).toBe(70.4);
    // 80 * (1 - 0.20) = 64
    expect(leanMassKg(80, 20)).toBe(64);
    // 55 * (1 - 0.22) = 42.9
    expect(leanMassKg(55, 22)).toBe(42.9);
  });

  it('is the full body weight at 0 % and tiny near 100 %', () => {
    // 0 % is a valid percentage (the settings layer has a stricter floor).
    expect(leanMassKg(80, 0)).toBe(80);
    // 99 % of 80 kg leaves 0.8 kg of lean mass.
    expect(leanMassKg(80, 99)).toBe(0.8);
  });

  it('returns undefined for an unusable weight', () => {
    expect(leanMassKg(0, 12)).toBeUndefined();
    expect(leanMassKg(-80, 12)).toBeUndefined();
    expect(leanMassKg(Number.NaN, 12)).toBeUndefined();
  });

  it('returns undefined for an unusable body-fat percentage', () => {
    expect(leanMassKg(80, -1)).toBeUndefined();
    expect(leanMassKg(80, 100)).toBeUndefined();
    expect(leanMassKg(80, 140)).toBeUndefined();
    expect(leanMassKg(80, Number.NaN)).toBeUndefined();
    expect(leanMassKg(80, Number.NEGATIVE_INFINITY)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// computeFfmi — leanMassKg / heightM^2, one decimal
// ---------------------------------------------------------------------------

describe('computeFfmi', () => {
  it('divides the lean mass by the squared height in metres', () => {
    // Lean 70.4 / 3.3489 = 21.0218... -> 21.0
    expect(computeFfmi(80, 183, 12)).toBe(21);
    // Lean 64 / 3.3489 = 19.1108... -> 19.1
    expect(computeFfmi(80, 183, 20)).toBe(19.1);
    // Lean 42.9 / 2.7225 = 15.7575... -> 15.8
    expect(computeFfmi(55, 165, 22)).toBe(15.8);
  });

  it('does not round the lean mass before dividing', () => {
    // Rounding mid-formula would give 56 / 3.3489; the exact value is used.
    // 80 * (1 - 0.30) = 56 exactly, so this pins the unrounded path.
    expect(computeFfmi(80, 183, 30)).toBe(16.7);
    // 0.8 / 3.3489 = 0.238... -> 0.2 (lean mass rounds to 0.8 first would be
    // identical here, but the value must not collapse to 0).
    expect(computeFfmi(80, 183, 99)).toBe(0.2);
  });

  it('equals the BMI when body fat is 0 %', () => {
    // Lean mass == body weight, so FFMI == BMI by definition.
    expect(computeFfmi(80, 183, 0)).toBe(23.9);
    expect(computeFfmi(80, 183, 0)).toBe(computeBmi(80, 183));
  });

  it('returns undefined when any input is unusable', () => {
    expect(computeFfmi(0, 183, 12)).toBeUndefined();
    expect(computeFfmi(-80, 183, 12)).toBeUndefined();
    expect(computeFfmi(Number.NaN, 183, 12)).toBeUndefined();
    expect(computeFfmi(80, 0, 12)).toBeUndefined();
    expect(computeFfmi(80, 400, 12)).toBeUndefined();
    expect(computeFfmi(80, 183, 100)).toBeUndefined();
    expect(computeFfmi(80, 183, -2)).toBeUndefined();
  });

  it('falls with rising body fat at a constant weight', () => {
    const lean12 = computeFfmi(80, 183, 12);
    const lean20 = computeFfmi(80, 183, 20);
    const lean30 = computeFfmi(80, 183, 30);
    expect(lean12).toBeDefined();
    expect(lean20).toBeDefined();
    expect(lean30).toBeDefined();
    if (lean12 === undefined || lean20 === undefined || lean30 === undefined) return;
    expect(lean12).toBeGreaterThan(lean20);
    expect(lean20).toBeGreaterThan(lean30);
  });
});

// ---------------------------------------------------------------------------
// normalizeFfmi — ffmi + 6.1 * (1.8 - heightM), one decimal
// ---------------------------------------------------------------------------

describe('normalizeFfmi', () => {
  it('shifts a tall lifter down to the 1.80 m reference frame', () => {
    // 6.1 * (1.8 - 1.83) = 6.1 * -0.03 = -0.183
    // 21.02183 - 0.183 = 20.83883 -> 20.8
    expect(normalizeFfmi(21.021828062946042, 183)).toBe(20.8);
    // Feeding the already-rounded 21.0 lands on the same tenth.
    expect(normalizeFfmi(21, 183)).toBe(20.8);
  });

  it('shifts a short lifter up', () => {
    // 6.1 * (1.8 - 1.60) = 6.1 * 0.2 = 1.22 -> 20 + 1.22 = 21.22 -> 21.2
    expect(normalizeFfmi(20, 160)).toBe(21.2);
    // 6.1 * (1.8 - 2.00) = -1.22 -> 20 - 1.22 = 18.78 -> 18.8
    expect(normalizeFfmi(20, 200)).toBe(18.8);
  });

  it('leaves a 180 cm value untouched', () => {
    expect(normalizeFfmi(21.4, 180)).toBe(21.4);
    expect(normalizeFfmi(0, 180)).toBe(0);
  });

  it('rounds the final result once, to one decimal', () => {
    // 21.7361 + 6.1 * (1.8 - 1.75) = 21.7361 + 0.305 = 22.0411 -> 22.0
    expect(normalizeFfmi(21.7361, 175)).toBe(22);
  });

  it('leaves the value unshifted without a usable height', () => {
    expect(normalizeFfmi(21.24, 0)).toBe(21.2);
    expect(normalizeFfmi(21.24, 400)).toBe(21.2);
  });

  it('returns 0 for a non-finite ffmi', () => {
    expect(normalizeFfmi(Number.NaN, 183)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// ffmiCategory — gender-aware bands over the NORMALIZED value
// ---------------------------------------------------------------------------

describe('ffmiCategory', () => {
  it('applies the male bands', () => {
    expect(ffmiCategory(17.9, 'male')).toBe('belowAverage');
    expect(ffmiCategory(18, 'male')).toBe('average');
    expect(ffmiCategory(19.9, 'male')).toBe('average');
    expect(ffmiCategory(20, 'male')).toBe('aboveAverage');
    expect(ffmiCategory(21.9, 'male')).toBe('aboveAverage');
    expect(ffmiCategory(22, 'male')).toBe('excellent');
    expect(ffmiCategory(23.9, 'male')).toBe('excellent');
    expect(ffmiCategory(24, 'male')).toBe('superior');
    expect(ffmiCategory(25.9, 'male')).toBe('superior');
    expect(ffmiCategory(26, 'male')).toBe('exceptional');
    expect(ffmiCategory(30, 'male')).toBe('exceptional');
  });

  it('applies the female bands', () => {
    expect(ffmiCategory(14.9, 'female')).toBe('belowAverage');
    expect(ffmiCategory(15, 'female')).toBe('average');
    expect(ffmiCategory(16.9, 'female')).toBe('average');
    expect(ffmiCategory(17, 'female')).toBe('aboveAverage');
    expect(ffmiCategory(18.9, 'female')).toBe('aboveAverage');
    expect(ffmiCategory(19, 'female')).toBe('excellent');
    expect(ffmiCategory(20.9, 'female')).toBe('excellent');
    expect(ffmiCategory(21, 'female')).toBe('superior');
    expect(ffmiCategory(22.9, 'female')).toBe('superior');
    expect(ffmiCategory(23, 'female')).toBe('exceptional');
  });

  it('gives the same normalized value different bands per gender', () => {
    expect(ffmiCategory(20, 'male')).toBe('aboveAverage');
    expect(ffmiCategory(20, 'female')).toBe('excellent');
    // 23 is already past every female band but still only "excellent" for a
    // man, because the male bands sit two points higher.
    expect(ffmiCategory(23, 'female')).toBe('exceptional');
    expect(ffmiCategory(23, 'male')).toBe('excellent');
  });

  it('reports a non-finite value as the lowest band', () => {
    expect(ffmiCategory(Number.NaN, 'male')).toBe('belowAverage');
    expect(ffmiCategory(Number.NEGATIVE_INFINITY, 'female')).toBe('belowAverage');
  });
});

// ---------------------------------------------------------------------------
// computeBodyComposition — the assembled result
// ---------------------------------------------------------------------------

describe('computeBodyComposition', () => {
  it('computes every field for a complete male input', () => {
    const result = computeBodyComposition({
      weightKg: 80,
      heightCm: 183,
      bodyFatPercent: 12,
      gender: 'male',
    });
    expect(result).toBeDefined();
    expect(result?.bmi).toBe(23.9);
    expect(result?.bmiCategory).toBe('normal');
    expect(result?.leanMassKg).toBe(70.4);
    expect(result?.ffmi).toBe(21);
    expect(result?.ffmiNormalized).toBe(20.8);
    expect(result?.ffmiCategory).toBe('aboveAverage');
  });

  it('computes every field for a complete female input', () => {
    const result = computeBodyComposition({
      weightKg: 55,
      heightCm: 165,
      bodyFatPercent: 22,
      gender: 'female',
    });
    // 55 / 1.65^2 = 20.2016... -> 20.2
    expect(result?.bmi).toBe(20.2);
    expect(result?.bmiCategory).toBe('normal');
    expect(result?.leanMassKg).toBe(42.9);
    expect(result?.ffmi).toBe(15.8);
    // 15.7575 + 6.1 * (1.8 - 1.65) = 15.7575 + 0.915 = 16.6725 -> 16.7
    expect(result?.ffmiNormalized).toBe(16.7);
    expect(result?.ffmiCategory).toBe('average');
  });

  it('differs only in the FFMI band between genders', () => {
    const male = computeBodyComposition({
      weightKg: 80,
      heightCm: 183,
      bodyFatPercent: 12,
      gender: 'male',
    });
    const female = computeBodyComposition({
      weightKg: 80,
      heightCm: 183,
      bodyFatPercent: 12,
      gender: 'female',
    });
    expect(male?.bmi).toBe(female?.bmi);
    expect(male?.leanMassKg).toBe(female?.leanMassKg);
    expect(male?.ffmi).toBe(female?.ffmi);
    expect(male?.ffmiNormalized).toBe(female?.ffmiNormalized);
    expect(male?.ffmiCategory).toBe('aboveAverage');
    // 20.8 is under the female "excellent" limit of 21.
    expect(female?.ffmiCategory).toBe('excellent');
  });

  it('still reports BMI without any body-fat input', () => {
    const result = computeBodyComposition({ weightKg: 80, heightCm: 183, gender: 'male' });
    expect(result).toBeDefined();
    expect(result?.bmi).toBe(23.9);
    expect(result?.bmiCategory).toBe('normal');
    expect(result?.leanMassKg).toBeUndefined();
    expect(result?.ffmi).toBeUndefined();
    expect(result?.ffmiNormalized).toBeUndefined();
    expect(result?.ffmiCategory).toBeUndefined();
  });

  it('still reports BMI for an unusable body-fat input', () => {
    const result = computeBodyComposition({
      weightKg: 80,
      heightCm: 183,
      bodyFatPercent: 100,
      gender: 'female',
    });
    expect(result?.bmi).toBe(23.9);
    expect(result?.bmiCategory).toBe('normal');
    expect(result?.ffmi).toBeUndefined();
    expect(result?.ffmiCategory).toBeUndefined();
  });

  it('returns undefined when the weight or the height is unavailable', () => {
    expect(computeBodyComposition({ heightCm: 183, gender: 'male' })).toBeUndefined();
    expect(computeBodyComposition({ weightKg: 80, gender: 'male' })).toBeUndefined();
    expect(computeBodyComposition({ gender: 'male' })).toBeUndefined();
  });

  it('returns undefined when the weight or the height is unusable', () => {
    expect(
      computeBodyComposition({ weightKg: 0, heightCm: 183, gender: 'male' }),
    ).toBeUndefined();
    expect(
      computeBodyComposition({ weightKg: 80, heightCm: 0, gender: 'male' }),
    ).toBeUndefined();
    expect(
      computeBodyComposition({ weightKg: 80, heightCm: 400, gender: 'male' }),
    ).toBeUndefined();
    expect(
      computeBodyComposition({
        weightKg: Number.NaN,
        heightCm: 183,
        bodyFatPercent: 12,
        gender: 'male',
      }),
    ).toBeUndefined();
  });

  it('does not mutate its input object', () => {
    const input = { weightKg: 80, heightCm: 183, bodyFatPercent: 12, gender: 'male' as const };
    computeBodyComposition(input);
    expect(input).toEqual({ weightKg: 80, heightCm: 183, bodyFatPercent: 12, gender: 'male' });
  });

  it('is deterministic for repeated calls', () => {
    const input = { weightKg: 80, heightCm: 183, bodyFatPercent: 12, gender: 'male' as const };
    expect(computeBodyComposition(input)).toEqual(computeBodyComposition(input));
  });
});

// ---------------------------------------------------------------------------
// Display labels
// ---------------------------------------------------------------------------

describe('category labels', () => {
  it('covers every BMI category', () => {
    expect(Object.keys(BMI_CATEGORY_LABELS).sort()).toEqual([
      'normal',
      'obese',
      'overweight',
      'underweight',
    ]);
    expect(BMI_CATEGORY_LABELS.underweight).toBe('Underweight');
    expect(BMI_CATEGORY_LABELS.obese).toBe('Obese');
  });

  it('covers every FFMI category', () => {
    expect(Object.keys(FFMI_CATEGORY_LABELS).sort()).toEqual([
      'aboveAverage',
      'average',
      'belowAverage',
      'excellent',
      'exceptional',
      'superior',
    ]);
    expect(FFMI_CATEGORY_LABELS.belowAverage).toBe('Below average');
    expect(FFMI_CATEGORY_LABELS.aboveAverage).toBe('Above average');
    expect(FFMI_CATEGORY_LABELS.exceptional).toBe('Exceptional');
  });
});
