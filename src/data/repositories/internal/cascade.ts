/**
 * Internal referential-cleanup helper.
 *
 * Deleting an exercise must also delete every set of that exercise from every
 * session, plus all of its personal records. Doing that by importing the
 * session and personal-record repositories here would create an import cycle
 * (those repositories import storage, and the PR repository reads exercises),
 * so this helper operates on the same storage keys directly instead.
 *
 * It deliberately uses the shared storage wrapper, so it participates in the
 * same write queue as the repositories.
 */

import type { PersonalRecord, WorkoutSession } from '@/domain/types';
import { readJSON, STORAGE_KEYS, writeJSON } from '@/data/storage';

/**
 * Removes every set belonging to `exerciseId` from all stored sessions.
 * Sessions that end up without sets are kept, because the user may still want
 * the session entry and its notes.
 */
export async function removeExerciseFromSessions(exerciseId: string): Promise<void> {
  const sessions = await readJSON<WorkoutSession[]>(STORAGE_KEYS.sessions, []);
  let changed = false;
  const next = sessions.map((session) => {
    const sets = session.sets.filter((set) => set.exerciseId !== exerciseId);
    if (sets.length === session.sets.length) return session;
    changed = true;
    return { ...session, sets };
  });
  if (changed) {
    await writeJSON(STORAGE_KEYS.sessions, next);
  }
}

/** Removes every personal record belonging to `exerciseId`. */
export async function removeExerciseRecords(exerciseId: string): Promise<void> {
  const records = await readJSON<PersonalRecord[]>(STORAGE_KEYS.prs, []);
  const next = records.filter((record) => record.exerciseId !== exerciseId);
  if (next.length !== records.length) {
    await writeJSON(STORAGE_KEYS.prs, next);
  }
}

/** Runs the full cascade for a deleted exercise. */
export async function removeExerciseCascade(exerciseId: string): Promise<void> {
  await removeExerciseFromSessions(exerciseId);
  await removeExerciseRecords(exerciseId);
}
