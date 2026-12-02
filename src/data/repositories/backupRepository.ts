/**
 * Bulk read/replace used by backup and restore.
 *
 * Every other repository method is entity-scoped. Restoring a backup is the one
 * operation that has to replace every collection at once, and doing that from
 * the feature layer would mean writing to AsyncStorage outside `src/data` —
 * which the project conventions forbid. Keeping the bulk write here also means
 * the `meta.seeded` flag stays in step with the exercise library.
 */

import type {
  BodyMeasurementEntry,
  BodyWeightEntry,
  Exercise,
  PersonalRecord,
  WorkoutSession,
} from '@/domain/types';
import { STORAGE_KEYS, writeJSON } from '@/data/storage';
import { bodyWeightRepository } from '@/data/repositories/bodyWeightRepository';
import { exerciseRepository } from '@/data/repositories/exerciseRepository';
import { measurementRepository } from '@/data/repositories/measurementRepository';
import { personalRecordRepository } from '@/data/repositories/personalRecordRepository';
import { sessionRepository } from '@/data/repositories/sessionRepository';

/** Every user-owned collection, without settings. */
export interface BackupCollections {
  exercises: Exercise[];
  sessions: WorkoutSession[];
  bodyWeights: BodyWeightEntry[];
  measurements: BodyMeasurementEntry[];
  personalRecords: PersonalRecord[];
}

/** Reads every user-owned collection in parallel. */
async function readAll(): Promise<BackupCollections> {
  const [exercises, sessions, bodyWeights, measurements, personalRecords] = await Promise.all([
    exerciseRepository.list(),
    sessionRepository.list(),
    bodyWeightRepository.list(),
    measurementRepository.list(),
    personalRecordRepository.list(),
  ]);
  return { exercises, sessions, bodyWeights, measurements, personalRecords };
}

/** Replaces every user-owned collection in storage order. */
async function replaceAll(collections: BackupCollections): Promise<void> {
  await writeJSON(STORAGE_KEYS.exercises, collections.exercises);
  await writeJSON(STORAGE_KEYS.sessions, collections.sessions);
  await writeJSON(STORAGE_KEYS.bodyWeights, collections.bodyWeights);
  await writeJSON(STORAGE_KEYS.measurements, collections.measurements);
  await writeJSON(STORAGE_KEYS.prs, collections.personalRecords);
  // Mark the library as seeded even when the restored list is empty: a user who
  // had deleted every movement must not have the seeds come back on next launch.
  await writeJSON(STORAGE_KEYS.meta, { seeded: true });
}

export const backupRepository = {
  readAll,
  replaceAll,
};
