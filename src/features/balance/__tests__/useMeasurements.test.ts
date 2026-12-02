/// <reference types="jest" />

/**
 * Tests for the body-measurement read model.
 *
 * `useMeasurements()` is a hook and there is no renderer installed (React 19
 * dropped `react-test-renderer`, and `@testing-library/react-native` is not a
 * dependency). The hook is a thin wrapper around the module functions, so the
 * behaviour that matters is driven directly: `readMeasurements()`,
 * `latestMeasurement()`, `saveMeasurement()` and `removeMeasurement()` go
 * through the real repository and the official AsyncStorage mock, and the
 * data-version signal is observed by spying on the module export.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { measurementRepository } from '@/data/repositories';
import { STORAGE_KEYS } from '@/data/storage';
import type { GirthReading } from '@/domain/types';
import * as dataVersion from '@/features/internal/dataVersion';
import {
  latestMeasurement,
  readMeasurements,
  removeMeasurement,
  saveMeasurement,
} from '@/features/balance/useMeasurements';

// The official AsyncStorage mock is shipped as a CommonJS module, so it is
// resolved through `jest.requireActual` (which keeps the factory hoisting rule
// satisfied) rather than a bare `require()`.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

/** Three fixed measurement days, oldest first. */
const DAY_ONE = '2024-03-04';
const DAY_TWO = '2024-03-05';
const DAY_THREE = '2024-03-06';

/** A plausible midline reading. */
const WAIST: GirthReading[] = [{ site: 'waist', cm: 84 }];

beforeEach(async () => {
  await AsyncStorage.clear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('useMeasurements — reading', () => {
  it('starts empty, with no latest entry', async () => {
    const entries = await readMeasurements();

    expect(entries).toEqual([]);
    expect(latestMeasurement(entries)).toBeUndefined();
  });

  it('lists stored entries oldest first and takes latest from the tail', async () => {
    await saveMeasurement(DAY_THREE, [{ site: 'waist', cm: 82 }]);
    await saveMeasurement(DAY_ONE, [{ site: 'waist', cm: 84 }]);
    await saveMeasurement(DAY_TWO, [{ site: 'chest', cm: 105 }]);

    const entries = await readMeasurements();

    expect(entries.map((entry) => entry.date)).toEqual([DAY_ONE, DAY_TWO, DAY_THREE]);
    expect(latestMeasurement(entries)?.date).toBe(DAY_THREE);
    expect(latestMeasurement(entries)?.readings).toEqual([{ site: 'waist', cm: 82 }]);
  });
});

describe('saveMeasurement', () => {
  it('writes the entry and returns exactly what was stored', async () => {
    const entry = await saveMeasurement(DAY_ONE, WAIST, 'morning');

    expect(entry.date).toBe(DAY_ONE);
    expect(entry.readings).toEqual(WAIST);
    expect(entry.note).toBe('morning');
    expect(typeof entry.id).toBe('string');

    const stored = await readMeasurements();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toEqual(entry);
  });

  it('replaces the same day instead of appending a duplicate', async () => {
    const first = await saveMeasurement(DAY_ONE, [{ site: 'waist', cm: 84 }]);
    const second = await saveMeasurement(DAY_ONE, [{ site: 'waist', cm: 82 }], 're-measured');

    // Same day → same entry, updated in place.
    expect(second.id).toBe(first.id);
    expect(second.date).toBe(DAY_ONE);

    const stored = await readMeasurements();
    expect(stored).toHaveLength(1);
    expect(stored[0].readings).toEqual([{ site: 'waist', cm: 82 }]);
    expect(stored[0].note).toBe('re-measured');
  });

  it('drops an out-of-range reading before it reaches storage', async () => {
    const entry = await saveMeasurement(DAY_TWO, [
      // 400 cm cannot be a circumference: the waist ceiling is 250 cm.
      { site: 'waist', cm: 400 },
      // A 400 cm limb reading is far outside the 120 cm paired ceiling; the
      // usable right side survives, the impossible left one does not.
      { site: 'upperArm', leftCm: 400, rightCm: 36 },
      { site: 'chest', cm: 105 },
    ]);

    // The returned object matches what survived sanitizing, in site order.
    const expected: GirthReading[] = [{ site: 'chest', cm: 105 }, { site: 'upperArm', rightCm: 36 }];
    expect(entry.readings).toEqual(expected);

    const stored = await readMeasurements();
    expect(stored).toHaveLength(1);
    expect(stored[0].readings).toEqual(expected);
    expect(stored[0].readings.some((reading) => reading.site === 'waist')).toBe(false);
    expect(stored[0].readings.find((reading) => reading.site === 'upperArm')?.leftCm).toBeUndefined();

    // Nothing out of range reached the persisted JSON either.
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.measurements);
    expect(raw).not.toBeNull();
    expect(raw?.includes('400')).toBe(false);
  });
});

describe('removeMeasurement', () => {
  it('deletes one day and leaves the others untouched', async () => {
    const first = await saveMeasurement(DAY_ONE, [{ site: 'waist', cm: 84 }]);
    const second = await saveMeasurement(DAY_TWO, [{ site: 'chest', cm: 105 }]);
    const third = await saveMeasurement(DAY_THREE, [{ site: 'hips', cm: 100 }]);

    await removeMeasurement(second.id);

    const stored = await readMeasurements();
    expect(stored.map((entry) => entry.id)).toEqual([first.id, third.id]);
    expect(stored.map((entry) => entry.date)).toEqual([DAY_ONE, DAY_THREE]);
    // The hook's local filter is an id filter, so the same assertion holds.
    expect(stored.filter((entry) => entry.id === second.id)).toEqual([]);
  });

  it('is a no-op for an unknown id', async () => {
    await saveMeasurement(DAY_ONE, WAIST);

    await removeMeasurement('missing-id');

    expect(await readMeasurements()).toHaveLength(1);
  });
});

describe('data version signal', () => {
  it('is bumped once by save and once by remove', async () => {
    const bumpSpy = jest.spyOn(dataVersion, 'bumpDataVersion');
    const before = dataVersion.getDataVersion();

    const entry = await saveMeasurement(DAY_ONE, WAIST);
    expect(bumpSpy).toHaveBeenCalledTimes(1);
    expect(dataVersion.getDataVersion()).toBe(before + 1);

    await removeMeasurement(entry.id);
    expect(bumpSpy).toHaveBeenCalledTimes(2);
    expect(dataVersion.getDataVersion()).toBe(before + 2);

    await measurementRepository.list();
    expect(bumpSpy).toHaveBeenCalledTimes(2);
  });
});
