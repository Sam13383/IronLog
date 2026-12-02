/// <reference types="jest" />

/**
 * Tests for `measurementRepository`.
 *
 * The repository is the only place tape-measure data enters storage, so two
 * things matter here and get their own groups below:
 *
 *  - the day-key contract it shares with `bodyWeightRepository` (one entry per
 *    calendar day, replacing rather than appending), and
 *  - the sanitizer, which is the only defence against a hand-edited backup file
 *    or a payload left behind by a future build. Most of those cases are driven
 *    by writing a raw payload straight to AsyncStorage and reading it back
 *    through `list()`, so no test asserts against a cast — the untrusted value
 *    arrives the same way it would in production.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { bodyWeightRepository, measurementRepository } from '@/data/repositories';
import { sanitizeMeasurementEntry, sanitizeReadings } from '@/data/repositories/measurementRepository';
import { STORAGE_KEYS, readJSON, writeJSON } from '@/data/storage';
import type { GirthReading } from '@/domain/types';
import { toISODate } from '@/lib/dates';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

/** A raw (untrusted) entry, as it could appear in a hand-edited backup file. */
function rawEntry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'm-1',
    date: '2024-03-04',
    readings: [{ site: 'waist', cm: 84 }],
    ...overrides,
  };
}

/** Writes a raw array under the measurements key, bypassing the repository. */
async function writeRawMeasurements(value: unknown[]): Promise<void> {
  await writeJSON(STORAGE_KEYS.measurements, value);
}

