/**
 * Unit tests for the live workout state machine.
 *
 * The store's actions are plain module functions that do not depend on React,
 * so they are driven directly through `getActiveWorkoutStoreForTests()` while
 * the persisted output is asserted through the real repositories (backed by the
 * official AsyncStorage mock).
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { sessionRepository } from '@/data/repositories';
import { DEFAULT_SETTINGS, type WorkoutSession } from '@/domain/types';
import {
  getActiveWorkoutStoreForTests,
  isDraftEmpty,
  resetActiveWorkoutForTests,
  type ActiveWorkoutStore,
  type DraftExercise,
} from '@/features/workout/activeWorkoutStore';
import { toISODate } from '@/lib/dates';

// The official AsyncStorage mock is shipped as a CommonJS module, so it is
// resolved through `jest.requireActual` (which keeps the factory hoisting rule
// satisfied) rather than a bare `require()`.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

/** Fixed exercise ids so assertions stay readable. */
const BENCH = 'ex-bench';
const SQUAT = 'ex-squat';

/** Fresh store facade bound to the current snapshot. */
function store(): ActiveWorkoutStore {
  return getActiveWorkoutStoreForTests();
}

/** The only exercise block of `exerciseId`, failing loudly when missing. */
function block(exerciseId: string): DraftExercise {
  const workout = store().workout;
  if (!workout) throw new Error('No active workout.');
  const found = workout.exercises.find((entry) => entry.exerciseId === exerciseId);
  if (!found) throw new Error(`No block for exercise "${exerciseId}".`);
  return found;
}

/** Number of sets in one exercise block. */
function setCount(exerciseId: string): number {
  return block(exerciseId).sets.length;
}

/** Persisted sessions, read back through the repository. */
async function persistedSessions(): Promise<WorkoutSession[]> {
  return sessionRepository.list();
}

beforeEach(async () => {
  await AsyncStorage.clear();
  resetActiveWorkoutForTests();
});

