/**
 * Live workout state machine.
 *
 * The active session is the only piece of state the user touches continuously,
 * so it lives in a single module-level store read through
 * `useSyncExternalStore`: every screen that touches the draft (workout screen,
 * rest-timer bar, exercise picker) sees the same object without prop drilling,
 * and the draft survives navigation.
 *
 * Invariants:
 * - `workout` is `null` when no session exists. There is no explicit "start"
 *   gate: *adding content* creates the session, so a user who logs a set or an
 *   exercise gets a draft stamped with a real `startedAt` without ever pressing
 *   a start button. `start()` remains public for the screens that open the
 *   logger deliberately.
 * - A draft with no exercise block is not a session in progress. `hasContent`
 *   reports that distinction and `discardIfEmpty` is what lets the workout
 *   screen leave an untouched draft behind without losing real work.
 * - Every mutation replaces the `workout` object, so React's reference
 *   comparison is exact; untouched branches (e.g. `restTimer`) keep their
 *   identity so effects keyed on them do not re-run.
 * - Set numbers are derived at render time (`index + 1`), never stored, so
 *   reordering or deleting sets can never leave gaps.
 * - Nothing here touches the clock except `ensureStarted`/`start`,
 *   `toggleSetDone` and `finish`; everything else is deterministic.
 */

import { AppState } from 'react-native';

import { draftRepository, sessionRepository, personalRecordRepository } from '@/data/repositories';
import type { WorkoutPlan } from '@/domain/workoutTemplates';
import type {
  ActiveWorkout,
  DraftExercise,
  DraftSet,
  ExerciseSet,
  FinishWorkoutResult,
  PersonalRecord,
  StartWorkoutOptions,
  WorkoutSession,
} from '@/domain/types';
import { toISODate } from '@/lib/dates';
import { createId } from '@/lib/id';
import { getSettingsSnapshot } from '@/features/settings/useSettings';
import { bumpDataVersion } from '@/features/internal/dataVersion';
import { createStore, useStore } from '@/features/internal/store';

// Re-exported from the domain types so every existing import site keeps working.
export type {
  ActiveWorkout,
  DraftExercise,
  DraftSet,
  FinishWorkoutResult,
  RestTimer,
  StartWorkoutOptions,
} from '@/domain/types';

/** Reps used for the very first set of an exercise. */
const DEFAULT_REPS = 8;

/** Weight (kg) used for the very first set of an exercise. */
const DEFAULT_WEIGHT_KG = 20;

/** Fallback rest duration when settings have not loaded yet. */
const FALLBACK_REST_SECONDS = 90;

/** Debounce window for draft writes, short enough to survive a crash. */
const DRAFT_WRITE_DELAY_MS = 400;

/** Public shape of the hook. */
export interface ActiveWorkoutStore {
  workout: ActiveWorkout | null;
  /** True when a draft holds at least one exercise block (an empty draft is not "in progress"). */
  hasContent: boolean;
  start(options?: StartWorkoutOptions): void;
  discard(): void;
  /** Discards the draft if it holds no exercise at all. No-op for a real session. */
  discardIfEmpty(): void;
  addExercise(exerciseId: string): void;
  removeExercise(exerciseId: string): void;
  addSet(exerciseId: string): void;
  updateSet(exerciseId: string, setId: string, patch: Partial<Omit<DraftSet, 'id'>>): void;
  removeSet(exerciseId: string, setId: string): void;
  duplicateSet(exerciseId: string, setId: string): void;
  /** Returns the new `isDone`; starts the rest timer when marking it done. */
  toggleSetDone(exerciseId: string, setId: string): boolean;
  startRest(durationSeconds: number, exerciseId?: string): void;
  stopRest(): void;
  /** Pushes the running timer further out by `seconds`. No-op when idle. */
  extendRest(seconds: number): void;
  setTitle(title: string): void;
  /** Populates the draft from a curated template or repeated session. */
  loadPlan(plan: WorkoutPlan): void;
  setNotes(notes: string): void;
  setBodyWeight(kg: number | undefined): void;
  finish(): Promise<FinishWorkoutResult | null>;
}

const store = createStore<ActiveWorkout | null>(null);

