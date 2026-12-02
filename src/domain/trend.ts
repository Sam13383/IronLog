/**
 * Small, pure numeric helpers shared by the Muscle Balance signals.
 *
 * Every function here is deterministic and free of I/O. The clock is never
 * read: anything that needs "now" takes it as an argument, so a caller can
 * freeze time in a test and the same input always produces the same output.
 *
 * The window halves below are the load-bearing part of the development signal
 * (`docs/MUSCLE_BALANCE.md` §3.3): a median per half means one anomalous
 * session cannot define a half the way a mean would.
 */

import { addDays, daysBetween, startOfDay } from '@/lib/dates';

/**
 * Minimum distance, in whole days, between the two halves of a window before
 * a trend is reported. `docs/MUSCLE_BALANCE.md` §3.3 requires the two halves'
 * representative points to be at least four weeks apart; anything closer is
 * two neighbouring sessions, not a trend.
 */
const MIN_TREND_SPAN_DAYS = 28;

/** Keeps a value from being reported as `-0`, which `Object.is` distinguishes from `0`. */
function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/**
 * Arithmetic median. Returns `undefined` for an empty list (after dropping
 * non-finite entries, so a stray `NaN` never becomes the answer). For an even
 * count the two middle values are averaged, unrounded.
 */
export function median(values: readonly number[]): number | undefined {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return undefined;
  const sorted = [...finite].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return normalizeZero((sorted[middle - 1] + sorted[middle]) / 2);
}

/** Arithmetic mean. Returns `undefined` for an empty list of finite values. */
export function mean(values: readonly number[]): number | undefined {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return undefined;
  const total = finite.reduce((sum, value) => sum + value, 0);
  return normalizeZero(total / finite.length);
}

/**
 * Percentage change from `from` to `to`, unrounded.
 *
 * `undefined` when `from` is 0 (a percentage of nothing has no meaning) or when
 * either endpoint is non-finite.
 */
export function percentChange(from: number, to: number): number | undefined {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return undefined;
  if (from === 0) return undefined;
  return normalizeZero(((to - from) / from) * 100);
}

/**
 * Rounds to `decimals` places (default 1). Non-finite input returns `0` so a
 * broken number can never leak into a stored or displayed value, and `-0` is
 * normalised to `0`.
 */
export function round(value: number, decimals = 1): number {
  if (!Number.isFinite(value)) return 0;
  const places = Math.min(10, Math.max(0, Math.trunc(decimals)));
  const factor = 10 ** places;
  return normalizeZero(Math.round(value * factor) / factor);
}

/**
 * True when `delta` is smaller than `threshold`, i.e. inside measurement noise.
 *
 * The comparison is strict, so a change exactly equal to the noise band is
 * NOT noise and is reported: the ISAK technical error (§2.4) is quoted as a
 * band "0.5–1.0 cm", and a reading at its edge is the smallest reportable one.
 */
export function isNoise(delta: number, threshold: number): boolean {
  if (!Number.isFinite(delta) || !Number.isFinite(threshold)) return true;
  return Math.abs(delta) < threshold;
}

/**
 * Splits the item list into the two halves of the trailing `weeks`-week window.
 *
 * The window is `weeks * 7` whole local days, today included, compared on day
 * boundaries (never raw milliseconds) exactly like `computeMuscleStatus`. Items
 * outside the window — including future-dated ones, which fall past the end —
 * are dropped. The half boundary is the window's midpoint day: with 12 weeks
 * the first half is days 0–41 and the second half days 42–83, counting back.
 *
 * `spanDays` is the observed distance between the earliest and the latest
 * surviving item (0 with fewer than two), which is what decides whether the
 * data can support a trend at all.
 */
export function splitWindow<T extends { date: string }>(
  items: readonly T[],
  weeks: number,
  now: Date,
): { first: T[]; second: T[]; spanDays: number } {
  const totalDays = Math.trunc(weeks) * 7;
  if (!Number.isFinite(totalDays) || totalDays <= 0) {
    return { first: [], second: [], spanDays: 0 };
  }

  const end = startOfDay(now);
  const start = addDays(end, -(totalDays - 1));
  const first: T[] = [];
  const second: T[] = [];
  let earliest: number | undefined;
  let latest: number | undefined;

  for (const item of items) {
    const offset = daysBetween(start, item.date);
    if (!Number.isFinite(offset)) continue; // unparseable date
    if (offset < 0 || offset > totalDays - 1) continue; // outside the window
    if (offset < totalDays / 2) first.push(item);
    else second.push(item);
    if (earliest === undefined || offset < earliest) earliest = offset;
    if (latest === undefined || offset > latest) latest = offset;
  }

  const spanDays =
    earliest === undefined || latest === undefined ? 0 : Math.abs(latest - earliest);
  return { first, second, spanDays };
}

/**
 * Halves the window at its midpoint and reports the median change between the
 * halves:
 *
 * ```
 * changePct = (median(second half) − median(first half)) / median(first half) × 100
 * ```
 *
 * `undefined` when either half is empty, when the first half's median is 0 (no
 * percentage exists), or when the surviving data spans fewer than 28 days —
 * two sessions a week apart are not a trend.
 *
 * `changePct` is rounded to one decimal; the medians are reported unrounded so
 * a caller can show the two representative values behind the percentage.
 */
export function medianHalfChange(
  values: { date: string; value: number }[],
  weeks: number,
  now: Date,
): {
  changePct: number;
  firstMedian: number;
  secondMedian: number;
  spanDays: number;
  firstCount: number;
  secondCount: number;
} | undefined {
  const { first, second, spanDays } = splitWindow(values, weeks, now);
  if (first.length === 0 || second.length === 0) return undefined;
  if (spanDays < MIN_TREND_SPAN_DAYS) return undefined;

  const firstMedian = median(first.map((entry) => entry.value));
  const secondMedian = median(second.map((entry) => entry.value));
  if (firstMedian === undefined || secondMedian === undefined) return undefined;

  const changePct = percentChange(firstMedian, secondMedian);
  if (changePct === undefined) return undefined;

  return {
    changePct: round(changePct, 1),
    firstMedian,
    secondMedian,
    spanDays,
    firstCount: first.length,
    secondCount: second.length,
  };
}
