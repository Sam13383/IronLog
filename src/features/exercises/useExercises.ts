/**
 * Exercise library feature store.
 *
 * The library is read once per app session and shared by every screen through a
 * module-level store, so opening the picker does not re-read storage. Writes
 * bump the shared data version, which refreshes dependent hooks (history, stats,
 * workout summary) without prop drilling.
 */

import { useCallback, useEffect } from 'react';

import type { Equipment, Exercise, MuscleGroup } from '@/domain/types';
import { exerciseRepository } from '@/data/repositories';
import { bumpDataVersion, useDataVersion } from '@/features/internal/dataVersion';
import { createStore, useStore } from '@/features/internal/store';

/** Input accepted by {@link useExercises}`().create`. */
export interface CreateExerciseInput {
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  notes?: string;
}

/** Patch accepted by `update`. */
export type UpdateExercisePatch = Partial<
  Pick<Exercise, 'name' | 'muscleGroup' | 'equipment' | 'notes'>
>;

/** State kept in the module store. */
interface ExercisesState {
  exercises: Exercise[];
  loading: boolean;
  error?: string;
  /** True once a load has completed successfully at least once. */
  loaded: boolean;
}

const store = createStore<ExercisesState>({
  exercises: [],
  loading: false,
  loaded: false,
});

/** In-flight load, shared so concurrent mounts issue a single read. */
let pending: Promise<void> | null = null;

/** Case-insensitive alphabetical comparison by name. */
function byName(a: Exercise, b: Exercise): number {
  return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
}

/**
 * Reads the library into the store. `force` re-reads even when already loaded;
 * without it a completed load is reused.
 */
async function load(force = false): Promise<void> {
  const state = store.get();
  if (!force && state.loaded) return;
  if (pending) {
    await pending;
    return;
  }

  store.set({ ...state, loading: true, error: undefined });

  pending = exerciseRepository
    .list()
    .then((exercises) => {
      store.set({
        exercises: [...exercises].sort(byName),
        loading: false,
        loaded: true,
      });
    })
    .catch((error: unknown) => {
      console.warn('[IronLog] Failed to load exercises.', error);
      store.set({
        ...store.get(),
        loading: false,
        error: 'Could not load your exercise library.',
      });
    })
    .then(() => {
      pending = null;
    });

  await pending;
}

/** Drops the cached library so the next mount re-reads storage. */
export function invalidateExercises(): void {
  store.update((state) => ({ ...state, loaded: false }));
}

/** Hook result shape. */
export interface ExercisesApi {
  exercises: Exercise[];
  loading: boolean;
  error?: string;
  reload(): Promise<void>;
  create(input: CreateExerciseInput): Promise<Exercise>;
  update(id: string, patch: UpdateExercisePatch): Promise<void>;
  remove(id: string): Promise<void>;
  search(query: string): Exercise[];
  byMuscleGroup(group: MuscleGroup | 'all'): Exercise[];
  getById(id: string): Exercise | undefined;
}

/** Reads and mutates the exercise library. */
export function useExercises(): ExercisesApi {
  const state = useStore(store);
  const dataVersion = useDataVersion();

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    // A write elsewhere (e.g. a cascade delete from a session screen) drops the
    // cached list and re-reads it, so every open picker stays in sync.
    if (dataVersion === 0) return;
    invalidateExercises();
    void load();
  }, [dataVersion]);

  // Mutations are stable: they only touch the module store and repositories.
  const create = useCallback(
    async (input: CreateExerciseInput): Promise<Exercise> => {
      const created = await exerciseRepository.create({
        name: input.name.trim(),
        muscleGroup: input.muscleGroup,
        equipment: input.equipment,
        ...(input.notes === undefined || input.notes.trim() === ''
          ? {}
          : { notes: input.notes.trim() }),
        isCustom: true,
      });
      bumpDataVersion();
      await load(true);
      return created;
    },
    [],
  );

  const update = useCallback(async (id: string, patch: UpdateExercisePatch): Promise<void> => {
    await exerciseRepository.update(id, patch);
    bumpDataVersion();
    await load(true);
  }, []);

  const remove = useCallback(async (id: string): Promise<void> => {
    await exerciseRepository.remove(id);
    bumpDataVersion();
    await load(true);
  }, []);

  // Selectors are derived from the current snapshot, so they are memoised on it.
  const search = useCallback(
    (query: string): Exercise[] => {
      const term = query.trim().toLowerCase();
      if (term.length === 0) return state.exercises;
      return state.exercises.filter((exercise) =>
        exercise.name.toLowerCase().includes(term),
      );
    },
    [state.exercises],
  );

  const byMuscleGroup = useCallback(
    (group: MuscleGroup | 'all'): Exercise[] =>
      group === 'all'
        ? state.exercises
        : state.exercises.filter((exercise) => exercise.muscleGroup === group),
    [state.exercises],
  );

  const getById = useCallback(
    (id: string): Exercise | undefined =>
      state.exercises.find((exercise) => exercise.id === id),
    [state.exercises],
  );

  return {
    exercises: state.exercises,
    loading: state.loading,
    error: state.error,
    reload: () => load(true),
    create,
    update,
    remove,
    search,
    byMuscleGroup,
    getById,
  };
}

/** Result shape of {@link useExercise}. */
export interface ExerciseDetail {
  exercise?: Exercise;
  loading: boolean;
}

/**
 * Reads a single exercise from the shared library. `loading` stays true while
 * the library is still being read, and is false once a definitive answer
 * (found or not found) exists.
 */
export function useExercise(exerciseId: string): ExerciseDetail {
  const { exercises, loading } = useExercises();
  const exercise = exercises.find((candidate) => candidate.id === exerciseId);
  if (exercise) return { exercise, loading: false };
  return { loading: loading || exercises.length === 0 };
}

/** Test-only: clears the module store between tests. */
export function resetExercisesStoreForTests(): void {
  pending = null;
  store.set({ exercises: [], loading: false, loaded: false });
}