/**
 * Persistence of the live draft.
 *
 * The draft used to be memory-only, so an app kill (or a crash) mid-workout
 * silently threw the session away. Every mutation now schedules a debounced
 * write; the debounce keeps typing in the notes field from issuing one storage
 * write per character. Writes are chained so a scheduled save can never land
 * after a clear, and failures are logged rather than thrown — persistence must
 * never block logging a set.
 *
 * `initActiveWorkout()` restores the draft at startup and flushes pending writes
 * when the app goes to the background, because iOS can suspend a timer before
 * it fires.
 */
let draftTimer: ReturnType<typeof setTimeout> | null = null;

/** Tail of the persistence chain, so saves and clears never interleave. */
let draftWrites: Promise<void> = Promise.resolve();

/** Registers the app-state listener installed by {@link initActiveWorkout}. */
let appStateSubscription: { remove(): void } | null = null;

/** Appends a persistence task to the chain, logging failures instead of throwing. */
function enqueueDraftWrite(task: () => Promise<void>): void {
  draftWrites = draftWrites.then(task).catch((error: unknown) => {
    console.warn('[IronLog] Failed to persist the active workout draft.', error);
  });
}

/** Drops a pending debounced write, if any. */
function cancelScheduledDraftWrite(): void {
  if (draftTimer === null) return;
  clearTimeout(draftTimer);
  draftTimer = null;
}

/** Writes the current draft now, cancelling the debounce. Safe when idle. */
export async function flushActiveWorkoutPersistence(): Promise<void> {
  if (draftTimer !== null) {
    cancelScheduledDraftWrite();
    const current = store.get();
    if (current !== null) {
      enqueueDraftWrite(() => draftRepository.save(current));
    }
  }
  await draftWrites;
}

/**
 * Replaces the draft and persists it.
 *
 * `null` clears the stored copy immediately: finishing or discarding a workout
 * must not race a debounced write that would resurrect it.
 */
function commit(next: ActiveWorkout | null): void {
  store.set(next);

  if (next === null) {
    cancelScheduledDraftWrite();
    enqueueDraftWrite(draftRepository.clear);
    return;
  }

  cancelScheduledDraftWrite();
  draftTimer = setTimeout(() => {
    draftTimer = null;
    // Re-read the store: the draft may have been finished/discarded since the
    // write was scheduled, and a stale snapshot must not be written back.
    const current = store.get();
    if (current === null) return;
    enqueueDraftWrite(() => draftRepository.save(current));
  }, DRAFT_WRITE_DELAY_MS);
}

/**
 * Restores the persisted draft and installs the background flush.
 *
 * Call once at app start, from `AppBootstrap`. Restoring sets the store
 * directly (not through {@link commit}) so re-hydrating does not immediately
 * schedule a redundant write. A draft created while the read was in flight is
 * never overwritten.
 */
export async function initActiveWorkout(): Promise<void> {
  if (appStateSubscription === null) {
    appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        void flushActiveWorkoutPersistence();
      }
    });
  }

  try {
    const restored = await draftRepository.load();
    if (restored !== null && store.get() === null) {
      store.set(restored);
    }
  } catch (error: unknown) {
    console.warn('[IronLog] Failed to restore the active workout draft.', error);
  }
}

/** Coerces a number to a finite, non-negative integer. */
function safeInt(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  const rounded = Math.round(value);
  return rounded < 0 ? 0 : rounded;
}

/** Current rest duration from settings, falling back to 90 seconds. */
function defaultRestSeconds(): number {
  const configured = getSettingsSnapshot().defaultRestSeconds;
  return Number.isFinite(configured) && configured > 0
    ? Math.round(configured)
    : FALLBACK_REST_SECONDS;
}

/**
 * Applies `updater` to the current workout, ignoring the call when idle.
 *
 * Reserved for the actions that *change* an existing session. The actions that
 * *add* content (`addExercise`, `addSet`) must not go through here: they use
 * {@link ensureStarted} instead, because creating the session is exactly what
 * logging is allowed to do.
 */
function mutate(updater: (workout: ActiveWorkout) => ActiveWorkout): void {
  const current = store.get();
  if (!current) return;
  commit(updater(current));
}

