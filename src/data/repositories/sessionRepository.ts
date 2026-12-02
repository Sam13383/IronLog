/**
 * Persistence for workout sessions.
 *
 * Sets are embedded inside each session object, so a session is always stored
 * and deleted atomically and no set can be orphaned by a session delete.
 */

import type { ExerciseSet, WorkoutSession } from '@/domain/types';
import { parseISODate, toISODate } from '@/lib/dates';
import { readJSON, STORAGE_KEYS, writeJSON } from '@/data/storage';

/** Normalized `yyyy-mm-dd` key for a session's date. */
function dayKey(session: WorkoutSession): string {
  return toISODate(parseISODate(session.date));
}

/** Sorts newest first, breaking ties on start time. */
function byDateDesc(a: WorkoutSession, b: WorkoutSession): number {
  const left = parseISODate(a.date).getTime();
  const right = parseISODate(b.date).getTime();
  if (left !== right) return right - left;
  return b.startedAt.localeCompare(a.startedAt);
}

async function readAll(): Promise<WorkoutSession[]> {
  const sessions = await readJSON<WorkoutSession[]>(STORAGE_KEYS.sessions, []);
  return Array.isArray(sessions) ? sessions : [];
}

async function persist(sessions: WorkoutSession[]): Promise<void> {
  await writeJSON(STORAGE_KEYS.sessions, sessions);
}

/** True when the session contains at least one set of `exerciseId`. */
function containsExercise(session: WorkoutSession, exerciseId: string): boolean {
  return session.sets.some((set) => set.exerciseId === exerciseId);
}

export const sessionRepository = {
  /** All sessions, newest first. */
  async list(): Promise<WorkoutSession[]> {
    const sessions = await readAll();
    return [...sessions].sort(byDateDesc);
  },

  /** Sessions whose calendar day falls inside `[fromISO, toISO]` inclusive. */
  async listInRange(fromISO: string, toISO: string): Promise<WorkoutSession[]> {
    const from = toISODate(parseISODate(fromISO));
    const to = toISODate(parseISODate(toISO));
    const sessions = await readAll();
    return sessions
      .filter((session) => {
        const key = dayKey(session);
        return key >= from && key <= to;
      })
      .sort(byDateDesc);
  },

  /** Looks up one session by id. */
  async getById(id: string): Promise<WorkoutSession | undefined> {
    const sessions = await readAll();
    return sessions.find((session) => session.id === id);
  },

  /** Upsert by id. Returns the stored session. */
  async save(session: WorkoutSession): Promise<WorkoutSession> {
    const sessions = await readAll();
    const index = sessions.findIndex((existing) => existing.id === session.id);
    const next = index === -1 ? [...sessions, session] : sessions.map((existing, position) =>
      position === index ? session : existing,
    );
    await persist(next);
    return session;
  },

  /** Removes a session and, with it, every embedded set. */
  async remove(id: string): Promise<void> {
    const sessions = await readAll();
    const next = sessions.filter((session) => session.id !== id);
    if (next.length !== sessions.length) {
      await persist(next);
    }
  },

  /** Most recent session that includes at least one set of the exercise. */
  async getLastSessionForExercise(exerciseId: string): Promise<WorkoutSession | undefined> {
    const sessions = await readAll();
    const matches = sessions
      .filter((session) => containsExercise(session, exerciseId))
      .sort(byDateDesc);
    return matches[0];
  },

  /** Session immediately before `session` chronologically, if any. */
  async getPreviousSessionBefore(session: WorkoutSession): Promise<WorkoutSession | undefined> {
    const sessions = await readAll();
    const target = parseISODate(session.date).getTime();
    const earlier = sessions
      .filter((candidate) => {
        if (candidate.id === session.id) return false;
        const candidateTime = parseISODate(candidate.date).getTime();
        if (candidateTime < target) return true;
        if (candidateTime > target) return false;
        // Same day: order by start time, falling back to id for stability.
        if (candidate.startedAt !== session.startedAt) {
          return candidate.startedAt < session.startedAt;
        }
        return candidate.id < session.id;
      })
      .sort(byDateDesc);
    return earlier[0];
  },

  /** Every session containing the exercise, newest first. */
  async listForExercise(exerciseId: string): Promise<WorkoutSession[]> {
    const sessions = await readAll();
    return sessions.filter((session) => containsExercise(session, exerciseId)).sort(byDateDesc);
  },

  /** Groups a set list by exercise id, preserving order within each group. */
  setMap(sessions: WorkoutSession[]): Map<string, ExerciseSet[]> {
    const map = new Map<string, ExerciseSet[]>();
    for (const session of sessions) {
      for (const set of session.sets) {
        const existing = map.get(set.exerciseId);
        if (existing) {
          existing.push(set);
        } else {
          map.set(set.exerciseId, [set]);
        }
      }
    }
    return map;
  },
};
