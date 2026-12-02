/// <reference types="jest" />

import {
  addDays,
  addMonths,
  daysBetween,
  endOfDay,
  formatDuration,
  formatRelativeDay,
  formatShortDate,
  formatWeight,
  isSameDay,
  isSameMonth,
  monthGrid,
  parseISODate,
  startOfDay,
  startOfMonth,
  startOfWeek,
  toISODate,
  todayISO,
} from '@/lib/dates';

describe('dates', () => {
  describe('toISODate / parseISODate', () => {
    it('formats a date as yyyy-mm-dd with zero padding', () => {
      expect(toISODate(new Date(2024, 2, 4))).toBe('2024-03-04');
      expect(toISODate(new Date(2024, 11, 31))).toBe('2024-12-31');
    });

    it('parses a bare ISO date into local midnight', () => {
      const parsed = parseISODate('2024-03-04');
      expect(parsed.getFullYear()).toBe(2024);
      expect(parsed.getMonth()).toBe(2);
      expect(parsed.getDate()).toBe(4);
      expect(parsed.getHours()).toBe(0);
    });

    it('round-trips through toISODate', () => {
      expect(toISODate(parseISODate('2023-01-09'))).toBe('2023-01-09');
    });

    it('todayISO matches the current local date', () => {
      expect(todayISO()).toBe(toISODate(new Date()));
      expect(todayISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });

  describe('startOfDay / endOfDay', () => {
    it('truncates to local midnight', () => {
      const result = startOfDay(new Date(2024, 4, 17, 13, 45, 30, 250));
      expect(result.getHours()).toBe(0);
      expect(result.getMinutes()).toBe(0);
      expect(result.getSeconds()).toBe(0);
      expect(result.getMilliseconds()).toBe(0);
      expect(toISODate(result)).toBe('2024-05-17');
    });

    it('moves to the last millisecond of the day', () => {
      const result = endOfDay(new Date(2024, 4, 17, 1, 2, 3));
      expect(result.getHours()).toBe(23);
      expect(result.getMinutes()).toBe(59);
      expect(result.getSeconds()).toBe(59);
      expect(result.getMilliseconds()).toBe(999);
    });

    it('does not mutate the input date', () => {
      const input = new Date(2024, 4, 17, 13, 45);
      startOfDay(input);
      expect(input.getHours()).toBe(13);
    });
  });

  describe('startOfWeek', () => {
    it('defaults to Monday', () => {
      // 2024-03-06 is a Wednesday.
      const monday = startOfWeek(new Date(2024, 2, 6));
      expect(monday.getDay()).toBe(1);
      expect(toISODate(monday)).toBe('2024-03-04');
    });

    it('returns the same day for a Monday', () => {
      expect(toISODate(startOfWeek(new Date(2024, 2, 4)))).toBe('2024-03-04');
    });

    it('returns the previous Monday for a Sunday', () => {
      expect(toISODate(startOfWeek(new Date(2024, 2, 10)))).toBe('2024-03-04');
    });

    it('supports Sunday as the first day of the week', () => {
      const sunday = startOfWeek(new Date(2024, 2, 6), 0);
      expect(sunday.getDay()).toBe(0);
      expect(toISODate(sunday)).toBe('2024-03-03');
    });
  });

  describe('startOfMonth', () => {
    it('returns the first day of the month', () => {
      const result = startOfMonth(new Date(2024, 1, 29, 12));
      expect(toISODate(result)).toBe('2024-02-01');
      expect(result.getHours()).toBe(0);
    });
  });

  describe('addDays / addMonths', () => {
    it('adds and subtracts days', () => {
      expect(toISODate(addDays(new Date(2024, 2, 4), 3))).toBe('2024-03-07');
      expect(toISODate(addDays(new Date(2024, 2, 4), -4))).toBe('2024-02-29');
    });

    it('crosses year boundaries', () => {
      expect(toISODate(addDays(new Date(2023, 11, 31), 1))).toBe('2024-01-01');
    });

    it('preserves the time of day', () => {
      const result = addDays(new Date(2024, 2, 4, 9, 30), 1);
      expect(result.getHours()).toBe(9);
      expect(result.getMinutes()).toBe(30);
    });

    it('adds months', () => {
      expect(toISODate(addMonths(new Date(2024, 0, 15), 1))).toBe('2024-02-15');
      expect(toISODate(addMonths(new Date(2024, 0, 15), -1))).toBe('2023-12-15');
      expect(toISODate(addMonths(new Date(2024, 0, 15), 13))).toBe('2025-02-15');
    });

    it('clamps the day when the target month is shorter', () => {
      expect(toISODate(addMonths(new Date(2024, 0, 31), 1))).toBe('2024-02-29');
      expect(toISODate(addMonths(new Date(2023, 0, 31), 1))).toBe('2023-02-28');
    });
  });

  describe('isSameDay / isSameMonth', () => {
    it('compares calendar days regardless of time', () => {
      expect(isSameDay(new Date(2024, 2, 4, 1), new Date(2024, 2, 4, 23))).toBe(true);
      expect(isSameDay(new Date(2024, 2, 4), new Date(2024, 2, 5))).toBe(false);
    });

    it('accepts ISO strings', () => {
      expect(isSameDay('2024-03-04', new Date(2024, 2, 4, 18))).toBe(true);
    });

    it('compares months', () => {
      expect(isSameMonth(new Date(2024, 2, 1), new Date(2024, 2, 28))).toBe(true);
      expect(isSameMonth(new Date(2024, 2, 1), new Date(2025, 2, 1))).toBe(false);
      expect(isSameMonth(new Date(2024, 2, 31), new Date(2024, 3, 1))).toBe(false);
    });
  });

  describe('daysBetween', () => {
    it('counts whole days forward and backward', () => {
      expect(daysBetween('2024-03-04', '2024-03-07')).toBe(3);
      expect(daysBetween('2024-03-07', '2024-03-04')).toBe(-3);
      expect(daysBetween('2024-03-04', '2024-03-04')).toBe(0);
    });

    it('ignores the time of day', () => {
      expect(daysBetween(new Date(2024, 2, 4, 23, 30), new Date(2024, 2, 5, 0, 15))).toBe(1);
    });

    it('crosses month and year boundaries', () => {
      expect(daysBetween('2023-12-31', '2024-01-01')).toBe(1);
      expect(daysBetween('2024-02-28', '2024-03-01')).toBe(2);
    });
  });

  describe('formatDuration', () => {
    it('formats under an hour as mm:ss', () => {
      expect(formatDuration(48)).toBe('00:48');
      expect(formatDuration(2912)).toBe('48:32');
      expect(formatDuration(612)).toBe('10:12');
    });

    it('carries at 60 seconds', () => {
      expect(formatDuration(59)).toBe('00:59');
      expect(formatDuration(60)).toBe('01:00');
      expect(formatDuration(61)).toBe('01:01');
    });

    it('carries at 3600 seconds into h:mm:ss', () => {
      expect(formatDuration(3599)).toBe('59:59');
      expect(formatDuration(3600)).toBe('1:00:00');
      expect(formatDuration(3871)).toBe('1:04:31');
      expect(formatDuration(7325)).toBe('2:02:05');
    });

    it('clamps zero, negative and non-finite values', () => {
      expect(formatDuration(0)).toBe('00:00');
      expect(formatDuration(-30)).toBe('00:00');
      expect(formatDuration(Number.NaN)).toBe('00:00');
    });

    it('floors fractional seconds', () => {
      expect(formatDuration(90.9)).toBe('01:30');
    });
  });

  describe('formatWeight', () => {
    it('formats kg and lbs values', () => {
      expect(formatWeight(82.5, 'kg')).toBe('82.5 kg');
      expect(formatWeight(82.5, 'lbs')).toBe('181.9 lbs');
      expect(formatWeight(100, 'kg', 0)).toBe('100 kg');
    });
  });

  describe('formatShortDate', () => {
    it('renders a month abbreviation and day', () => {
      expect(formatShortDate(new Date(2024, 2, 4))).toBe('Mar 4');
      expect(formatShortDate('2024-12-25')).toBe('Dec 25');
    });
  });

  describe('formatRelativeDay', () => {
    const now = new Date(2024, 2, 10, 15, 0);

    it('labels today', () => {
      expect(formatRelativeDay(new Date(2024, 2, 10, 8, 0), now)).toBe('Today');
    });

    it('labels yesterday', () => {
      expect(formatRelativeDay('2024-03-09', now)).toBe('Yesterday');
    });

    it('labels a few days ago', () => {
      expect(formatRelativeDay('2024-03-07', now)).toBe('3 days ago');
      expect(formatRelativeDay('2024-03-08', now)).toBe('2 days ago');
      expect(formatRelativeDay('2024-02-28', now)).toBe('11 days ago');
    });

    it('falls back to a short date for old entries', () => {
      expect(formatRelativeDay('2023-11-02', now)).toBe('Nov 2');
    });

    it('falls back to a short date for future days', () => {
      expect(formatRelativeDay('2024-03-12', now)).toBe('Mar 12');
    });
  });

  describe('monthGrid', () => {
    it('always returns 42 cells', () => {
      expect(monthGrid(new Date(2024, 2, 10))).toHaveLength(42);
      expect(monthGrid(new Date(2023, 0, 1))).toHaveLength(42);
      expect(monthGrid(new Date(2024, 1, 1), 0)).toHaveLength(42);
    });

    it('pads leading nulls up to the first day of the month (Monday start)', () => {
      // March 2024 starts on a Friday: Mon..Fri => 4 leading nulls.
      const grid = monthGrid(new Date(2024, 2, 10));
      expect(grid.slice(0, 4).every((cell) => cell === null)).toBe(true);
      expect(toISODate(grid[4] ?? new Date(0))).toBe('2024-03-01');
    });

    it('has no leading nulls when the month starts on the week start', () => {
      // April 2024 starts on a Monday.
      const grid = monthGrid(new Date(2024, 3, 15));
      expect(grid[0]).not.toBeNull();
      expect(toISODate(grid[0] ?? new Date(0))).toBe('2024-04-01');
    });

    it('pads trailing nulls after the last day of the month', () => {
      const grid = monthGrid(new Date(2024, 3, 15));
      // April has 30 days starting on a Monday => 30 filled + 12 nulls.
      const filled = grid.filter((cell): cell is Date => cell !== null);
      expect(filled).toHaveLength(30);
      expect(grid.filter((cell) => cell === null)).toHaveLength(12);
      expect(toISODate(filled[filled.length - 1])).toBe('2024-04-30');
    });

    it('supports a Sunday week start', () => {
      // March 2024 starts on a Friday: Sun..Fri => 5 leading nulls.
      const grid = monthGrid(new Date(2024, 2, 10), 0);
      expect(grid.slice(0, 5).every((cell) => cell === null)).toBe(true);
      expect(toISODate(grid[5] ?? new Date(0))).toBe('2024-03-01');
    });

    it('handles a 28 day February starting on Monday', () => {
      const grid = monthGrid(new Date(2021, 1, 1));
      expect(grid[0]).not.toBeNull();
      expect(toISODate(grid[0] ?? new Date(0))).toBe('2021-02-01');
      expect(grid.filter((cell) => cell !== null)).toHaveLength(28);
    });
  });
});