/** Maps the exercise block identified by `exerciseId`, leaving others intact. */
function mapExercise(
  workout: ActiveWorkout,
  exerciseId: string,
  updater: (exercise: DraftExercise) => DraftExercise,
): ActiveWorkout {
  let changed = false;
  const exercises = workout.exercises.map((exercise) => {
    if (exercise.exerciseId !== exerciseId) return exercise;
    const next = updater(exercise);
    if (next !== exercise) changed = true;
    return next;
  });
  return changed ? { ...workout, exercises } : workout;
}

/** Derives the next set's starting values from the previous set of the block. */
function seedFrom(previous: DraftSet | undefined): { reps: number; weightKg: number } {
  if (!previous) return { reps: DEFAULT_REPS, weightKg: DEFAULT_WEIGHT_KG };
  return { reps: previous.reps, weightKg: previous.weightKg };
}

/** True when the workout holds at least one set in any block. */
function hasAnySet(workout: ActiveWorkout): boolean {
  return workout.exercises.some((exercise) => exercise.sets.length > 0);
}

/**
 * True for `null` and for a draft with zero exercises.
 *
 * An exercise *block* is what makes a draft real work: a block with no sets yet
 * still records that the user picked the movement, while the empty draft that
 * merely exists because the screen opened is throwaway.
 */
export function isDraftEmpty(workout: ActiveWorkout | null): boolean {
  return workout === null || workout.exercises.length === 0;
}

/** Creates a brand-new draft, stamped with the current time. */
function createDraft(options?: StartWorkoutOptions): ActiveWorkout {
  return {
    id: createId(),
    // The timestamp the user asked for: the session started when the first
    // thing was logged (or when the logger was opened), not when it was saved.
    startedAt: new Date().toISOString(),
    exercises: [],
    restTimer: null,
    ...(options?.title === undefined ? {} : { title: options.title }),
    ...(options?.bodyWeightKg === undefined ? {} : { bodyWeightKg: options.bodyWeightKg }),
  };
}

/**
 * Returns the live draft, creating one first when the store is idle.
 *
 * This is the whole "no start button" mechanism: adding content calls this, so
 * logging a set or an exercise transparently begins the session with a real
 * `startedAt`. An existing draft is returned untouched, so the call is also
 * safe on a session that is already running.
 */
function ensureStarted(options?: StartWorkoutOptions): ActiveWorkout {
  const current = store.get();
  if (current) return current;
  const workout = createDraft(options);
  commit(workout);
  return workout;
}

/** Adds an empty exercise block unless the workout already holds that exercise. */
function withExerciseBlock(workout: ActiveWorkout, exerciseId: string): ActiveWorkout {
  // One block per exercise keeps `addSet`/`removeExercise` unambiguous.
  if (workout.exercises.some((exercise) => exercise.exerciseId === exerciseId)) {
    return workout;
  }
  return {
    ...workout,
    exercises: [...workout.exercises, { exerciseId, sets: [] }],
  };
}

/**
 * Flattens the draft into persisted sets: empty exercise blocks are dropped and
 * `setNumber` is filled from the final order, per exercise.
 */
function toPersistedSets(workout: ActiveWorkout): ExerciseSet[] {
  const sets: ExerciseSet[] = [];
  for (const exercise of workout.exercises) {
    if (exercise.sets.length === 0) continue;
    exercise.sets.forEach((draft, index) => {
      sets.push({
        id: draft.id,
        exerciseId: exercise.exerciseId,
        setNumber: index + 1,
        reps: draft.reps,
        weightKg: draft.weightKg,
        ...(draft.rpe === undefined ? {} : { rpe: draft.rpe }),
        isWarmup: draft.isWarmup,
        // Every set is persisted with its completion flag; the calc layer
        // ignores sets that were never completed.
        isDone: draft.isDone,
        ...(draft.restSeconds === undefined ? {} : { restSeconds: draft.restSeconds }),
        ...(draft.completedAt === undefined ? {} : { completedAt: draft.completedAt }),
      });
    });
  }
  return sets;
}