describe('activeWorkoutStore', () => {
  it('has no workout before start()', () => {
    expect(store().workout).toBeNull();
  });

  it('start() creates a workout with the supplied options', () => {
    const startedAt = Date.now();
    store().start({ title: 'Push Day', bodyWeightKg: 82.5 });

    const workout = store().workout;
    expect(workout).not.toBeNull();
    expect(workout?.title).toBe('Push Day');
    expect(workout?.bodyWeightKg).toBe(82.5);
    expect(workout?.exercises).toEqual([]);
    expect(workout?.restTimer).toBeNull();
    expect(typeof workout?.id).toBe('string');
    expect(new Date(workout?.startedAt ?? '').getTime()).toBeGreaterThanOrEqual(startedAt - 1000);
  });

  it('addExercise() appends one block and ignores duplicates', () => {
    store().start();
    store().addExercise(BENCH);
    store().addExercise(BENCH);
    store().addExercise(SQUAT);

    expect(store().workout?.exercises.map((entry) => entry.exerciseId)).toEqual([
      BENCH,
      SQUAT,
    ]);
    expect(setCount(BENCH)).toBe(0);
  });

  it('addSet() seeds the first set with 8 reps and 20 kg', () => {
    store().start();
    store().addExercise(BENCH);
    store().addSet(BENCH);

    const sets = block(BENCH).sets;
    expect(sets).toHaveLength(1);
    expect(sets[0].reps).toBe(8);
    expect(sets[0].weightKg).toBe(20);
    expect(sets[0].isWarmup).toBe(false);
    expect(sets[0].isDone).toBe(false);
  });

  it('addSet() copies reps and weight from the previous set', () => {
    store().start();
    store().addExercise(BENCH);
    store().addSet(BENCH);

    const firstSetId = block(BENCH).sets[0].id;
    store().updateSet(BENCH, firstSetId, { reps: 5, weightKg: 100 });
    store().addSet(BENCH);

    const sets = block(BENCH).sets;
    expect(sets).toHaveLength(2);
    expect(sets[1].reps).toBe(5);
    expect(sets[1].weightKg).toBe(100);
    // A fresh set is never a copy of the previous set's completion state.
    expect(sets[1].isDone).toBe(false);
    expect(sets[1].id).not.toBe(firstSetId);
  });

  it('updateSet() applies the patch and normalizes bad values', () => {
    store().start();
    store().addExercise(BENCH);
    store().addSet(BENCH);
    const setId = block(BENCH).sets[0].id;

    store().updateSet(BENCH, setId, { reps: 12, weightKg: 70.5, rpe: 8, isWarmup: true });

    const updated = block(BENCH).sets[0];
    expect(updated.reps).toBe(12);
    expect(updated.weightKg).toBe(70.5);
    expect(updated.rpe).toBe(8);
    expect(updated.isWarmup).toBe(true);

    store().updateSet(BENCH, setId, { reps: 9.7, weightKg: -40 });
    expect(block(BENCH).sets[0].reps).toBe(10);
    expect(block(BENCH).sets[0].weightKg).toBe(0);
  });

  it('toggleSetDone() marks a set done and starts the rest timer', () => {
    store().start();
    store().addExercise(BENCH);
    store().addSet(BENCH);
    const setId = block(BENCH).sets[0].id;

    const now = Date.now();
    const isDone = store().toggleSetDone(BENCH, setId);

    expect(isDone).toBe(true);
    expect(block(BENCH).sets[0].isDone).toBe(true);
    expect(block(BENCH).sets[0].completedAt).toBeDefined();

    const timer = store().workout?.restTimer;
    expect(timer).not.toBeNull();
    expect(timer?.durationSeconds).toBe(DEFAULT_SETTINGS.defaultRestSeconds);
    expect(timer?.exerciseId).toBe(BENCH);
    expect(timer?.endsAt).toBeGreaterThanOrEqual(
      now + DEFAULT_SETTINGS.defaultRestSeconds * 1000 - 1000,
    );
  });

  it('toggleSetDone() un-marking a set clears completion and leaves the timer alone', () => {
    store().start();
    store().addExercise(BENCH);
    store().addSet(BENCH);
    const setId = block(BENCH).sets[0].id;

    store().toggleSetDone(BENCH, setId);
    expect(store().workout?.restTimer).not.toBeNull();
    store().stopRest();
    expect(store().workout?.restTimer).toBeNull();

    const isDone = store().toggleSetDone(BENCH, setId);

    expect(isDone).toBe(false);
    expect(block(BENCH).sets[0].isDone).toBe(false);
    expect(block(BENCH).sets[0].completedAt).toBeUndefined();
    // Un-marking must never start a timer.
    expect(store().workout?.restTimer).toBeNull();
  });

  it('toggleSetDone() does not start a timer for a warmup set', () => {
    store().start();
    store().addExercise(BENCH);
    store().addSet(BENCH);
    const setId = block(BENCH).sets[0].id;
    store().updateSet(BENCH, setId, { isWarmup: true });

    expect(store().toggleSetDone(BENCH, setId)).toBe(true);
    expect(store().workout?.restTimer).toBeNull();
  });

  it('duplicateSet() inserts an undone copy right after the source', () => {
    store().start();
    store().addExercise(BENCH);
    store().addSet(BENCH);
    const firstId = block(BENCH).sets[0].id;
    store().updateSet(BENCH, firstId, { reps: 6, weightKg: 90, rpe: 9 });
    store().toggleSetDone(BENCH, firstId);
    store().addSet(BENCH);
    const secondId = block(BENCH).sets[1].id;
    store().updateSet(BENCH, secondId, { reps: 4, weightKg: 110 });

    store().duplicateSet(BENCH, firstId);

    const sets = block(BENCH).sets;
    expect(sets.map((set) => set.id)).toEqual([firstId, expect.any(String), secondId]);
    expect(sets).toHaveLength(3);
    const copy = sets[1];
    expect(copy.id).not.toBe(firstId);
    expect(copy.reps).toBe(6);
    expect(copy.weightKg).toBe(90);
    expect(copy.rpe).toBe(9);
    expect(copy.isDone).toBe(false);
    expect(copy.completedAt).toBeUndefined();
  });

  it('removeSet() deletes only the requested set', () => {
    store().start();
    store().addExercise(BENCH);
    store().addSet(BENCH);
    store().addSet(BENCH);
    store().addSet(BENCH);
    const [first, second] = block(BENCH).sets;

    store().removeSet(BENCH, first.id);

    expect(block(BENCH).sets.map((set) => set.id)).toEqual([
      second.id,
      expect.any(String),
    ]);
  });

  it('removeExercise() drops the whole block and keeps the rest', () => {
    store().start();
    store().addExercise(BENCH);
    store().addExercise(SQUAT);
    store().addSet(BENCH);
    store().addSet(SQUAT);

    store().removeExercise(BENCH);

    expect(store().workout?.exercises.map((entry) => entry.exerciseId)).toEqual([SQUAT]);
    expect(setCount(SQUAT)).toBe(1);
  });

  it('removeSet()/removeExercise() are no-ops for unknown ids', () => {
    store().start();
    store().addExercise(BENCH);
    store().addSet(BENCH);
    const before = JSON.stringify(store().workout);

    store().removeSet(BENCH, 'missing');
    store().removeSet('missing-exercise', 'missing');
    store().removeExercise('missing-exercise');

    expect(JSON.stringify(store().workout)).toBe(before);
  });

  it('startRest()/stopRest()/extendRest() manage the timer', () => {
    store().start();
    const now = Date.now();

    store().startRest(120, BENCH);
    const timer = store().workout?.restTimer;
    expect(timer?.durationSeconds).toBe(120);
    expect(timer?.exerciseId).toBe(BENCH);
    expect(timer?.endsAt).toBeGreaterThanOrEqual(now + 120_000 - 1000);

    store().extendRest(30);
    expect(store().workout?.restTimer?.durationSeconds).toBe(150);

    store().stopRest();
    expect(store().workout?.restTimer).toBeNull();

    // Extending an idle timer must not create one.
    store().extendRest(30);
    expect(store().workout?.restTimer).toBeNull();
  });

  it('setTitle()/setNotes()/setBodyWeight() update metadata', () => {
    store().start();
    store().setTitle('Leg Day');
    store().setNotes('Felt strong');
    store().setBodyWeight(81.2);

    expect(store().workout?.title).toBe('Leg Day');
    expect(store().workout?.notes).toBe('Felt strong');
    expect(store().workout?.bodyWeightKg).toBe(81.2);

    store().setBodyWeight(undefined);
    expect(store().workout?.bodyWeightKg).toBeUndefined();
  });

  it('finish() with zero sets returns null and keeps the draft', async () => {
    store().start({ title: 'Empty' });
    store().addExercise(BENCH);
    store().addExercise(SQUAT);

    const result = await store().finish();

    expect(result).toBeNull();
    expect(store().workout).not.toBeNull();
    expect(await persistedSessions()).toEqual([]);
  });

  it('finish() persists the session, returns it and clears the draft', async () => {
    store().start({ title: 'Push Day', bodyWeightKg: 83 });
    store().addExercise(BENCH);
    store().addSet(BENCH);
    store().addSet(BENCH);

    const [firstSet, secondSet] = block(BENCH).sets;
    store().updateSet(BENCH, firstSet.id, { reps: 10, weightKg: 60, isWarmup: true });
    store().updateSet(BENCH, secondSet.id, { reps: 5, weightKg: 100 });
    store().toggleSetDone(BENCH, firstSet.id);
    store().toggleSetDone(BENCH, secondSet.id);
    store().addExercise(SQUAT);
    const workoutId = store().workout?.id ?? '';
    const startedAt = store().workout?.startedAt ?? '';

    const result = await store().finish();

    expect(result).not.toBeNull();
    expect(store().workout).toBeNull();

    const session = result?.session;
    expect(session?.id).toBe(workoutId);
    expect(session?.startedAt).toBe(startedAt);
    expect(session?.title).toBe('Push Day');
    expect(session?.bodyWeightKg).toBe(83);
    expect(session?.finishedAt).toBeDefined();
    expect(session?.durationSeconds).toBeGreaterThanOrEqual(0);

    // All sets are persisted with their completion flags, numbered from 1.
    expect(session?.sets).toHaveLength(2);
    expect(session?.sets.map((set) => set.setNumber)).toEqual([1, 2]);
    expect(session?.sets.every((set) => set.exerciseId === BENCH)).toBe(true);
    expect(session?.sets.every((set) => set.isDone)).toBe(true);
    expect(session?.sets[0].isWarmup).toBe(true);

    const stored = await persistedSessions();
    expect(stored).toHaveLength(1);
    expect(stored[0].id).toBe(workoutId);
    expect(stored[0].sets).toHaveLength(2);
  });

  it('finish() drops exercise blocks that have no sets', async () => {
    store().start();
    store().addExercise(BENCH);
    store().addExercise(SQUAT);
    store().addSet(BENCH);
    const setId = block(BENCH).sets[0].id;
    store().updateSet(BENCH, setId, { reps: 8, weightKg: 100 });
    store().toggleSetDone(BENCH, setId);

    const result = await store().finish();

    expect(result?.session.sets.map((set) => set.exerciseId)).toEqual([BENCH]);
    expect(result?.session.sets[0].setNumber).toBe(1);
  });

  it('discard() clears the draft without persisting', async () => {
    store().start();
    store().addExercise(BENCH);
    store().addSet(BENCH);

    store().discard();

    expect(store().workout).toBeNull();
    expect(await persistedSessions()).toEqual([]);
  });

  it('mutations on an idle store are ignored', async () => {
    // Only *adding content* may create a session; changing or removing things
    // that do not exist must stay a no-op (see the auto-start suite below for
    // the adding half).
    store().setTitle('ignored');
    store().setNotes('ignored');
    store().setBodyWeight(81);
    store().startRest(60, BENCH);
    store().extendRest(15);
    store().stopRest();
    store().removeExercise(BENCH);
    store().removeSet(BENCH, 'any');
    store().duplicateSet(BENCH, 'any');
    store().updateSet(BENCH, 'any', { reps: 10 });
    store().discardIfEmpty();

    expect(store().workout).toBeNull();
    expect(store().toggleSetDone(BENCH, 'any')).toBe(false);
    await expect(store().finish()).resolves.toBeNull();
  });

  // -------------------------------------------------------------------------
  // Auto-start: logging content is what creates a session
  // -------------------------------------------------------------------------

  describe('auto-start', () => {
    it('addExercise() with no prior start() creates the workout with a real timestamp', () => {
      const before = Date.now();

      store().addExercise(BENCH);

      const workout = store().workout;
      expect(workout).not.toBeNull();
      if (!workout) throw new Error('No active workout.');
      expect(workout.exercises.map((entry) => entry.exerciseId)).toEqual([BENCH]);

      // A real ISO timestamp, round-tripping through `Date`, stamped at
      // creation and close to now rather than at save time.
      expect(workout.startedAt).toBe(new Date(workout.startedAt).toISOString());
      const startedMs = new Date(workout.startedAt).getTime();
      expect(startedMs).toBeGreaterThanOrEqual(before - 1000);
      expect(startedMs).toBeLessThanOrEqual(Date.now() + 1000);
    });

    it('addSet() with no prior start() creates the workout, the block and one set', () => {
      store().addSet(BENCH);

      const workout = store().workout;
      expect(workout).not.toBeNull();
      if (!workout) throw new Error('No active workout.');
      expect(workout.startedAt).toBe(new Date(workout.startedAt).toISOString());
      expect(workout.exercises.map((entry) => entry.exerciseId)).toEqual([BENCH]);
      expect(setCount(BENCH)).toBe(1);
      expect(block(BENCH).sets[0].reps).toBe(8);
      expect(block(BENCH).sets[0].weightKg).toBe(20);
    });

    it('addSet() adds the block for an exercise missing from an existing workout', () => {
      store().start();
      store().addExercise(BENCH);
      store().addSet(BENCH);

      // SQUAT was never added to this draft. Before this change the write was
      // silently dropped; logging a set must always land.
      store().addSet(SQUAT);

      expect(store().workout?.exercises.map((entry) => entry.exerciseId)).toEqual([
        BENCH,
        SQUAT,
      ]);
      expect(setCount(BENCH)).toBe(1);
      expect(setCount(SQUAT)).toBe(1);
    });

    it('start() still replaces an existing draft', () => {
      store().start({ title: 'First' });
      store().addExercise(BENCH);
      const firstId = store().workout?.id;

      store().start({ title: 'Second' });

      expect(store().workout?.id).not.toBe(firstId);
      expect(store().workout?.title).toBe('Second');
      expect(store().workout?.exercises).toEqual([]);
    });

    it('setTitle()/updateSet()/toggleSetDone() do not create a workout', () => {
      store().setTitle('ignored');
      store().updateSet(BENCH, 'missing', { reps: 4 });
      expect(store().toggleSetDone(BENCH, 'missing')).toBe(false);

      expect(store().workout).toBeNull();
    });

    it('hasContent is false for an empty draft and true once an exercise is added', () => {
      expect(store().hasContent).toBe(false);

      store().start();
      expect(store().workout).not.toBeNull();
      expect(store().hasContent).toBe(false);

      store().addExercise(BENCH);
      expect(store().hasContent).toBe(true);
      // Derived from the current snapshot, never a stored copy of it.
      expect(store().hasContent).toBe(!isDraftEmpty(store().workout));
    });

    it('isDraftEmpty() is true for null and for a draft with no exercises', () => {
      expect(isDraftEmpty(null)).toBe(true);

      store().start();
      expect(isDraftEmpty(store().workout)).toBe(true);

      store().addExercise(BENCH);
      expect(isDraftEmpty(store().workout)).toBe(false);
    });

    it('discardIfEmpty() discards a fresh draft', () => {
      store().start();
      store().setTitle('Untouched');

      store().discardIfEmpty();

      expect(store().workout).toBeNull();
    });

    it('discardIfEmpty() keeps a draft that has an exercise, even with no sets', () => {
      store().start();
      store().addExercise(BENCH);
      const startedAt = store().workout?.startedAt;

      store().discardIfEmpty();

      expect(store().workout?.startedAt).toBe(startedAt);
      expect(setCount(BENCH)).toBe(0);
    });

    it('discardIfEmpty() is a no-op with no workout', () => {
      store().discardIfEmpty();

      expect(store().workout).toBeNull();
    });

    it('finish() persists an auto-started session stamped with the draft startedAt', async () => {
      // No start(): the session begins with the first logged set.
      store().addSet(BENCH);
      const startedAt = store().workout?.startedAt ?? '';
      const workoutId = store().workout?.id;
      const setId = block(BENCH).sets[0].id;
      store().updateSet(BENCH, setId, { reps: 5, weightKg: 100 });
      store().toggleSetDone(BENCH, setId);

      const result = await store().finish();

      expect(result).not.toBeNull();
      expect(store().workout).toBeNull();
      expect(result?.session.id).toBe(workoutId);
      expect(result?.session.startedAt).toBe(startedAt);
      // The session belongs to the day it started, derived from `startedAt`.
      expect(result?.session.date).toBe(toISODate(new Date(startedAt)));

      const stored = await persistedSessions();
      expect(stored).toHaveLength(1);
      expect(stored[0].startedAt).toBe(startedAt);
    });

    it('completedAt is stamped when a set is done and cleared when it is undone', () => {
      store().addSet(BENCH);
      const setId = block(BENCH).sets[0].id;

      store().toggleSetDone(BENCH, setId);
      expect(block(BENCH).sets[0].isDone).toBe(true);
      const completedAt = block(BENCH).sets[0].completedAt;
      expect(typeof completedAt).toBe('string');
      expect(completedAt).toBe(new Date(completedAt ?? '').toISOString());

      // The timer is irrelevant here; drop it so the toggle is the only write.
      store().stopRest();
      store().toggleSetDone(BENCH, setId);
      expect(block(BENCH).sets[0].isDone).toBe(false);
      expect(block(BENCH).sets[0].completedAt).toBeUndefined();
    });
  });
});