/** Reads the raw stored array back, typed only as far as the assertions need. */
async function readStoredMeasurements(): Promise<{ readings: GirthReading[] }[]> {
  return readJSON<{ readings: GirthReading[] }[]>(STORAGE_KEYS.measurements, []);
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Storage key
// ---------------------------------------------------------------------------

describe('STORAGE_KEYS.measurements', () => {
  it('is the versioned key the repository writes to', () => {
    expect(STORAGE_KEYS.measurements).toBe('ironlog.v1.measurements');
  });
});

// ---------------------------------------------------------------------------
// Round-trip and the day-key contract
// ---------------------------------------------------------------------------

describe('measurementRepository', () => {
  it('round-trips an entry', async () => {
    const created = await measurementRepository.upsertForDate(
      '2024-03-04',
      [
        { site: 'neck', cm: 40 },
        { site: 'waist', cm: 84 },
        { site: 'upperArm', leftCm: 38, rightCm: 38.5 },
      ],
      'Morning, fasted.',
    );

    expect(created.id).toBeTruthy();
    expect(created.date).toBe('2024-03-04');

    const entries = await measurementRepository.list();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toEqual(created);
    // Readings come back in the form's canonical order.
    expect(entries[0].readings).toEqual([
      { site: 'neck', cm: 40 },
      { site: 'waist', cm: 84 },
      { site: 'upperArm', leftCm: 38, rightCm: 38.5 },
    ]);
    expect(entries[0].note).toBe('Morning, fasted.');
  });

  it('keeps one entry per calendar day and replaces its readings wholesale', async () => {
    const first = await measurementRepository.upsertForDate('2024-03-04', [
      { site: 'waist', cm: 84 },
      { site: 'chest', cm: 104 },
    ]);
    const second = await measurementRepository.upsertForDate('2024-03-04', [
      { site: 'waist', cm: 83.5 },
    ]);

    const entries = await measurementRepository.list();
    expect(entries).toHaveLength(1);
    // Replaced, not merged: the chest reading the form no longer submitted is
    // gone, and the day keeps its original id.
    expect(second.id).toBe(first.id);
    expect(entries[0].readings).toEqual([{ site: 'waist', cm: 83.5 }]);
  });

  it('dedupes when the timestamps differ but the day matches', async () => {
    await measurementRepository.upsertForDate('2024-03-04T06:15:00.000Z', [
      { site: 'waist', cm: 84 },
    ]);
    await measurementRepository.upsertForDate('2024-03-04T20:45:00.000Z', [
      { site: 'waist', cm: 84.4 },
    ]);

    const entries = await measurementRepository.list();
    expect(entries).toHaveLength(1);
    expect(entries[0].date).toBe('2024-03-04');
    expect(entries[0].readings).toEqual([{ site: 'waist', cm: 84.4 }]);
  });

  it('keeps distinct days separate and lists them oldest first', async () => {
    await measurementRepository.upsertForDate('2024-03-10', [{ site: 'waist', cm: 83 }]);
    await measurementRepository.upsertForDate('2024-03-01', [{ site: 'waist', cm: 85 }]);
    await measurementRepository.upsertForDate('2024-03-05', [{ site: 'waist', cm: 84 }]);

    const entries = await measurementRepository.list();
    expect(entries.map((entry) => entry.date)).toEqual([
      '2024-03-01',
      '2024-03-05',
      '2024-03-10',
    ]);
  });

  it('keeps the stored note when `note` is omitted and clears it for a blank one', async () => {
    await measurementRepository.upsertForDate(
      '2024-03-04',
      [{ site: 'waist', cm: 84 }],
      'After breakfast.',
    );

    const kept = await measurementRepository.upsertForDate('2024-03-04', [
      { site: 'waist', cm: 83.8 },
    ]);
    expect(kept.note).toBe('After breakfast.');

    const replaced = await measurementRepository.upsertForDate(
      '2024-03-04',
      [{ site: 'waist', cm: 83.6 }],
      'Evening.',
    );
    expect(replaced.note).toBe('Evening.');

    // An explicitly blank note removes it instead of storing an empty string.
    const cleared = await measurementRepository.upsertForDate(
      '2024-03-04',
      [{ site: 'waist', cm: 83.4 }],
      '   ',
    );
    expect(cleared.note).toBeUndefined();
    const entries = await measurementRepository.list();
    expect(entries[0].note).toBeUndefined();
  });

  it('returns the latest entry', async () => {
    await measurementRepository.upsertForDate('2024-03-01', [{ site: 'waist', cm: 85 }]);
    await measurementRepository.upsertForDate('2024-03-08', [{ site: 'waist', cm: 83 }]);

    const latest = await measurementRepository.latest();
    expect(latest?.date).toBe('2024-03-08');
    expect(latest?.readings).toEqual([{ site: 'waist', cm: 83 }]);
  });

  it('returns undefined as latest when empty', async () => {
    await expect(measurementRepository.latest()).resolves.toBeUndefined();
  });

  it('removes an entry by id', async () => {
    const entry = await measurementRepository.upsertForDate('2024-03-04', [
      { site: 'waist', cm: 84 },
    ]);
    await measurementRepository.upsertForDate('2024-03-05', [{ site: 'waist', cm: 84 }]);

    await measurementRepository.remove(entry.id);

    const entries = await measurementRepository.list();
    expect(entries).toHaveLength(1);
    expect(entries[0].date).toBe('2024-03-05');

    // An unknown id is a no-op rather than a rewrite.
    await measurementRepository.remove('not-a-real-id');
    await expect(measurementRepository.list()).resolves.toHaveLength(1);
  });

  it('treats corrupt JSON as an empty history', async () => {
    await AsyncStorage.setItem(STORAGE_KEYS.measurements, '{not json');
    await expect(measurementRepository.list()).resolves.toEqual([]);

    // A non-array payload is just as unusable.
    await writeRawMeasurements([]);
    await AsyncStorage.setItem(STORAGE_KEYS.measurements, JSON.stringify({ nope: true }));
    await expect(measurementRepository.list()).resolves.toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Sanitization
// ---------------------------------------------------------------------------

describe('sanitizing a stored entry', () => {
  it('drops an unknown site but keeps the entry', async () => {
    await writeRawMeasurements([
      rawEntry({
        readings: [
          { site: 'waist', cm: 84 },
          { site: 'tail', cm: 40 },
          // A site that is not even a string, and a reading that is not an
          // object, are both unusable.
          { site: 42, cm: 40 },
          'waist',
        ],
      }),
    ]);

    const entries = await measurementRepository.list();
    expect(entries).toHaveLength(1);
    expect(entries[0].readings).toEqual([{ site: 'waist', cm: 84 }]);
  });

  it('drops out-of-range and non-finite values, and the entry when nothing survives', async () => {
    await writeRawMeasurements([
      rawEntry({
        id: 'partial',
        readings: [
          { site: 'waist', cm: 251 },
          { site: 'chest', cm: 9.9 },
          { site: 'neck', cm: 40 },
        ],
      }),
      rawEntry({
        id: 'nothing-left',
        date: '2024-03-05',
        readings: [
          { site: 'upperArm', leftCm: 121 },
          { site: 'calf', rightCm: 0 },
          { site: 'hips', cm: '91' },
        ],
      }),
    ]);

    const entries = await measurementRepository.list();
    expect(entries).toHaveLength(1);
    expect(entries[0].id).toBe('partial');
    expect(entries[0].readings).toEqual([{ site: 'neck', cm: 40 }]);
  });

  it('keeps only the fields a site may carry', async () => {
    await writeRawMeasurements([
      rawEntry({
        readings: [
          // A midline site carrying limb fields: the limbs are dropped.
          { site: 'waist', cm: 84, leftCm: 40, rightCm: 40 },
          // A paired site carrying a midline field: the midline field is dropped.
          { site: 'thigh', cm: 60, leftCm: 58, rightCm: 58.5 },
          // A paired site with only one limb keeps that side alone.
          { site: 'calf', leftCm: 37 },
        ],
      }),
    ]);

    const entries = await measurementRepository.list();
    expect(entries[0].readings).toEqual([
      { site: 'waist', cm: 84 },
      { site: 'thigh', leftCm: 58, rightCm: 58.5 },
      { site: 'calf', leftCm: 37 },
    ]);
  });

  it('keeps one reading per site, last wins', async () => {
    await writeRawMeasurements([
      rawEntry({
        readings: [
          { site: 'waist', cm: 85 },
          { site: 'neck', cm: 40 },
          { site: 'waist', cm: 83 },
        ],
      }),
    ]);

    const entries = await measurementRepository.list();
    expect(entries[0].readings).toEqual([
      { site: 'neck', cm: 40 },
      { site: 'waist', cm: 83 },
    ]);
  });

  it('rounds every kept value to 0.1 cm', async () => {
    await writeRawMeasurements([
      rawEntry({
        readings: [
          { site: 'waist', cm: 84.26 },
          { site: 'chest', cm: 104.04 },
          { site: 'forearm', leftCm: 29.96 },
        ],
      }),
    ]);

    const entries = await measurementRepository.list();
    expect(entries[0].readings).toEqual([
      { site: 'chest', cm: 104 },
      { site: 'waist', cm: 84.3 },
      { site: 'forearm', leftCm: 30 },
    ]);
  });

  it('normalizes the date and drops entries whose date or id is unusable', async () => {
    await writeRawMeasurements([
      rawEntry({ id: 'iso', date: '2024-03-04T06:15:00.000Z' }),
      rawEntry({ id: 'no-date', date: 'not a date' }),
      rawEntry({ id: 'missing-date', date: undefined }),
      rawEntry({ id: '', date: '2024-03-06' }),
      rawEntry({ id: 'empty-readings', date: '2024-03-07', readings: [] }),
      rawEntry({ id: 'not-an-array', date: '2024-03-08', readings: 'nope' }),
      'not an entry',
    ]);

    const entries = await measurementRepository.list();
    expect(entries.map((entry) => entry.id)).toEqual(['iso']);
    expect(entries[0].date).toBe('2024-03-04');
  });

  it('dedupes by day when storage holds two entries for one date', async () => {
    await writeRawMeasurements([
      rawEntry({ id: 'older', date: '2024-03-04', readings: [{ site: 'waist', cm: 85 }] }),
      rawEntry({ id: 'newer', date: '2024-03-05', readings: [{ site: 'waist', cm: 84 }] }),
      rawEntry({ id: 'newest', date: '2024-03-04', readings: [{ site: 'waist', cm: 83 }] }),
    ]);

    const entries = await measurementRepository.list();
    expect(entries).toHaveLength(2);
    expect(entries.map((entry) => entry.date)).toEqual(['2024-03-04', '2024-03-05']);
    // Last in storage order wins.
    expect(entries[0].id).toBe('newest');
    expect(entries[0].readings).toEqual([{ site: 'waist', cm: 83 }]);
  });

  it('sanitizes readings before they are written', async () => {
    await measurementRepository.upsertForDate('2024-03-04', [
      // Out of the midline window: never reaches storage.
      { site: 'waist', cm: 400 },
      { site: 'neck', cm: 40.04 },
    ]);

    const stored = await readStoredMeasurements();
    expect(stored).toHaveLength(1);
    expect(stored[0].readings).toEqual([{ site: 'neck', cm: 40 }]);
  });

  it('exposes the sanitizers for other modules', () => {
    expect(sanitizeReadings('nope')).toEqual([]);
    expect(sanitizeReadings([{ site: 'tail', cm: 40 }])).toEqual([]);
    expect(sanitizeMeasurementEntry(null)).toBeUndefined();
    expect(sanitizeMeasurementEntry({ id: 'x', date: '2024-03-04', readings: [] })).toBeUndefined();
    expect(sanitizeMeasurementEntry(rawEntry())).toEqual({
      id: 'm-1',
      date: '2024-03-04',
      readings: [{ site: 'waist', cm: 84 }],
    });
  });
});

// ---------------------------------------------------------------------------
// Chart series
// ---------------------------------------------------------------------------

describe('measurementRepository.seriesForSite', () => {
  it('plots a midline site and ignores the side argument', async () => {
    await measurementRepository.upsertForDate('2024-03-04', [{ site: 'waist', cm: 84 }]);
    // A day without that site is skipped instead of plotting a hole.
    await measurementRepository.upsertForDate('2024-03-05', [{ site: 'neck', cm: 40 }]);
    await measurementRepository.upsertForDate('2024-03-06', [{ site: 'waist', cm: 83.5 }]);

    await expect(measurementRepository.seriesForSite('waist')).resolves.toEqual([
      { x: 0, y: 84, label: 'Mar 4' },
      { x: 1, y: 83.5, label: 'Mar 6' },
    ]);
    await expect(measurementRepository.seriesForSite('waist', 'right')).resolves.toEqual([
      { x: 0, y: 84, label: 'Mar 4' },
      { x: 1, y: 83.5, label: 'Mar 6' },
    ]);
  });

  it('plots the left limb by default and the right limb on request', async () => {
    await measurementRepository.upsertForDate('2024-03-04', [
      { site: 'upperArm', leftCm: 38, rightCm: 38.5 },
    ]);
    await measurementRepository.upsertForDate('2024-03-05', [
      { site: 'upperArm', rightCm: 39 },
    ]);

    await expect(measurementRepository.seriesForSite('upperArm')).resolves.toEqual([
      { x: 0, y: 38, label: 'Mar 4' },
    ]);
    await expect(measurementRepository.seriesForSite('upperArm', 'right')).resolves.toEqual([
      { x: 0, y: 38.5, label: 'Mar 4' },
      { x: 1, y: 39, label: 'Mar 5' },
    ]);
  });

  it('filters to the requested day window', async () => {
    const today = toISODate(new Date());
    await measurementRepository.upsertForDate('2000-01-01', [{ site: 'waist', cm: 95 }]);
    await measurementRepository.upsertForDate(today, [{ site: 'waist', cm: 83 }]);

    const recent = await measurementRepository.seriesForSite('waist', 'left', 7);
    expect(recent).toHaveLength(1);
    expect(recent[0].y).toBe(83);

    // A full history keeps both, and the window is inclusive of today.
    await expect(measurementRepository.seriesForSite('waist')).resolves.toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Isolation
// ---------------------------------------------------------------------------

describe('storage isolation', () => {
  it('never touches the body-weight keys', async () => {
    await bodyWeightRepository.upsertForDate('2024-03-04', 82);

    const entry = await measurementRepository.upsertForDate('2024-03-04', [
      { site: 'waist', cm: 84 },
    ]);
    await measurementRepository.upsertForDate('2024-03-05', [{ site: 'waist', cm: 83 }]);
    await measurementRepository.remove(entry.id);

    const weights = await bodyWeightRepository.list();
    expect(weights).toHaveLength(1);
    expect(weights[0]).toMatchObject({ date: '2024-03-04', weightKg: 82 });

    // …and the reverse: a weigh-in write leaves the measurements alone.
    await measurementRepository.upsertForDate('2024-03-06', [{ site: 'waist', cm: 82.5 }]);
    await bodyWeightRepository.upsertForDate('2024-03-06', 81.5);
    await expect(measurementRepository.list()).resolves.toHaveLength(2);
  });
});
