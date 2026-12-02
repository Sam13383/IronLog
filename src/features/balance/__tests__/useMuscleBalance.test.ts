/// <reference types="jest" />

/**
 * Tests for the muscle-balance read model.
 *
 * `useMuscleBalance()` is a hook: it reads a module-level store through
 * `useSyncExternalStore`, which throws outside a React render, and neither
 * `react-test-renderer` (dropped in React 19) nor
 * `@testing-library/react-native` is installed. So the hook itself is not
 * mounted here; the non-React surface it is built on —
 * `computeAndCacheMuscleBalance()`, `emptyMuscleBalanceReport()` and
 * `resetMuscleBalanceCacheForTests()` — is driven directly, through the real
 * repositories and the official AsyncStorage mock.
 *
 * Everything that matters about the hook is proven through that surface: the
 * loading placeholder is complete, the report is derived from real stored data,
 * the `(dataVersion, settings, clock)` cache gates the storage reads — including
 * the separate raw-lists cache that survives a settings change — and a data
 * version bump produces a new report.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  bodyWeightRepository,
  exerciseRepository,
  measurementRepository,
  sessionRepository,
  settingsRepository,
} from '@/data/repositories';
import { MUSCLES } from '@/domain/muscles';
import type { MuscleBalanceReport, MuscleBalanceRow } from '@/domain/muscleBalance';
import type { MuscleSlug } from '@/domain/muscles';
import type {
  AppSettings,
  BodyWeightEntry,
  Exercise,
  ExerciseSet,
  WorkoutSession,
} from '@/domain/types';
import { addDays, toISODate } from '@/lib/dates';
import { bumpDataVersion } from '@/features/internal/dataVersion';
import { initSettings, resetSettingsStoreForTests } from '@/features/settings/useSettings';
import {
  computeAndCacheMuscleBalance,
  emptyMuscleBalanceReport,
  resetMuscleBalanceCacheForTests,
} from '@/features/balance/useMuscleBalance';

// The official AsyncStorage mock is shipped as a CommonJS module, so it is
// resolved through `jest.requireActual` (which keeps the factory hoisting rule
// satisfied) rather than a bare `require()`.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

/** A fixed Wednesday late morning, so day boundaries are unambiguous. */
const NOW = new Date(2024, 2, 6, 11, 30, 0);

/** Local `yyyy-mm-dd` for `daysAgo` days before {@link NOW}. */
function isoDaysAgo(daysAgo: number): string {
  return toISODate(addDays(NOW, -daysAgo));
}

let fixtureCounter = 0;

function nextSuffix(): string {
  fixtureCounter += 1;
  return String(fixtureCounter);
}

/** A realistic, completed working set of `exerciseId`. */
function makeSet(exerciseId: string, overrides: Partial<ExerciseSet> = {}): ExerciseSet {
  return {
    id: `set-${nextSuffix()}`,
    exerciseId,
    setNumber: 1,
    reps: 8,
    weightKg: 60,
    isWarmup: false,
    isDone: true,
    completedAt: `${isoDaysAgo(0)}T10:05:00.000Z`,
    ...overrides,
  };
}

/** A finished session dated `daysAgo` days before {@link NOW}. */
function makeSession(
  daysAgo: number,
  sets: ExerciseSet[],
  overrides: Partial<WorkoutSession> = {},
): WorkoutSession {
  const date = isoDaysAgo(daysAgo);
  return {
    id: `session-${nextSuffix()}`,
    date,
    title: 'Push Day',
    durationSeconds: 3600,
    startedAt: `${date}T10:00:00.000Z`,
    finishedAt: `${date}T11:00:00.000Z`,
    sets,
    ...overrides,
  };
}

/** `n` completed working sets of `exerciseId`, numbered from 1. */
function workSets(exerciseId: string, n: number, weightKg = 80, reps = 3): ExerciseSet[] {
  return Array.from({ length: n }, (_unused, index) =>
    makeSet(exerciseId, { setNumber: index + 1, reps, weightKg }),
  );
}

/** Creates a stored exercise; defaults to the seeded bench press. */
async function seedExercise(overrides: Partial<Omit<Exercise, 'id'>> = {}): Promise<Exercise> {
  return exerciseRepository.create({
    name: 'Barbell Bench Press',
    muscleGroup: 'chest',
    equipment: 'barbell',
    isCustom: false,
    ...overrides,
  });
}

/** A weigh-in for today, which every set of today's session can use. */
async function seedWeighIn(weightKg: number): Promise<BodyWeightEntry> {
  return bodyWeightRepository.upsertForDate(isoDaysAgo(0), weightKg);
}

