/// <reference types="jest" />

/**
 * Store-level tests for draft persistence.
 *
 * These drive the real actions through the test facade, flush the debounced
 * write, and then simulate a cold start with `initActiveWorkout()` — the same
 * path `AppBootstrap` uses.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { STORAGE_KEYS } from '@/data/storage';
import {
  flushActiveWorkoutPersistence,
  getActiveWorkoutStoreForTests,
  initActiveWorkout,
  resetActiveWorkoutForTests,
} from '@/features/workout/activeWorkoutStore';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const BENCH = 'ex-bench';

function store() {
  return getActiveWorkoutStoreForTests();
}

async function storedDraftText(): Promise<string | null> {
  return AsyncStorage.getItem(STORAGE_KEYS.activeWorkout);
}

beforeEach(async () => {
  resetActiveWorkoutForTests();
  await flushActiveWorkoutPersistence();
  await AsyncStorage.clear();
});

afterEach(async () => {
  resetActiveWorkoutForTests();
  await flushActiveWorkoutPersistence();
});

describe('draft persistence', () => {
  it('writes the draft and restores it on a cold start', async () => {
    store().start({ title: 'Push Day' });
    store().addExercise(BENCH);
    store().addSet(BENCH);

    await flushActiveWorkoutPersistence();
    expect(await storedDraftText()).toContain('Push Day');

    // Simulate the app being killed and relaunched: in-memory state is gone.
    resetActiveWorkoutForTests();
    expect(store().workout).toBeNull();

    await initActiveWorkout();

    const restored = store().workout;
    expect(restored?.title).toBe('Push Day');
    expect(restored?.exercises).toHaveLength(1);
    expect(restored?.exercises[0].exerciseId).toBe(BENCH);
    expect(restored?.exercises[0].sets).toHaveLength(1);
  });

  it('does not overwrite a draft created while restoration is in flight', async () => {
    store().start({ title: 'Saved' });
    await flushActiveWorkoutPersistence();

    resetActiveWorkoutForTests();
    store().start({ title: 'Newer' });
    await initActiveWorkout();

    expect(store().workout?.title).toBe('Newer');
  });

  it('clears the stored draft on discard()', async () => {
    store().start({ title: 'Throwaway' });
    store().addExercise(BENCH);
    await flushActiveWorkoutPersistence();
    expect(await storedDraftText()).not.toBeNull();

    store().discard();
    await flushActiveWorkoutPersistence();

    expect(await storedDraftText()).toBeNull();
  });

  it('clears the stored draft after a workout is finished', async () => {
    store().start({ title: 'Finish me' });
    store().addExercise(BENCH);
    store().addSet(BENCH);
    store().toggleSetDone(BENCH, store().workout!.exercises[0].sets[0].id);
    await flushActiveWorkoutPersistence();

    const result = await store().finish();
    await flushActiveWorkoutPersistence();

    expect(result).not.toBeNull();
    expect(store().workout).toBeNull();
    expect(await storedDraftText()).toBeNull();
  });

  it('keeps a restored draft alive when discardIfEmpty() is called', async () => {
    store().start({ title: 'Has content' });
    store().addExercise(BENCH);
    await flushActiveWorkoutPersistence();

    resetActiveWorkoutForTests();
    await initActiveWorkout();
    store().discardIfEmpty();

    expect(store().workout?.title).toBe('Has content');
  });
});