/** Builds the persistable session from the draft, stamped with `finishedAt`. */
function buildSession(workout: ActiveWorkout, now: Date): WorkoutSession {
  const startedMs = new Date(workout.startedAt).getTime();
  const elapsedSeconds = Number.isFinite(startedMs)
    ? Math.max(0, Math.round((now.getTime() - startedMs) / 1000))
    : 0;

  return {
    id: workout.id,
    // The session belongs to the day it started, so workouts crossing midnight
    // stay grouped with the day the user trained.
    date: toISODate(new Date(Number.isFinite(startedMs) ? startedMs : now.getTime())),
    startedAt: workout.startedAt,
    finishedAt: now.toISOString(),
    durationSeconds: elapsedSeconds,
    sets: toPersistedSets(workout),
    ...(workout.title === undefined || workout.title.trim() === ''
      ? {}
      : { title: workout.title.trim() }),
    ...(workout.notes === undefined || workout.notes.trim() === ''
      ? {}
      : { notes: workout.notes.trim() }),
    ...(workout.bodyWeightKg === undefined ? {} : { bodyWeightKg: workout.bodyWeightKg }),
  };
}

/**
 * Stable action set. Defined once at module scope so consuming components can
 * put these functions in dependency arrays without re-running effects.
 *
 * Which actions may create a session is deliberate:
 * - `addExercise` and `addSet` auto-start, because logging something *is* how a
 *   session begins now. Making the user press a start button first was the gate
 *   this store was rewritten to remove.
 * - Everything else (`removeExercise`, `removeSet`, `duplicateSet`, `updateSet`,
 *   `toggleSetDone`, the rest-timer actions and the metadata setters) keeps the
 *   no-op-when-idle behaviour: you cannot mutate a session that does not exist,
 *   and a stray `removeSet` from a stale list must never resurrect one. Only
 *   *adding content* creates the session; editing nothing is not a session.
 */
