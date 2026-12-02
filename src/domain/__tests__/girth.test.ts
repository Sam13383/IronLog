/// <reference types="jest" />

import {
  GIRTH_SITES,
  asymmetry,
  girthSite,
  girthTrend,
  waistBands,
} from '@/domain/girth';
import type { GirthSite } from '@/domain/types';
import { addDays, toISODate } from '@/lib/dates';

/** A fixed Wednesday morning, so day boundaries are unambiguous. */
const NOW = new Date(2024, 2, 6, 9, 0, 0);

/** Local ISO date `daysAgo` days before {@link NOW}. */
function isoDaysAgo(daysAgo: number): string {
  return toISODate(addDays(NOW, -daysAgo));
}

/** The site definition for a known site. */
function definitionFor(site: GirthSite) {
  return GIRTH_SITES.find((definition) => definition.site === site);
}

// ---------------------------------------------------------------------------
// Site metadata
// ---------------------------------------------------------------------------

describe('GIRTH_SITES', () => {
  it('lists all nine sites in form order', () => {
    expect(GIRTH_SITES.map((definition) => definition.site)).toEqual([
      'neck',
      'shoulders',
      'chest',
      'waist',
      'hips',
      'upperArm',
      'forearm',
      'thigh',
      'calf',
    ]);
  });

  it('marks exactly the four limb sites as paired', () => {
    const paired = GIRTH_SITES.filter((definition) => definition.paired).map((d) => d.site);
    expect(paired).toEqual(['upperArm', 'forearm', 'thigh', 'calf']);
  });

  it('uses the 0.5 cm noise band for the compact sites', () => {
    expect(definitionFor('neck')?.noiseCm).toBe(0.5);
    expect(definitionFor('upperArm')?.noiseCm).toBe(0.5);
    expect(definitionFor('forearm')?.noiseCm).toBe(0.5);
    expect(definitionFor('calf')?.noiseCm).toBe(0.5);
  });

  it('uses the 1.0 cm noise band for the long-span sites', () => {
    expect(definitionFor('thigh')?.noiseCm).toBe(1.0);
    expect(definitionFor('chest')?.noiseCm).toBe(1.0);
    expect(definitionFor('hips')?.noiseCm).toBe(1.0);
    expect(definitionFor('waist')?.noiseCm).toBe(1.0);
    expect(definitionFor('shoulders')?.noiseCm).toBe(1.0);
  });

  it('links each site to the muscles its growth is evidence for', () => {
    expect(definitionFor('neck')?.muscles).toEqual(['trapezius']);
    expect(definitionFor('shoulders')?.muscles).toEqual(['deltoids']);
    expect(definitionFor('chest')?.muscles).toEqual(['chest']);
    expect(definitionFor('waist')?.muscles).toEqual(['abs', 'obliques']);
    expect(definitionFor('hips')?.muscles).toEqual(['gluteal']);
    expect(definitionFor('upperArm')?.muscles).toEqual(['biceps', 'triceps']);
    expect(definitionFor('forearm')?.muscles).toEqual(['forearm']);
    expect(definitionFor('thigh')?.muscles).toEqual(['quadriceps', 'hamstring', 'adductors']);
    expect(definitionFor('calf')?.muscles).toEqual(['calves', 'tibialis']);
  });

  it('covers every site exactly once and no site twice', () => {
    const covered = GIRTH_SITES.flatMap((definition) => definition.muscles);
    expect(new Set(covered).size).toBe(covered.length);
  });

  it('groups the sites into regions', () => {
    expect(definitionFor('neck')?.region).toBe('upper');
    expect(definitionFor('waist')?.region).toBe('torso');
    expect(definitionFor('calf')?.region).toBe('lower');
  });

  it('looks a site up by slug', () => {
    expect(girthSite('calf')?.label).toBe('Calf');
    expect(girthSite('upperArm')?.label).toBe('Upper Arm');
    expect(girthSite('waist')?.paired).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// asymmetry — §2.6 boundaries
// ---------------------------------------------------------------------------

describe('asymmetry', () => {
  it('calls anything below 0.5 cm within measurement error', () => {
    expect(asymmetry(38, 37.6)).toEqual({
      leftCm: 38,
      rightCm: 37.6,
      deltaCm: 0.4,
      severity: 'within-noise',
    });
    expect(asymmetry(38, 38).severity).toBe('within-noise');
    expect(asymmetry(38, 38.4).severity).toBe('within-noise');
  });

  it('reports 0.5–0.9 cm as info without a flag', () => {
    expect(asymmetry(38, 37.5)).toEqual({
      leftCm: 38,
      rightCm: 37.5,
      deltaCm: 0.5,
      severity: 'info',
    });
    expect(asymmetry(38, 37.1).deltaCm).toBe(0.9);
    expect(asymmetry(38, 37.1).severity).toBe('info');
  });

  it('reports 1.0 cm and above as notable', () => {
    expect(asymmetry(38, 37).deltaCm).toBe(1);
    expect(asymmetry(38, 37).severity).toBe('notable');
    expect(asymmetry(38, 36.5).deltaCm).toBe(1.5);
    expect(asymmetry(38, 36.5).severity).toBe('notable');
  });

  it('rounds to 0.1 cm before banding, so 0.99 cm reads as 1.0', () => {
    // Values below 0.1 cm resolution cannot come out of the repository's
    // sanitiser, but the rounding order is pinned here all the same.
    expect(asymmetry(38, 37.01).deltaCm).toBe(1);
    expect(asymmetry(38, 37.01).severity).toBe('notable');
  });

  it('is symmetric and always positive', () => {
    expect(asymmetry(36.5, 38).deltaCm).toBe(1.5);
    expect(asymmetry(36.5, 38).severity).toBe('notable');
    expect(asymmetry(-38, -36.5).deltaCm).toBe(1.5);
  });

  it('never throws on non-finite input', () => {
    expect(asymmetry(Number.NaN, 38).deltaCm).toBe(38);
    expect(asymmetry(Number.NaN, Number.NaN).severity).toBe('within-noise');
  });
});

// ---------------------------------------------------------------------------
// waistBands — WHO cut-offs, §2.5
// ---------------------------------------------------------------------------

describe('waistBands', () => {
  it('reproduces the §7 acceptance card', () => {
    const result = waistBands({ waistCm: 84, hipsCm: 100, heightCm: 180, sex: 'male' });
    expect(result.waistToHip).toBe(0.84);
    expect(result.waistToHeight).toBe(0.467);
    expect(result.waistBand).toBe('low');
    expect(result.waistToHipElevated).toBe(false);
  });

  it('applies the male circumference cut-offs strictly greater than', () => {
    expect(waistBands({ waistCm: 94, sex: 'male' }).waistBand).toBe('low');
    expect(waistBands({ waistCm: 94.1, sex: 'male' }).waistBand).toBe('increased');
    expect(waistBands({ waistCm: 102, sex: 'male' }).waistBand).toBe('increased');
    expect(waistBands({ waistCm: 102.1, sex: 'male' }).waistBand).toBe('substantiallyIncreased');
  });

  it('applies the female circumference cut-offs strictly greater than', () => {
    expect(waistBands({ waistCm: 80, sex: 'female' }).waistBand).toBe('low');
    expect(waistBands({ waistCm: 80.1, sex: 'female' }).waistBand).toBe('increased');
    expect(waistBands({ waistCm: 88, sex: 'female' }).waistBand).toBe('increased');
    expect(waistBands({ waistCm: 88.1, sex: 'female' }).waistBand).toBe('substantiallyIncreased');
  });

  it('flags a male waist-to-hip ratio at 0.90, not at 0.89', () => {
    expect(waistBands({ waistCm: 89, hipsCm: 100, sex: 'male' }).waistToHip).toBe(0.89);
    expect(waistBands({ waistCm: 89, hipsCm: 100, sex: 'male' }).waistToHipElevated).toBe(false);
    expect(waistBands({ waistCm: 90, hipsCm: 100, sex: 'male' }).waistToHipElevated).toBe(true);
  });

  it('flags a female waist-to-hip ratio at 0.85, not at 0.84', () => {
    expect(waistBands({ waistCm: 84, hipsCm: 100, sex: 'female' }).waistToHip).toBe(0.84);
    expect(waistBands({ waistCm: 84, hipsCm: 100, sex: 'female' }).waistToHipElevated).toBe(false);
    expect(waistBands({ waistCm: 85, hipsCm: 100, sex: 'female' }).waistToHipElevated).toBe(true);
  });

  it('reports waist-to-height around the 0.5 screening flag', () => {
    expect(waistBands({ waistCm: 88.2, heightCm: 180, sex: 'male' }).waistToHeight).toBe(0.49);
    expect(waistBands({ waistCm: 90, heightCm: 180, sex: 'male' }).waistToHeight).toBe(0.5);
  });

  it('returns an empty assessment when nothing usable is supplied', () => {
    expect(waistBands({ sex: 'male' })).toEqual({});
    expect(waistBands({ hipsCm: 100, heightCm: 180, sex: 'male' })).toEqual({});
    expect(waistBands({ waistCm: Number.NaN, sex: 'male' })).toEqual({});
    expect(waistBands({ waistCm: Number.POSITIVE_INFINITY, sex: 'female' })).toEqual({});
    expect(waistBands({ waistCm: 0, sex: 'male' })).toEqual({});
    expect(waistBands({ waistCm: -84, sex: 'male' })).toEqual({});
  });

  it('omits the ratios when the denominator is missing or zero', () => {
    const onlyWaist = waistBands({ waistCm: 84, sex: 'male' });
    expect(onlyWaist.waistBand).toBe('low');
    expect(onlyWaist.waistToHip).toBeUndefined();
    expect(onlyWaist.waistToHipElevated).toBeUndefined();
    expect(onlyWaist.waistToHeight).toBeUndefined();

    const zeroHips = waistBands({ waistCm: 84, hipsCm: 0, heightCm: 0, sex: 'male' });
    expect(zeroHips.waistToHip).toBeUndefined();
    expect(zeroHips.waistToHeight).toBeUndefined();
    expect(zeroHips.waistBand).toBe('low');
  });

  it('never throws, whatever is missing', () => {
    expect(() => waistBands({ sex: 'female' })).not.toThrow();
    expect(() => waistBands({ waistCm: Number.NaN, hipsCm: Number.NaN, sex: 'male' })).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// girthTrend — §3.3 noise band and minimum span
// ---------------------------------------------------------------------------

describe('girthTrend', () => {
  it('reports first, last, delta and span over a long enough window', () => {
    const readings = [
      { date: isoDaysAgo(60), cm: 36 },
      { date: isoDaysAgo(30), cm: 36.5 },
      { date: isoDaysAgo(4), cm: 37.5 },
    ];
    expect(girthTrend(readings, 8, 0.5, NOW)).toEqual({
      firstCm: 36,
      lastCm: 37.5,
      deltaCm: 1.5,
      spanDays: 56,
      isNoise: false,
    });
  });

  it('calls a change below the site noise threshold noise', () => {
    const readings = [
      { date: isoDaysAgo(70), cm: 36 },
      { date: isoDaysAgo(2), cm: 36.4 },
    ];
    const trend = girthTrend(readings, 8, 0.5, NOW);
    expect(trend?.deltaCm).toBe(0.4);
    expect(trend?.isNoise).toBe(true);
    expect(girthTrend(readings, 8, 1.0, NOW)?.isNoise).toBe(true);
  });

  it('treats a change at exactly the noise threshold as reportable', () => {
    const readings = [
      { date: isoDaysAgo(70), cm: 36 },
      { date: isoDaysAgo(2), cm: 37 },
    ];
    expect(girthTrend(readings, 8, 1.0, NOW)?.isNoise).toBe(false);
    expect(girthTrend(readings, 8, 0.5, NOW)?.isNoise).toBe(false);
  });

  it('reports a negative delta', () => {
    const readings = [
      { date: isoDaysAgo(60), cm: 96 },
      { date: isoDaysAgo(4), cm: 93.5 },
    ];
    expect(girthTrend(readings, 8, 1.0, NOW)?.deltaCm).toBe(-2.5);
  });

  it('is undefined when the span is shorter than minWeeks', () => {
    const readings = [
      { date: isoDaysAgo(40), cm: 36 },
      { date: isoDaysAgo(20), cm: 37 },
    ];
    expect(girthTrend(readings, 8, 0.5, NOW)).toBeUndefined();
  });

  it('accepts a span of exactly minWeeks weeks', () => {
    const readings = [
      { date: isoDaysAgo(58), cm: 36 },
      { date: isoDaysAgo(2), cm: 37 },
    ];
    expect(girthTrend(readings, 8, 0.5, NOW)?.spanDays).toBe(56);
  });

  it('is undefined with fewer than two readings', () => {
    expect(girthTrend([], 8, 0.5, NOW)).toBeUndefined();
    expect(girthTrend([{ date: isoDaysAgo(60), cm: 36 }], 8, 0.5, NOW)).toBeUndefined();
  });

  it('ignores future-dated readings', () => {
    const readings = [
      { date: isoDaysAgo(60), cm: 36 },
      { date: isoDaysAgo(-5), cm: 40 },
    ];
    expect(girthTrend(readings, 8, 0.5, NOW)).toBeUndefined();
  });

  it('drops non-finite readings', () => {
    const readings = [
      { date: isoDaysAgo(60), cm: 36 },
      { date: isoDaysAgo(30), cm: Number.NaN },
      { date: isoDaysAgo(2), cm: 37 },
    ];
    const trend = girthTrend(readings, 8, 0.5, NOW);
    expect(trend?.firstCm).toBe(36);
    expect(trend?.lastCm).toBe(37);
    expect(trend?.spanDays).toBe(58);
  });

  it('sorts by date without mutating the input', () => {
    const readings = [
      { date: isoDaysAgo(2), cm: 37 },
      { date: isoDaysAgo(60), cm: 36 },
    ];
    const before = readings.map((reading) => reading.date);
    expect(girthTrend(readings, 8, 0.5, NOW)?.firstCm).toBe(36);
    expect(readings.map((reading) => reading.date)).toEqual(before);
  });
});
