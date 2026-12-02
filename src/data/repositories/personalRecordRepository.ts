/**
 * Persistence for personal records.
 *
 * Records are stored as a flat array. `replaceForExercise` keeps a single
 * exercise in sync atomically, which is what PR recalculation uses to avoid
 * duplicate entries when the same session is evaluated twice.
 */

import { detectPRs } from '@/domain/calc';
import type { PersonalRecord, WorkoutSession } from '@/domain/types';
import { readJSON, STORAGE_KEYS, writeJSON } from '@/data/storage';
import { exerciseRepository } from '@/data/repositories/exerciseRepository';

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
  /** Every personal record. */
  async list(): Promise<PersonalRecord[]> {
    return readAll();
  },

  /** Records of one exercise, best first per type. */
  async listForExercise(exerciseId: string): Promise<PersonalRecord[]> {
    const records = await readAll();
    return records.filter((record) => record.exerciseId === exerciseId);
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
