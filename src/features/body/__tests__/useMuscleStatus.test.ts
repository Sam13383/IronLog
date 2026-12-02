/// <reference types="jest" />

/**
 * Tests for the muscle-status read model.
 *
 * `useMuscleStatus()` is a hook: it reads a module-level store through
 * `useSyncExternalStore`, which throws outside a React render, and neither
 * `react-test-renderer` (dropped in React 19) nor
 * `@testing-library/react-native` is installed. So the hook itself is not
 * mounted here; the non-React surface it is built on —
 * `computeAndCacheMuscleStatus()`, `emptyMuscleStatusSnapshot()` and
 * `resetMuscleStatusCacheForTests()` — is driven directly, through the real
 * repositories and the official AsyncStorage mock.
 *
 * Everything that matters about the hook is proven through that surface: the
 * loading placeholder is complete, the snapshot is derived from real stored
 * sessions, the `(dataVersion, mode)` cache gates the storage reads, and a data
 * version bump produces a new snapshot.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { exerciseRepository, sessionRepository } from '@/data/repositories';
import { MUSCLES } from '@/domain/muscles';
import type { Exercise, ExerciseSet, WorkoutSession } from '@/domain/types';
import { addDays, toISODate } from '@/lib/dates';
import { bumpDataVersion } from '@/features/internal/dataVersion';
import {
  computeAndCacheMuscleStatus,
  emptyMuscleStatusSnapshot,
  resetMuscleStatusCacheForTests,
} from '@/features/body/useMuscleStatus';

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

/** A realistic, completed working set for `exerciseId`. */
function makeSet(exerciseId: string, overrides: Partial<ExerciseSet> = {}): ExerciseSet {
  const suffix = nextSuffix();
  return {
    id: `set-${suffix}`,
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

/** A realistic finished session dated `daysAgo` days before {@link NOW}. */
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
    bodyWeightKg: 82.5,
    sets,
    ...overrides,
  };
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

/** `n` completed working sets of `exerciseId`, numbered from 1. */
function workSets(exerciseId: string, n: number, weightKg = 80): ExerciseSet[] {
  return Array.from({ length: n }, (_unused, index) =>
    makeSet(exerciseId, {
      id: `set-${nextSuffix()}`,
      setNumber: index + 1,
      reps: 8,
      weightKg,
      isDone: true,
      isWarmup: false,
    }),
  );
}

beforeEach(async () => {
  await AsyncStorage.clear();
  resetMuscleStatusCacheForTests();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('emptyMuscleStatusSnapshot', () => {
  it('is a complete all-level-0 snapshot with 16 slugs and 3 neglected entries', () => {
    const snapshot = emptyMuscleStatusSnapshot();

    expect(Object.keys(snapshot.bySlug)).toHaveLength(16);
    for (const muscle of MUSCLES) {
      const activity = snapshot.bySlug[muscle.slug];
      expect(activity.slug).toBe(muscle.slug);
      expect(activity.level).toBe(0);
      // Level 0 maps to the grey swatch, index 1 in the library palette.
      expect(activity.intensity).toBe(1);
      expect(activity.weightedSets7d).toBe(0);
      expect(activity.lastTrainedISO).toBeUndefined();
      expect(activity.daysSince).toBeUndefined();
    }

    expect(snapshot.neglected).toHaveLength(3);
    expect(snapshot.neglected.map((entry) => entry.slug)).toEqual([
      'abs',
      'obliques',
      'lower-back',
    ]);
    expect(snapshot.neglected.every((entry) => entry.daysSince === undefined)).toBe(true);
  });

  it('is frozen and referentially stable, so the UI can use it as a placeholder', () => {
    const first = emptyMuscleStatusSnapshot();
    const second = emptyMuscleStatusSnapshot();

    expect(first).toBe(second);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.bySlug)).toBe(true);
    expect(Object.isFrozen(first.neglected)).toBe(true);
    expect(Object.isFrozen(first.bySlug.chest)).toBe(true);
  });
});

describe('computeAndCacheMuscleStatus', () => {
  it('resolves to an all-level-0 snapshot for empty storage', async () => {
    const snapshot = await computeAndCacheMuscleStatus({ now: NOW });

    expect(Object.keys(snapshot.bySlug)).toHaveLength(16);
    expect(MUSCLES.every((muscle) => snapshot.bySlug[muscle.slug].level === 0)).toBe(true);
    expect(snapshot.neglected).toHaveLength(3);
    expect(snapshot).toEqual(emptyMuscleStatusSnapshot());
  });

  it('scores a trained muscle above zero and reports its lastTrainedISO', async () => {
    const bench = await seedExercise();
    const today = isoDaysAgo(0);
    await sessionRepository.save(makeSession(0, workSets(bench.id, 3)));

    const snapshot = await computeAndCacheMuscleStatus({ now: NOW, mode: 'volume' });

    const chest = snapshot.bySlug.chest;
    expect(chest.weightedSets7d).toBe(3);
    expect(chest.level).toBeGreaterThan(0);
    expect(chest.level).toBe(2);
    expect(chest.lastTrainedISO).toBe(today);
    expect(chest.daysSince).toBe(0);

    // Secondary targets of the bench press receive half credit per set.
    expect(snapshot.bySlug.triceps.weightedSets7d).toBe(1.5);
    expect(snapshot.bySlug.triceps.level).toBe(1);
    // An untouched muscle stays grey and still has a fill index.
    expect(snapshot.bySlug.calves.level).toBe(0);
    expect(snapshot.bySlug.calves.intensity).toBe(1);
    // A muscle trained today is never in the neglected list.
    expect(snapshot.neglected.map((entry) => entry.slug)).not.toContain('chest');
  });

  it('ignores a warmup-only session entirely', async () => {
    const bench = await seedExercise();
    const warmups = Array.from({ length: 5 }, (_unused, index) =>
      makeSet(bench.id, {
        id: `warmup-${nextSuffix()}`,
        setNumber: index + 1,
        isWarmup: true,
        isDone: true,
        weightKg: 40,
      }),
    );
    await sessionRepository.save(makeSession(0, warmups));

    const snapshot = await computeAndCacheMuscleStatus({ now: NOW, mode: 'volume' });

    expect(snapshot.bySlug.chest.level).toBe(0);
    expect(snapshot.bySlug.chest.weightedSets7d).toBe(0);
    expect(snapshot.bySlug.chest.lastTrainedISO).toBeUndefined();
    expect(snapshot.bySlug.chest.daysSince).toBeUndefined();
    expect(MUSCLES.every((muscle) => snapshot.bySlug[muscle.slug].level === 0)).toBe(true);
  });

  it('gives different levels for the same data in recency vs volume mode', async () => {
    const bench = await seedExercise();
    // 10 chest sets five days ago: still inside the 7-day volume window, but
    // old enough that recency mode rates it lower than volume mode does.
    await sessionRepository.save(makeSession(5, workSets(bench.id, 10)));

    const volume = await computeAndCacheMuscleStatus({ now: NOW, mode: 'volume' });
    const recency = await computeAndCacheMuscleStatus({ now: NOW, mode: 'recency' });

    // Volume: 10 weighted sets -> level 4 (10 <= sets < 16).
    expect(volume.bySlug.chest.weightedSets7d).toBe(10);
    expect(volume.bySlug.chest.level).toBe(4);
    // Recency: 5 days since -> level 3 (4 <= days < 6).
    expect(recency.bySlug.chest.lastTrainedISO).toBe(isoDaysAgo(5));
    expect(recency.bySlug.chest.daysSince).toBe(5);
    expect(recency.bySlug.chest.level).toBe(3);

    expect(recency.bySlug.chest.level).not.toBe(volume.bySlug.chest.level);
    // Untrained muscles are level 0 either way, so the difference is real.
    expect(recency.bySlug.calves.level).toBe(0);
    expect(volume.bySlug.calves.level).toBe(0);
  });

  it('reads storage once for two invocations at the same data version', async () => {
    const bench = await seedExercise();
    await sessionRepository.save(makeSession(0, workSets(bench.id, 2)));
    const listSpy = jest.spyOn(sessionRepository, 'list');

    const first = await computeAndCacheMuscleStatus({ now: NOW, mode: 'volume' });
    const second = await computeAndCacheMuscleStatus({ now: NOW, mode: 'volume' });

    expect(listSpy).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
  });

  it('does not re-read storage when the colour mode changes', async () => {
    const bench = await seedExercise();
    await sessionRepository.save(makeSession(0, workSets(bench.id, 4)));
    const listSpy = jest.spyOn(sessionRepository, 'list');

    await computeAndCacheMuscleStatus({ now: NOW, mode: 'volume' });
    await computeAndCacheMuscleStatus({ now: NOW, mode: 'recency' });

    // Two cache entries, one storage round trip: the raw lists are shared.
    expect(listSpy).toHaveBeenCalledTimes(1);
  });

  it('recomputes after a save plus a data version bump', async () => {
    const bench = await seedExercise();
    const first = makeSession(0, workSets(bench.id, 2), { id: 'session-a' });
    await sessionRepository.save(first);

    const before = await computeAndCacheMuscleStatus({ now: NOW, mode: 'volume' });
    expect(before.bySlug.chest.level).toBe(2);

    await sessionRepository.save(makeSession(0, workSets(bench.id, 6), { id: 'session-b' }));
    bumpDataVersion();

    const after = await computeAndCacheMuscleStatus({ now: NOW, mode: 'volume' });

    expect(after.bySlug.chest.weightedSets7d).toBe(8);
    expect(after.bySlug.chest.level).toBe(3);
    expect(after.bySlug.chest.level).toBeGreaterThan(before.bySlug.chest.level);
  });

  it('returns a new, deeply equal snapshot when it genuinely recomputes', async () => {
    const bench = await seedExercise();
    await sessionRepository.save(makeSession(3, workSets(bench.id, 5)));

    const first = await computeAndCacheMuscleStatus({ now: NOW, mode: 'volume' });
    // Nothing changed in storage, but the version bump invalidates the cache, so
    // the second call recomputes instead of handing back the same object.
    bumpDataVersion();
    const second = await computeAndCacheMuscleStatus({ now: NOW, mode: 'volume' });

    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(Object.isFrozen(second)).toBe(true);
    expect(Object.isFrozen(second.bySlug.chest)).toBe(true);

    // No shared mutable state: an attempted write is rejected by the frozen
    // record and cannot leak into the other snapshot.
    const wrote = Reflect.set(second.bySlug.chest, 'level', 5);
    expect(wrote).toBe(false);
    expect(second.bySlug.chest.level).toBe(3);
    expect(first.bySlug.chest.level).toBe(3);
    expect(second.bySlug.chest).not.toBe(first.bySlug.chest);
  });
});
