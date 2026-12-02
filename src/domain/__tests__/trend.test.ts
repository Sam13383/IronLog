/// <reference types="jest" />

import {
  isNoise,
  mean,
  median,
  medianHalfChange,
  percentChange,
  round,
  splitWindow,
} from '@/domain/trend';
import { addDays, toISODate } from '@/lib/dates';

/** A fixed Wednesday late morning, so day boundaries are unambiguous. */
const NOW = new Date(2024, 2, 6, 11, 30, 0);

/** Local ISO date `daysAgo` days before {@link NOW}. */
function isoDaysAgo(daysAgo: number): string {
  return toISODate(addDays(NOW, -daysAgo));
}

// ---------------------------------------------------------------------------
// median
// ---------------------------------------------------------------------------

describe('median', () => {
  it('returns the middle value for an odd count', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([10, 20, 30, 40, 50])).toBe(30);
  });

  it('averages the two middle values for an even count', () => {
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([110, 121])).toBe(115.5);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('is undefined for an empty list', () => {
    expect(median([])).toBeUndefined();
  });

  it('ignores non-finite entries', () => {
    expect(median([Number.NaN, 5, Number.POSITIVE_INFINITY])).toBe(5);
    expect(median([Number.NaN])).toBeUndefined();
  });

  it('does not mutate or reorder the input', () => {
    const values = [3, 1, 2];
    expect(median(values)).toBe(2);
    expect(values).toEqual([3, 1, 2]);
  });

  it('returns 0 (not -0) for a zero-centred even count', () => {
    expect(Object.is(median([-1, 1]), 0)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// mean
// ---------------------------------------------------------------------------

describe('mean', () => {
  it('averages the values', () => {
    expect(mean([1, 2, 3])).toBe(2);
    expect(mean([110, 121])).toBe(115.5);
  });

  it('is undefined for an empty list', () => {
    expect(mean([])).toBeUndefined();
  });

  it('ignores non-finite entries', () => {
    expect(mean([Number.NaN, 4, 6])).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// percentChange
// ---------------------------------------------------------------------------

describe('percentChange', () => {
  it('reports an increase and a decrease', () => {
    expect(percentChange(100, 110)).toBe(10);
    expect(percentChange(100, 90)).toBe(-10);
    expect(percentChange(190, 210)).toBeCloseTo(10.526315, 5);
  });

  it('reports 0 for an unchanged value', () => {
    expect(percentChange(80, 80)).toBe(0);
  });

  it('is undefined when the starting value is 0', () => {
    expect(percentChange(0, 10)).toBeUndefined();
    expect(percentChange(0, 0)).toBeUndefined();
  });

  it('is undefined for non-finite input', () => {
    expect(percentChange(Number.NaN, 10)).toBeUndefined();
    expect(percentChange(10, Number.POSITIVE_INFINITY)).toBeUndefined();
  });

  it('uses the arithmetic definition from a negative starting value', () => {
    // (-5 - -10) / -10 * 100 = -50, i.e. the signed-value definition of change.
    expect(percentChange(-10, -5)).toBeCloseTo(-50, 10);
  });
});

// ---------------------------------------------------------------------------
// round
// ---------------------------------------------------------------------------

describe('round', () => {
  it('defaults to one decimal', () => {
    expect(round(151.25)).toBe(151.3);
    expect(round(146.66875)).toBe(146.7);
    expect(round(2)).toBe(2);
  });

  it('honours an explicit precision', () => {
    expect(round(1.23456, 3)).toBe(1.235);
    expect(round(1.5, 0)).toBe(2);
    expect(round(0.65, 1)).toBe(0.7);
  });

  it('returns 0 for non-finite input rather than leaking NaN', () => {
    expect(round(Number.NaN)).toBe(0);
    expect(round(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('normalises -0 to 0', () => {
    expect(Object.is(round(-0.04), 0)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// isNoise
// ---------------------------------------------------------------------------

describe('isNoise', () => {
  it('is true strictly below the threshold', () => {
    expect(isNoise(0.4, 0.5)).toBe(true);
    expect(isNoise(-0.4, 0.5)).toBe(true);
    expect(isNoise(0, 1)).toBe(true);
  });

  it('is false at and above the threshold', () => {
    expect(isNoise(0.5, 0.5)).toBe(false);
    expect(isNoise(0.6, 0.5)).toBe(false);
    expect(isNoise(-1, 1)).toBe(false);
  });

  it('is true for non-finite input, so a broken number is never a change', () => {
    expect(isNoise(Number.NaN, 0.5)).toBe(true);
    expect(isNoise(1, Number.NaN)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// splitWindow
// ---------------------------------------------------------------------------

describe('splitWindow', () => {
  it('splits a 12-week window at its midpoint day', () => {
    const items = [
      { date: isoDaysAgo(83) }, // first day of the window
      { date: isoDaysAgo(42) }, // last day of the first half
      { date: isoDaysAgo(41) }, // first day of the second half
      { date: isoDaysAgo(0) }, // last day of the window
    ];
    const { first, second, spanDays } = splitWindow(items, 12, NOW);
    expect(first.map((item) => item.date)).toEqual([isoDaysAgo(83), isoDaysAgo(42)]);
    expect(second.map((item) => item.date)).toEqual([isoDaysAgo(41), isoDaysAgo(0)]);
    expect(spanDays).toBe(83);
  });

  it('drops items outside the window', () => {
    const items = [{ date: isoDaysAgo(90) }, { date: isoDaysAgo(10) }];
    const { first, second } = splitWindow(items, 12, NOW);
    expect(first).toEqual([]);
    expect(second.map((item) => item.date)).toEqual([isoDaysAgo(10)]);
  });

  it('drops future-dated items, which fall past the end of the window', () => {
    const items = [{ date: isoDaysAgo(-3) }, { date: isoDaysAgo(5) }];
    const { first, second } = splitWindow(items, 12, NOW);
    expect(first).toEqual([]);
    expect(second.map((item) => item.date)).toEqual([isoDaysAgo(5)]);
  });

  it('is empty with an empty list or a non-positive window', () => {
    expect(splitWindow([], 12, NOW)).toEqual({ first: [], second: [], spanDays: 0 });
    const items = [{ date: isoDaysAgo(1) }];
    expect(splitWindow(items, 0, NOW)).toEqual({ first: [], second: [], spanDays: 0 });
    expect(splitWindow(items, -4, NOW)).toEqual({ first: [], second: [], spanDays: 0 });
  });

  it('reports a span of 0 for a single item', () => {
    expect(splitWindow([{ date: isoDaysAgo(10) }], 12, NOW).spanDays).toBe(0);
  });

  it('drops unparseable dates instead of letting them through', () => {
    const { first, second } = splitWindow([{ date: 'not-a-date' }], 12, NOW);
    expect(first).toEqual([]);
    expect(second).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// medianHalfChange
// ---------------------------------------------------------------------------

describe('medianHalfChange', () => {
  it('reports the median change over a real 12-week fixture', () => {
    // The §7 bench press: 110 at the start of the window, 121 near the end.
    const values = [
      { date: isoDaysAgo(77), value: 110 },
      { date: isoDaysAgo(35), value: 121 },
    ];
    const trend = medianHalfChange(values, 12, NOW);
    expect(trend).toBeDefined();
    expect(trend?.firstMedian).toBe(110);
    expect(trend?.secondMedian).toBe(121);
    expect(trend?.changePct).toBe(10);
    expect(trend?.spanDays).toBe(42);
    expect(trend?.firstCount).toBe(1);
    expect(trend?.secondCount).toBe(1);
  });

  it('uses a median per half, so one anomalous session cannot define it', () => {
    const values = [
      { date: isoDaysAgo(80), value: 100 },
      { date: isoDaysAgo(70), value: 120 }, // median of the first half: 110
      { date: isoDaysAgo(30), value: 130 },
      { date: isoDaysAgo(10), value: 140 }, // median of the second half: 135
    ];
    const trend = medianHalfChange(values, 12, NOW);
    expect(trend?.firstMedian).toBe(110);
    expect(trend?.secondMedian).toBe(135);
    expect(trend?.changePct).toBe(22.7);
    expect(trend?.firstCount).toBe(2);
    expect(trend?.secondCount).toBe(2);
  });

  it('is undefined when a half is empty', () => {
    // Both points sit in the second half of the window.
    const values = [
      { date: isoDaysAgo(30), value: 110 },
      { date: isoDaysAgo(10), value: 121 },
    ];
    expect(medianHalfChange(values, 12, NOW)).toBeUndefined();
  });

  it('is undefined when the surviving data spans fewer than 28 days', () => {
    // 44 and 30 days ago: one point in each half, but only 14 days apart.
    const values = [
      { date: isoDaysAgo(44), value: 110 },
      { date: isoDaysAgo(30), value: 121 },
    ];
    const split = splitWindow(values, 12, NOW);
    expect(split.first).toHaveLength(1);
    expect(split.second).toHaveLength(1);
    expect(split.spanDays).toBe(14);
    expect(medianHalfChange(values, 12, NOW)).toBeUndefined();
  });

  it('accepts data exactly 28 days apart', () => {
    const values = [
      { date: isoDaysAgo(44), value: 100 },
      { date: isoDaysAgo(16), value: 110 },
    ];
    expect(medianHalfChange(values, 12, NOW)?.spanDays).toBe(28);
    expect(medianHalfChange(values, 12, NOW)?.changePct).toBe(10);
  });

  it('is undefined when the first half median is 0', () => {
    const values = [
      { date: isoDaysAgo(77), value: 0 },
      { date: isoDaysAgo(35), value: 12 },
    ];
    expect(medianHalfChange(values, 12, NOW)).toBeUndefined();
  });

  it('is undefined for an empty list', () => {
    expect(medianHalfChange([], 12, NOW)).toBeUndefined();
  });

  it('ignores future-dated points', () => {
    const values = [
      { date: isoDaysAgo(77), value: 110 },
      { date: isoDaysAgo(2), value: 121 },
      { date: isoDaysAgo(-4), value: 500 },
    ];
    expect(medianHalfChange(values, 12, NOW)?.secondMedian).toBe(121);
  });

  it('reports a negative change', () => {
    const values = [
      { date: isoDaysAgo(77), value: 121 },
      { date: isoDaysAgo(35), value: 110 },
    ];
    expect(medianHalfChange(values, 12, NOW)?.changePct).toBe(-9.1);
  });
});
