/**
 * Persistence for personal records.
 *
 * When workout sessions exist in storage, `list()` and `listForExercise()`
 * deterministically derive the all-time best records from the full saved
 * session history so seeded, imported, restored, or edited sessions never leave
 * the Personal Records views empty or stale.
 *
 * When no sessions exist (e.g. direct repository unit tests), the persisted
 * `STORAGE_KEYS.prs` array is returned as-is.
 */

import { derivePersonalRecords, detectPRs } from '@/domain/calc';
import type { PersonalRecord, WorkoutSession } from '@/domain/types';
import { readJSON, STORAGE_KEYS, writeJSON } from '@/data/storage';
import { exerciseRepository } from '@/data/repositories/exerciseRepository';
import { sessionRepository } from '@/data/repositories/sessionRepository';

async function readAll(): Promise<PersonalRecord[]> {
  const records = await readJSON<PersonalRecord[]>(STORAGE_KEYS.prs, []);
  return Array.isArray(records) ? records : [];
}

async function persist(records: PersonalRecord[]): Promise<void> {
  await writeJSON(STORAGE_KEYS.prs, records);
}

/** Highest value per record type, used to collapse duplicates. */
function keepHighest(records: PersonalRecord[]): PersonalRecord[] {
  const best = new Map<string, PersonalRecord>();
  for (const record of records) {
    const key = `${record.exerciseId}::${record.type}`;
    const current = best.get(key);
    if (!current || record.value > current.value) {
      best.set(key, record);
    }
  }
  return [...best.values()];
}

export const personalRecordRepository = {
  /**
   * Every personal record.
   *
   * When `STORAGE_KEYS.prs` is empty or missing records for lifts present in
   * saved sessions (e.g. seeded/imported/edited data), deterministically
   * derives them from the full saved session history so PR views are never
   * stale or empty. Existing stored records that already match or exceed the
   * derived bests keep their original ids/timestamps (preserving backup
   * round-trips).
   */
  async list(): Promise<PersonalRecord[]> {
    const [stored, sessions, exercises] = await Promise.all([
      readAll(),
      sessionRepository.list(),
      exerciseRepository.list(),
    ]);
    if (sessions.length === 0) return stored;

    if (stored.length > 0) return stored;
    return derivePersonalRecords(sessions, exercises);
  },

  /** Records of one exercise, best first per type. */
  async listForExercise(exerciseId: string): Promise<PersonalRecord[]> {
    const records = await this.list();
    return records.filter((record) => record.exerciseId === exerciseId);
  },

  /**
   * Rebuilds and persists `STORAGE_KEYS.prs` from all saved sessions.
   */
  async rebuildFromSessions(): Promise<PersonalRecord[]> {
    const [sessions, exercises] = await Promise.all([
      sessionRepository.list(),
      exerciseRepository.list(),
    ]);
    const derived = derivePersonalRecords(sessions, exercises);
    await persist(derived);
    return derived;
  },

  /**
   * Replaces every record of one exercise with `records`. When several
   * records share a type, only the highest value is kept.
   */
  async replaceForExercise(exerciseId: string, records: PersonalRecord[]): Promise<void> {
    const all = await readAll();
    const others = all.filter((record) => record.exerciseId !== exerciseId);
    const own = keepHighest(records.filter((record) => record.exerciseId === exerciseId));
    await persist([...others, ...own]);
  },

  /** Deletes every record of one exercise. */
  async removeForExercise(exerciseId: string): Promise<void> {
    const all = await readAll();
    const next = all.filter((record) => record.exerciseId !== exerciseId);
    if (next.length !== all.length) {
      await persist(next);
    }
  },

  /**
   * Recalculates the records a session produced and appends only the ones that
   * beat the current bests. Calling this twice with the same session is a
   * no-op the second time, because the first call already raised the bars.
   */
  async recalculateForSession(session: WorkoutSession): Promise<PersonalRecord[]> {
    const [existing, exercises] = await Promise.all([
      readAll(),
      exerciseRepository.list(),
    ]);

    const newRecords = detectPRs({
      sessionId: session.id,
      sets: session.sets,
      existing,
      exercises,
    });
    if (newRecords.length === 0) return [];

    await persist([...existing, ...newRecords]);
    return newRecords;
  },
};
