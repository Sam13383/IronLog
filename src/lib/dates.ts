/**
 * Dependency-free date helpers.
 *
 * Everything works in local time and is pure/deterministic: the only function
 * allowed to read the clock is {@link todayISO} (plus the optional `now`
 * parameters used for testability).
 */

import { formatWeightWithUnit, type WeightUnit } from '@/lib/units';

/** Any value accepted as a point in time. */
export type DateLike = Date | string;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/**
 * Parses an ISO string into a local `Date`.
 *
 * Bare `yyyy-mm-dd` strings are built from parts so they never shift across
 * time zones the way `new Date('2024-03-04')` (UTC) would.
 */
export function parseISODate(value: DateLike): Date {
  if (value instanceof Date) return new Date(value.getTime());
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    return new Date(year, month - 1, day);
  }
  return new Date(value);
}

function toDate(value: DateLike): Date {
  return value instanceof Date ? value : parseISODate(value);
}

/** Formats a date as `yyyy-mm-dd` in local time. */
export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Today as `yyyy-mm-dd` (local time). The only clock read in this module. */
export function todayISO(): string {
  return toISODate(new Date());
}

/** Local midnight at the start of the given day. */
export function startOfDay(d: DateLike): Date {
  const date = toDate(d);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

/** Local 23:59:59.999 at the end of the given day. */
export function endOfDay(d: DateLike): Date {
  const date = toDate(d);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

/**
 * First day of the week containing `d`.
 * `weekStartsOn` defaults to Monday (1); pass 0 for Sunday.
 */
export function startOfWeek(d: DateLike, weekStartsOn: 0 | 1 = 1): Date {
  const date = startOfDay(d);
  const offset = (date.getDay() - weekStartsOn + 7) % 7;
  return addDays(date, -offset);
}

/** First day of the month containing `d`. */
export function startOfMonth(d: DateLike): Date {
  const date = toDate(d);
  return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
}

/** Last day of the month containing `d`, at local midnight. */
export function endOfMonth(d: DateLike): Date {
  const date = toDate(d);
  return new Date(date.getFullYear(), date.getMonth() + 1, 0, 0, 0, 0, 0);
}

/** Adds `amount` days (may be negative). */
export function addDays(d: DateLike, amount: number): Date {
  const date = toDate(d);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + Math.trunc(amount),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  );
}

/** Numbers of days in the month of `d`. */
function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/**
 * Adds `amount` months, clamping the day-of-month so that
 * `addMonths(Jan 31, 1)` yields the last day of February.
 */
export function addMonths(d: DateLike, amount: number): Date {
  const date = toDate(d);
  const targetMonth = date.getMonth() + Math.trunc(amount);
  const year = date.getFullYear() + Math.floor(targetMonth / 12);
  const month = ((targetMonth % 12) + 12) % 12;
  const day = Math.min(date.getDate(), daysInMonth(year, month));
  return new Date(
    year,
    month,
    day,
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  );
}

/** True when both values fall on the same local calendar day. */
export function isSameDay(a: DateLike, b: DateLike): boolean {
  const left = toDate(a);
  const right = toDate(b);
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

/** True when both values fall in the same local calendar month. */
export function isSameMonth(a: DateLike, b: DateLike): boolean {
  const left = toDate(a);
  const right = toDate(b);
  return left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth();
}

/**
 * Whole calendar days from `a` to `b` (positive when `b` is later).
 * Time-of-day is ignored, so 23:00 to 01:00 the next day is 1 day.
 */
export function daysBetween(a: DateLike, b: DateLike): number {
  const left = startOfDay(a).getTime();
  const right = startOfDay(b).getTime();
  return Math.round((right - left) / MS_PER_DAY);
}

/**
 * Formats a duration in seconds as `mm:ss`, or `h:mm:ss` once it reaches an
 * hour. Negative and non-finite inputs clamp to `0:00`.
 */
export function formatDuration(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}:${pad2(minutes)}:${pad2(secs)}`;
  }
  return `${pad2(minutes)}:${pad2(secs)}`;
}

/** Formats a stored kg weight in the user's unit, e.g. `82.5 kg`. */
export function formatWeight(kg: number, unit: WeightUnit, decimals = 1): string {
  return formatWeightWithUnit(kg, unit, decimals);
}

/** Short human readable date such as `Mar 4`. */
export function formatShortDate(d: DateLike): string {
  const date = toDate(d);
  return `${MONTH_SHORT_NAMES[date.getMonth()]} ${date.getDate()}`;
}

/**
 * Relative label for a day: `Today`, `Yesterday`, `N days ago`, or a short
 * date for anything older. `now` is injectable so the result is testable.
 */
export function formatRelativeDay(iso: DateLike, now: Date = new Date()): string {
  const diff = daysBetween(now, iso);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff > 0) return formatShortDate(iso);
  const ago = Math.abs(diff);
  if (ago <= 30) return `${ago} days ago`;
  return formatShortDate(iso);
}

/**
 * Builds a flat six-week (42 cell) calendar grid for the month containing
 * `date`. Cells outside the month are `null`, so the caller can render a
 * fixed-size grid without computing offsets.
 */
export function monthGrid(date: DateLike, weekStartsOn: 0 | 1 = 1): (Date | null)[] {
  const first = startOfMonth(date);
  const leading = (first.getDay() - weekStartsOn + 7) % 7;
  const total = daysInMonth(first.getFullYear(), first.getMonth());
  const grid: (Date | null)[] = [];
  for (let i = 0; i < 42; i += 1) {
    const dayNumber = i - leading + 1;
    if (dayNumber < 1 || dayNumber > total) {
      grid.push(null);
    } else {
      grid.push(new Date(first.getFullYear(), first.getMonth(), dayNumber));
    }
  }
  return grid;
}