const actions: Omit<ActiveWorkoutStore, 'workout' | 'hasContent'> = {
  start(options) {
    // `start()` always yields a brand-new draft — the deliberate-entry screens
    // (exercise detail, muscle detail, session detail) rely on it replacing
    // whatever was there — so the current draft is dropped first and creation
    // itself goes through the one factory `ensureStarted` also uses.
    commit(null);
    ensureStarted(options);
  },

  discard() {
    commit(null);
  },

  discardIfEmpty() {
    const current = store.get();
    if (!current) return;
    // Exercises, not sets: a block with no sets yet is a session the user has
    // begun (they picked a movement) and must survive leaving the screen.
    if (current.exercises.length > 0) return;
    commit(null);
  },

  addExercise(exerciseId) {
    // Creates the session when the store is idle: adding an exercise from the
    // picker with no workout running used to be dropped on the floor.
    const base = ensureStarted();
    const stamped =
      base.exercises.length === 0
        ? { ...base, startedAt: new Date().toISOString() }
        : base;
    commit(withExerciseBlock(stamped, exerciseId));
  },

  removeExercise(exerciseId) {
    mutate((workout) => {
      const exercises = workout.exercises.filter(
        (exercise) => exercise.exerciseId !== exerciseId,
      );
      if (exercises.length === workout.exercises.length) return workout;
      return { ...workout, exercises };
    });
  },

  addSet(exerciseId) {
    // Auto-starts the session, and also creates the exercise block when the
    // draft does not hold it yet. That second half is a latent bug fix: before
    // this change an `addSet` for an unknown exercise silently mutated nothing,
    // so a set logged from a stale screen simply vanished.
    const started = withExerciseBlock(ensureStarted(), exerciseId);
    commit(
      mapExercise(started, exerciseId, (exercise) => {
        const previous = exercise.sets[exercise.sets.length - 1];
        const seed = seedFrom(previous);
        const draft: DraftSet = {
          id: createId(),
          reps: seed.reps,
          weightKg: seed.weightKg,
          isWarmup: false,
          isDone: false,
        };
        return { ...exercise, sets: [...exercise.sets, draft] };
      }),
    );
  },

  updateSet(exerciseId, setId, patch) {
    const workout = store.get();
    if (!workout) return;

    const block = workout.exercises.find((entry) => entry.exerciseId === exerciseId);
    const previous = block?.sets.find((set) => set.id === setId);
    if (!block || !previous) return;

    const merged: DraftSet = { ...previous, ...patch, id: previous.id };
    merged.reps = safeInt(merged.reps, previous.reps);
    merged.weightKg = Number.isFinite(merged.weightKg)
      ? Math.max(0, merged.weightKg)
      : previous.weightKg;

    // Keep `completedAt` consistent with `isDone` however it was set.
    if (!merged.isDone) {
      delete merged.completedAt;
    } else if (patch.isDone === true && previous.completedAt === undefined) {
      merged.completedAt = new Date().toISOString();
    }

    // Ticking a set done through a patch behaves like `toggleSetDone`.
    const startsRest = patch.isDone === true && !previous.isDone && !merged.isWarmup;
    const restSeconds = startsRest ? defaultRestSeconds() : 0;
    if (startsRest) merged.restSeconds = restSeconds;

    mutate((current) => {
      const withSet = mapExercise(current, exerciseId, (exercise) => {
        const sets = exercise.sets.map((set) => (set.id === setId ? merged : set));
        return { ...exercise, sets };
      });
      if (!startsRest || restSeconds <= 0) return withSet;

      const startedAt = Date.now();
      return {
        ...withSet,
        restTimer: {
          endsAt: startedAt + restSeconds * 1000,
          durationSeconds: restSeconds,
          exerciseId,
        },
      };
    });
  },

  removeSet(exerciseId, setId) {
    mutate((workout) =>
      mapExercise(workout, exerciseId, (exercise) => {
        const sets = exercise.sets.filter((set) => set.id !== setId);
        if (sets.length === exercise.sets.length) return exercise;
        return { ...exercise, sets };
      }),
    );
  },

  duplicateSet(exerciseId, setId) {
    mutate((workout) =>
      mapExercise(workout, exerciseId, (exercise) => {
        const index = exercise.sets.findIndex((set) => set.id === setId);
        if (index === -1) return exercise;
        const source = exercise.sets[index];
        // A duplicate is a set the user is about to perform, so it always
        // starts as not done and copies only the planned values.
        const copy: DraftSet = {
          id: createId(),
          reps: source.reps,
          weightKg: source.weightKg,
          ...(source.rpe === undefined ? {} : { rpe: source.rpe }),
          isWarmup: source.isWarmup,
          isDone: false,
          ...(source.restSeconds === undefined ? {} : { restSeconds: source.restSeconds }),
        };
        const sets = [...exercise.sets];
        sets.splice(index + 1, 0, copy);
        return { ...exercise, sets };
      }),
    );
  },

  toggleSetDone(exerciseId, setId) {
    const workout = store.get();
    if (!workout) return false;

    const exercise = workout.exercises.find((entry) => entry.exerciseId === exerciseId);
    const target = exercise?.sets.find((set) => set.id === setId);
    if (!exercise || !target) return false;

    const nextDone = !target.isDone;
    const restStarted = nextDone && !target.isWarmup;
    const restSeconds = restStarted ? defaultRestSeconds() : 0;

    mutate((current) =>
      mapExercise(current, exerciseId, (entry) => {
        const sets = entry.sets.map((set) => {
          if (set.id !== setId) return set;
          const updated: DraftSet = { ...set, isDone: nextDone };
          if (nextDone) {
            updated.completedAt = new Date().toISOString();
            if (restStarted) updated.restSeconds = restSeconds;
          } else {
            delete updated.completedAt;
          }
          return updated;
        });
        return { ...entry, sets };
      }),
    );

    if (restStarted && restSeconds > 0) {
      // Reading the store again keeps the timer write separate from the set
      // write, so both updates land on the freshest workout object.
      const started = Date.now();
      mutate((current) => ({
        ...current,
        restTimer: {
          endsAt: started + restSeconds * 1000,
          durationSeconds: restSeconds,
          exerciseId,
        },
      }));
    }

    return nextDone;
  },

  startRest(durationSeconds, exerciseId) {
    const seconds = safeInt(durationSeconds, FALLBACK_REST_SECONDS);
    if (seconds <= 0) return;
    const startedAt = Date.now();
    mutate((workout) => ({
      ...workout,
      restTimer: {
        endsAt: startedAt + seconds * 1000,
        durationSeconds: seconds,
        ...(exerciseId === undefined ? {} : { exerciseId }),
      },
    }));
  },

  stopRest() {
    mutate((workout) => (workout.restTimer === null ? workout : { ...workout, restTimer: null }));
  },

  extendRest(seconds) {
    const delta = safeInt(seconds, 0);
    if (delta === 0) return;
    mutate((workout) => {
      if (!workout.restTimer) return workout;
      const now = Date.now();
      const nextEndsAt = workout.restTimer.endsAt + delta * 1000;
      if (nextEndsAt <= now) {
        return { ...workout, restTimer: null };
      }
      const nextRemaining = Math.ceil((nextEndsAt - now) / 1000);
      return {
        ...workout,
        restTimer: {
          ...workout.restTimer,
          endsAt: nextEndsAt,
          durationSeconds:
            delta > 0
              ? workout.restTimer.durationSeconds + delta
              : Math.max(workout.restTimer.durationSeconds, nextRemaining),
        },
      };
    });
  },

  setTitle(title) {
    mutate((workout) => ({ ...workout, title }));
  },

  loadPlan(plan) {
    if (plan.exercises.length === 0) return;
    ensureStarted({ title: plan.title });
    const draftExercises: DraftExercise[] = plan.exercises.map((block) => ({
      exerciseId: block.exerciseId,
      sets: block.sets.map((s) => ({
        id: createId(),
        reps: s.reps,
        weightKg: s.weightKg,
        isWarmup: s.isWarmup,
        isDone: false,
      })),
    }));
    mutate((workout) => ({
      ...workout,
      startedAt: workout.exercises.length === 0 ? new Date().toISOString() : workout.startedAt,
      title: plan.title,
      exercises: draftExercises,
    }));
  },

  setNotes(notes) {
    mutate((workout) => ({ ...workout, notes }));
  },

  setBodyWeight(kg) {
    mutate((workout) => {
      if (kg === undefined) {
        const next = { ...workout };
        delete next.bodyWeightKg;
        return next;
      }
      return { ...workout, bodyWeightKg: Math.max(0, kg) };
    });
  },

  async finish() {
    const workout = store.get();
    if (!workout) return null;
    // Nothing logged: keep the draft so the user can go back and add a set.
    if (!hasAnySet(workout)) return null;

    const now = new Date();
    const session = buildSession(workout, now);
    const saved = await sessionRepository.save(session);

    let newPRs: PersonalRecord[] = [];
    try {
      newPRs = await personalRecordRepository.recalculateForSession(saved);
    } catch (error: unknown) {
      // The session is already safely stored; a PR failure must not lose it.
      console.warn('[IronLog] Failed to recalculate personal records.', error);
    }

    commit(null);
    bumpDataVersion();
    return { session: saved, newPRs };
  },
};