/**
 * Persists settings and mirrors them into the store the report reads from.
 *
 * `resetSettingsStoreForTests()` first, because `initSettings()` primes the
 * store exactly once per module instance: without the reset a second change in
 * the same test file would update storage but never reach
 * `getSettingsSnapshot()`.
 */
async function applySettings(patch: Partial<AppSettings>): Promise<void> {
  resetSettingsStoreForTests();
  await settingsRepository.update(patch);
  await initSettings();
}

/** The row of one muscle; throws instead of returning a possibly-undefined row. */
function row(report: MuscleBalanceReport, slug: MuscleSlug): MuscleBalanceRow {
  const found = report.rows.find((candidate) => candidate.slug === slug);
  if (found === undefined) throw new Error(`no row for ${slug}`);
  return found;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  // `settingsRepository` keeps its own module-level cache, which `AsyncStorage.clear()`
  // does not touch.
  await settingsRepository.clear();
  resetSettingsStoreForTests();
  resetMuscleBalanceCacheForTests();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('emptyMuscleBalanceReport', () => {
  it('is a complete all-no-data report with 16 rows in MUSCLES order', () => {
    const report = emptyMuscleBalanceReport();

    expect(report.rows).toHaveLength(16);
    expect(report.rows.map((candidate) => candidate.slug)).toEqual(
      MUSCLES.map((muscle) => muscle.slug),
    );
    expect(report.rows.map((candidate) => candidate.name)).toEqual(
      MUSCLES.map((muscle) => muscle.label),
    );
    for (const candidate of report.rows) {
      expect(candidate.status).toBe('no-data');
      expect(candidate.volume).toEqual({ avgWeeklySets: 0, last7Days: 0, band: 'none' });
      expect(candidate.flags).toEqual([]);
      expect(candidate.strength).toBeUndefined();
      expect(candidate.development).toBeUndefined();
      expect(candidate.girth).toBeUndefined();
    }
    expect(report.coverage).toEqual({ strength: 0, volume: 0, size: 0 });
    expect(report.liftRatios).toEqual([]);
    expect(report.waist).toBeUndefined();
    expect(report.hasBodyWeight).toBe(false);
    expect(report.hasReferenceSex).toBe(false);
  });

  it('is a deeply frozen singleton, so a placeholder cannot be mutated', () => {
    const first = emptyMuscleBalanceReport();
    const second = emptyMuscleBalanceReport();

    expect(second).toBe(first);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.rows)).toBe(true);
    expect(Object.isFrozen(first.rows[0])).toBe(true);
    expect(Object.isFrozen(first.rows[0].volume)).toBe(true);
    expect(Object.isFrozen(first.rows[0].flags)).toBe(true);
    expect(Object.isFrozen(first.coverage)).toBe(true);
    expect(Object.isFrozen(first.liftRatios)).toBe(true);

    // A write through a frozen record is rejected rather than leaking.
    const wrote = Reflect.set(first.rows[0], 'status', 'strong');
    expect(wrote).toBe(false);
    expect(first.rows[0].status).toBe('no-data');
    expect(second.rows[0].status).toBe('no-data');
  });
});

