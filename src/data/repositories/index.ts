/**
 * Barrel export for the repository layer.
 *
 * Feature code should import from `@/data/repositories` so storage details
 * stay encapsulated behind these repositories.
 */

export { exerciseRepository } from '@/data/repositories/exerciseRepository';
export type { CreateExerciseInput } from '@/data/repositories/exerciseRepository';
export { sessionRepository } from '@/data/repositories/sessionRepository';
export { bodyWeightRepository } from '@/data/repositories/bodyWeightRepository';
export type { BodyWeightPoint } from '@/data/repositories/bodyWeightRepository';
export {
  measurementRepository,
  sanitizeMeasurementEntry,
  sanitizeReadings,
} from '@/data/repositories/measurementRepository';
export type { GirthPoint } from '@/data/repositories/measurementRepository';
export { personalRecordRepository } from '@/data/repositories/personalRecordRepository';
export { settingsRepository } from '@/data/repositories/settingsRepository';
export { backupRepository } from '@/data/repositories/backupRepository';
export type { BackupCollections } from '@/data/repositories/backupRepository';
export {
  draftRepository,
  DRAFT_STORAGE_VERSION,
  parseStoredDraft,
} from '@/data/repositories/draftRepository';
export type { StoredDraft } from '@/data/repositories/draftRepository';
export { SEED_EXERCISES } from '@/data/seed/exercises';