/**
 * Builds the public facade for one snapshot.
 *
 * Both `useActiveWorkout()` and the test facade go through here so the derived
 * `hasContent` flag can never drift from the draft it describes: it is computed
 * from `workout` on every construction rather than being stored, so it cannot
 * go stale between two writes.
 */
function toStoreSnapshot(workout: ActiveWorkout | null): ActiveWorkoutStore {
  return {
    ...actions,
    workout,
    hasContent: !isDraftEmpty(workout),
  };
}

/**
 * Reads the active workout plus its actions.
 *
 * The action *functions* are module-level constants, so
 * `const { addSet } = useActiveWorkout()` can be put in a dependency array
 * without re-running the effect on every render. Only `workout` and the derived
 * `hasContent` change.
 */
export function useActiveWorkout(): ActiveWorkoutStore {
  const workout = useStore(store);
  return toStoreSnapshot(workout);
}

/** Discards the live draft, clearing its persisted copy. */
export function discardActiveWorkout(): void {
  actions.discard();
}

/** Test-only: clears the draft without persisting. */
export function resetActiveWorkoutForTests(): void {
  cancelScheduledDraftWrite();
  appStateSubscription?.remove();
  appStateSubscription = null;
  store.set(null);
}

/**
 * Test-only: the action set bound to the current snapshot.
 *
 * The actions are pure module functions, so they can be driven without a
 * renderer. Production code must use {@link useActiveWorkout} instead, which
 * subscribes the component to the store.
 */
export function getActiveWorkoutStoreForTests(): ActiveWorkoutStore {
  return toStoreSnapshot(store.get());
}
