/**
 * Persistence of the in-progress workout draft.
 *
 * The live draft is the only state a user creates continuously, and it used to
 * live in memory only: an app kill or a crash mid-session threw the whole
 * workout away. This repository stores one validated snapshot under its own key
 * so finished history is never touched by draft writes.
 *
 * Everything read back is sanitized field by field. A draft is user-generated
 * local state, not a trusted input: a truncated or hand-edited payload must
 * degrade to "no draft" (or to the rows that are still valid) instead of
 * crashing the workout screen.
 *
 * The store owns the write policy (debounce, background flush); this module only
 * knows how a draft is shaped on disk. Keeping the storage access here rather
 * than in the feature layer is what lets every other module honour the rule that
 * only `src/data/` talks to `storage.ts`.
 */

import { readJSON, removeKey, STORAGE_KEYS, writeJSON } from '@/data/storage';
import type {
  ActiveWorkout,
  DraftExercise,
  DraftSet,
  RestTimer,
} from '@/domain/types';

/** Schema version of the stored draft. Bump when the shape changes. */
export const DRAFT_STORAGE_VERSION = 1;

/** Envelope stored under {@link STORAGE_KEYS.activeWorkout}. */
export interface StoredDraft {
  version: number;
  savedAt: string;
  workout: ActiveWorkout;
}

/** Narrowing helper for `unknown` objects. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Returns a non-empty string, or `undefined`. */
function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/** Returns a finite number, or `undefined`. */
function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** Returns a non-negative integer, or `undefined`. */
function nonNegativeInt(value: unknown): number | undefined {
  const parsed = finiteNumber(value);
  if (parsed === undefined) return undefined;
  return Math.max(0, Math.round(parsed));
}

/** Clamps an optional RPE to the 1..10 scale the UI offers. */
function sanitizeRpe(value: unknown): number | undefined {
  const parsed = finiteNumber(value);
  if (parsed === undefined) return undefined;
  return Math.min(10, Math.max(1, Math.round(parsed)));
}

/** Validates one set, dropping anything unreadable. */
function sanitizeSet(value: unknown): DraftSet | undefined {
  if (!isRecord(value)) return undefined;

  const id = nonEmptyString(value.id);
  const reps = nonNegativeInt(value.reps);
  const weightKg = finiteNumber(value.weightKg);
  if (id === undefined || reps === undefined || weightKg === undefined || weightKg < 0) {
    return undefined;
  }

  const rpe = sanitizeRpe(value.rpe);
  const restSeconds = nonNegativeInt(value.restSeconds);
  const completedAt = nonEmptyString(value.completedAt);

  return {
    id,
    reps,
    weightKg,
    ...(rpe === undefined ? {} : { rpe }),
    // Missing flags mean "planned set", which is the safe default.
    isWarmup: value.isWarmup === true,
    isDone: value.isDone === true,
    ...(restSeconds === undefined ? {} : { restSeconds }),
    ...(completedAt === undefined ? {} : { completedAt }),
  };
}

/** Validates one exercise block, dropping unreadable sets but not the block. */
function sanitizeExercise(value: unknown): DraftExercise | undefined {
  if (!isRecord(value)) return undefined;

  const exerciseId = nonEmptyString(value.exerciseId);
  if (exerciseId === undefined) return undefined;

  const sets = Array.isArray(value.sets)
    ? value.sets
        .map((set) => sanitizeSet(set))
        .filter((set): set is DraftSet => set !== undefined)
    : [];
  const notes = nonEmptyString(value.notes);

  return {
    exerciseId,
    sets,
    ...(notes === undefined ? {} : { notes }),
  };
}

/** Validates the rest timer, expiring it when its end is in the past. */
function sanitizeRestTimer(value: unknown, now: number): RestTimer | null {
  if (!isRecord(value)) return null;

  const endsAt = finiteNumber(value.endsAt);
  const durationSeconds = finiteNumber(value.durationSeconds);
  if (endsAt === undefined || durationSeconds === undefined || durationSeconds <= 0) {
    return null;
  }

  // A timer restored after its end is over: keeping it would leave the workout
  // screen with an invisible "expired but active" timer. Dropping it is exact.
  if (endsAt <= now) return null;

  const exerciseId = nonEmptyString(value.exerciseId);
  return {
    endsAt,
    durationSeconds,
    ...(exerciseId === undefined ? {} : { exerciseId }),
  };
}

/**
 * Parses and sanitizes a stored envelope.
 *
 * Returns `null` when the envelope itself is unusable (unknown version, missing
 * id/start timestamp). Individual exercise blocks and sets are filtered, so one
 * corrupt set does not cost the whole workout.
 */
export function parseStoredDraft(value: unknown, now: number = Date.now()): ActiveWorkout | null {
  if (!isRecord(value)) return null;

  const version = finiteNumber(value.version);
  if (version === undefined || version < 1 || version > DRAFT_STORAGE_VERSION) return null;

  const workout = value.workout;
  if (!isRecord(workout)) return null;

  const id = nonEmptyString(workout.id);
  const startedAt = nonEmptyString(workout.startedAt);
  if (id === undefined || startedAt === undefined) return null;
  if (!Number.isFinite(Date.parse(startedAt))) return null;

  const exercises = Array.isArray(workout.exercises)
    ? workout.exercises
        .map((exercise) => sanitizeExercise(exercise))
        .filter((exercise): exercise is DraftExercise => exercise !== undefined)
    : [];
  const title = nonEmptyString(workout.title);
  const notes = nonEmptyString(workout.notes);
  const bodyWeightKg = finiteNumber(workout.bodyWeightKg);

  return {
    id,
    startedAt,
    exercises,
    restTimer: sanitizeRestTimer(workout.restTimer, now),
    ...(title === undefined ? {} : { title }),
    ...(notes === undefined ? {} : { notes }),
    ...(bodyWeightKg === undefined || bodyWeightKg <= 0 ? {} : { bodyWeightKg }),
  };
}

/** Persists one draft snapshot together with its schema version. */
async function save(
  workout: ActiveWorkout,
  savedAt: string = new Date().toISOString(),
): Promise<void> {
  const envelope: StoredDraft = {
    version: DRAFT_STORAGE_VERSION,
    savedAt,
    workout,
  };
  await writeJSON(STORAGE_KEYS.activeWorkout, envelope);
}

/**
 * Reads the stored draft, or `null` when none exists.
 *
 * An unreadable payload is removed so the app does not keep restarting into the
 * same bad state. Sanitization covers the realistic corruption cases, so this
 * path only runs for an envelope that is not even an object.
 */
async function load(now: number = Date.now()): Promise<ActiveWorkout | null> {
  const stored = await readJSON<unknown>(STORAGE_KEYS.activeWorkout, null);
  if (stored === null) return null;

  const workout = parseStoredDraft(stored, now);
  if (workout === null) {
    console.warn('[IronLog] Ignoring an unreadable active workout draft.');
    await removeKey(STORAGE_KEYS.activeWorkout);
  }
  return workout;
}

/** Removes the stored draft. Resolves when the key is already absent. */
async function clear(): Promise<void> {
  await removeKey(STORAGE_KEYS.activeWorkout);
}

export const draftRepository = {
  save,
  load,
  clear,
};