describe('computeAndCacheMuscleBalance', () => {
  it('resolves to an all-no-data report for empty storage', async () => {
    const report = await computeAndCacheMuscleBalance({ now: NOW });

    expect(report.rows).toHaveLength(16);
    expect(report.rows.map((candidate) => candidate.slug)).toEqual(
      MUSCLES.map((muscle) => muscle.slug),
    );
    expect(report.rows.every((candidate) => candidate.status === 'no-data')).toBe(true);
    expect(report.rows.every((candidate) => candidate.volume.band === 'none')).toBe(true);
    expect(report.coverage).toEqual({ strength: 0, volume: 0, size: 0 });
    expect(report.liftRatios).toEqual([]);
    expect(report.hasBodyWeight).toBe(false);
    expect(report.hasReferenceSex).toBe(false);
    expect(Object.isFrozen(report)).toBe(true);
    expect(Object.isFrozen(report.rows[0])).toBe(true);
  });

  it('rates the chest from a bench session once a bodyweight and a sex are set', async () => {
    const bench = await seedExercise();
    await sessionRepository.save(makeSession(0, workSets(bench.id, 3, 80)));
    await seedWeighIn(80);
    await applySettings({ referenceSex: 'male' });

    const report = await computeAndCacheMuscleBalance({ now: NOW });
    const chest = row(report, 'chest');

    expect(report.hasReferenceSex).toBe(true);
    expect(report.hasBodyWeight).toBe(true);
    expect(chest.strength).toBeDefined();
    expect(chest.strength?.liftKey).toBe('benchPress');
    expect(chest.strength?.tier).toBeGreaterThanOrEqual(1);
    // 80 kg × 3 reps → e1RM 88 kg over an 80 kg bodyweight = 1.100.
    expect(chest.strength?.ratio).toBe(1.1);
    expect(report.coverage.strength).toBeGreaterThan(0);
    // The same volume reaches the secondary target at half weight.
    expect(row(report, 'triceps').strength).toBeUndefined();
  });

  it('produces no strength entry anywhere without a reference sex', async () => {
    const bench = await seedExercise();
    await sessionRepository.save(makeSession(0, workSets(bench.id, 3, 80)));
    await seedWeighIn(80);

    const report = await computeAndCacheMuscleBalance({ now: NOW });

    expect(report.hasReferenceSex).toBe(false);
    expect(report.hasBodyWeight).toBe(true);
    expect(report.rows.every((candidate) => candidate.strength === undefined)).toBe(true);
    expect(report.coverage.strength).toBe(0);
    expect(report.liftRatios).toEqual([]);
  });

  it('reads storage exactly once for two invocations at the same version and clock', async () => {
    const bench = await seedExercise();
    await sessionRepository.save(makeSession(0, workSets(bench.id, 2)));
    const listSpy = jest.spyOn(sessionRepository, 'list');

    const first = await computeAndCacheMuscleBalance({ now: NOW });
    const second = await computeAndCacheMuscleBalance({ now: NOW });

    expect(listSpy).toHaveBeenCalledTimes(1);
    // The cache hands back the identical frozen object, not a copy.
    expect(second).toBe(first);
  });

  it('recomputes on a settings change without re-reading storage', async () => {
    const bench = await seedExercise();
    await sessionRepository.save(makeSession(0, workSets(bench.id, 3, 80)));
    await seedWeighIn(80);
    const listSpy = jest.spyOn(sessionRepository, 'list');

    const withoutSex = await computeAndCacheMuscleBalance({ now: NOW });
    await applySettings({ referenceSex: 'male' });
    const withSex = await computeAndCacheMuscleBalance({ now: NOW });

    // The raw lists are cached per data version, so the settings change costs no
    // storage round trip at all.
    expect(listSpy).toHaveBeenCalledTimes(1);
    expect(withoutSex.hasReferenceSex).toBe(false);
    expect(withSex.hasReferenceSex).toBe(true);
    expect(withSex).not.toBe(withoutSex);
    expect(row(withoutSex, 'chest').strength).toBeUndefined();
    expect(row(withSex, 'chest').strength?.tier).toBeGreaterThanOrEqual(1);

    // Switching back to a computed combination is served from the cache.
    await applySettings({ referenceSex: undefined });
    const withoutSexAgain = await computeAndCacheMuscleBalance({ now: NOW });
    expect(withoutSexAgain).toBe(withoutSex);
    expect(listSpy).toHaveBeenCalledTimes(1);
  });

  it('reflects a measurement after its write is signalled with a version bump', async () => {
    const before = await computeAndCacheMuscleBalance({ now: NOW });
    expect(before.coverage.size).toBe(0);

    await measurementRepository.upsertForDate(isoDaysAgo(1), [
      { site: 'calf', leftCm: 36, rightCm: 36 },
    ]);
    bumpDataVersion();

    const after = await computeAndCacheMuscleBalance({ now: NOW });

    expect(after).not.toBe(before);
    expect(after.coverage.size).toBeGreaterThan(0);
    expect(row(after, 'calves').girth?.lastCm).toBe(36);
    expect(row(after, 'calves').girth?.site).toBe('calf');
  });

  it('returns a new, deeply frozen report when it genuinely recomputes', async () => {
    const bench = await seedExercise();
    await sessionRepository.save(makeSession(2, workSets(bench.id, 4, 60)));

    const first = await computeAndCacheMuscleBalance({ now: NOW });
    // Nothing changed in storage, but the version bump invalidates the cache, so
    // the second call recomputes instead of handing back the same object.
    bumpDataVersion();
    const second = await computeAndCacheMuscleBalance({ now: NOW });

    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(Object.isFrozen(second)).toBe(true);
    expect(Object.isFrozen(second.rows[0].volume)).toBe(true);
    expect(Object.isFrozen(second.rows[0].flags)).toBe(true);

    const wrote = Reflect.set(second.rows[0].volume, 'avgWeeklySets', 99);
    expect(wrote).toBe(false);
    expect(second.rows[0].volume.avgWeeklySets).toBe(first.rows[0].volume.avgWeeklySets);
  });
});
