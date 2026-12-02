/**
 * Persistence for the exercise library.
 *
 * Exercises are stored as a flat array under one key. Seeding is guarded both
 * by the exercise list being empty and by a `{ seeded: true }` flag in the
 * `meta` key, so `ensureSeeded()` is idempotent even across app restarts.
 */

import type { Exercise } from '@/domain/types';
import { createId } from '@/lib/id';
import { readJSON, STORAGE_KEYS, writeJSON } from '@/data/storage';
import { SEED_EXERCISES } from '@/data/seed/exercises';
import { removeExerciseCascade } from '@/data/repositories/internal/cascade';

/** Shape stored under the `meta` key. */
interface MetaState {
  seeded?: boolean;
}

/** Input accepted by {@link exerciseRepository.create}. */
export type CreateExerciseInput = Omit<Exercise, 'id' | 'createdAt'> & {
  id?: string;
  createdAt?: string;
};

/** Case-insensitive alphabetical comparison by name. */
function byName(a: Exercise, b: Exercise): number {
  return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
}

async function readAll(): Promise<Exercise[]> {
  const exercises = await readJSON<Exercise[]>(STORAGE_KEYS.exercises, []);
  return Array.isArray(exercises) ? exercises : [];
}

async function persist(exercises: Exercise[]): Promise<void> {
  await writeJSON(STORAGE_KEYS.exercises, exercises);
}

export const exerciseRepository = {
  /** All exercises, alphabetically sorted by name. */
  async list(): Promise<Exercise[]> {
    const exercises = await readAll();
    return [...exercises].sort(byName);
  },

  /** Looks up a single exercise by id. */
  async getById(id: string): Promise<Exercise | undefined> {
    const exercises = await readAll();
    return exercises.find((exercise) => exercise.id === id);
  },

  /** Creates an exercise. Ids and timestamps can be supplied for imports. */
  async create(input: CreateExerciseInput): Promise<Exercise> {
    const { id, createdAt, ...rest } = input;
    const exercise: Exercise = {
      ...rest,
      id: id ?? createId(),
      createdAt: createdAt ?? new Date().toISOString(),
    };
    const exercises = await readAll();
    await persist([...exercises, exercise]);
    return exercise;
  },

  /** Applies a partial update. Returns `undefined` when the id is unknown. */
  async update(
    id: string,
    patch: Partial<Omit<Exercise, 'id' | 'createdAt'>>,
  ): Promise<Exercise | undefined> {
    const exercises = await readAll();
    const index = exercises.findIndex((exercise) => exercise.id === id);
    if (index === -1) return undefined;
    const updated: Exercise = { ...exercises[index], ...patch, id, createdAt: exercises[index].createdAt };
    const next = [...exercises];
    next[index] = updated;
    await persist(next);
    return updated;
  },

  /**
   * Deletes an exercise and cascades to its sets in every session and to all
   * of its personal records, so no orphaned data remains.
   */
  async remove(id: string): Promise<void> {
    const exercises = await readAll();
    const next = exercises.filter((exercise) => exercise.id !== id);
    if (next.length !== exercises.length) {
      await persist(next);
    }
    await removeExerciseCascade(id);
  },

  /**
   * Seeds the built-in library exactly once: only when the seeded flag is not
   * set and the stored list is empty. Returns the resulting list.
   */
  async ensureSeeded(): Promise<Exercise[]> {
    const meta = await readJSON<MetaState>(STORAGE_KEYS.meta, {});
    const exercises = await readAll();

    if (exercises.length > 0) {
      // Data exists but the flag might be missing (e.g. restored backup).
      if (!meta.seeded) {
        await writeJSON<MetaState>(STORAGE_KEYS.meta, { ...meta, seeded: true });
      }
      return [...exercises].sort(byName);
    }
    if (meta.seeded) {
      // Explicitly seeded before and the user deleted every exercise.
      return [];
    }

    const createdAt = new Date().toISOString();
    const seeded: Exercise[] = SEED_EXERCISES.map((seed) => ({
      ...seed,
      id: createId(),
      isCustom: false,
      createdAt,
    }));
    await persist(seeded);
    await writeJSON<MetaState>(STORAGE_KEYS.meta, { ...meta, seeded: true });
    return [...seeded].sort(byName);
  },

  /** Case-insensitive substring search over exercise names. */
  async search(query: string): Promise<Exercise[]> {
    const term = query.trim().toLowerCase();
    const exercises = await readAll();
    const matches = term.length === 0
      ? exercises
      : exercises.filter((exercise) => exercise.name.toLowerCase().includes(term));
    return [...matches].sort(byName);
  },
};
