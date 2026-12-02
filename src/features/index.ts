/**
 * Public surface of the IronLog feature layer.
 *
 * Screens import from here (`@/features`) rather than reaching into individual
 * feature folders, so internal helpers such as the store plumbing in
 * `features/internal` stay private and can be refactored freely.
 */

// Settings
export { useSettings, initSettings, getSettingsSnapshot } from '@/features/settings/useSettings';
export type { SettingsStore } from '@/features/settings/useSettings';

// Exercises
export { useExercises, useExercise } from '@/features/exercises/useExercises';
export type {
  CreateExerciseInput,
  ExerciseDetail,
  ExercisesApi,
  UpdateExercisePatch,
} from '@/features/exercises/useExercises';
export { ExerciseFormSheet } from '@/features/exercises/ExerciseFormSheet';
export type { ExerciseFormSheetProps } from '@/features/exercises/ExerciseFormSheet';

// Active workout
export { initActiveWorkout, useActiveWorkout } from '@/features/workout/activeWorkoutStore';
export type {
  ActiveWorkout,
  ActiveWorkoutStore,
  DraftExercise,
  DraftSet,
  FinishWorkoutResult,
  RestTimer,
} from '@/features/workout/activeWorkoutStore';
export { useRestTimer } from '@/features/workout/useRestTimer';
export type { RestTimerState } from '@/features/workout/useRestTimer';
export { useWorkoutSummary } from '@/features/workout/useWorkoutSummary';
export type { WorkoutSummary } from '@/features/workout/useWorkoutSummary';

// History
export { useHistory } from '@/features/history/useHistory';
export type { HistoryApi } from '@/features/history/useHistory';

// Statistics
export { useStats } from '@/features/stats/useStats';
export type { StatsApi } from '@/features/stats/useStats';

// Body weight
export { useBodyWeight } from '@/features/bodyweight/useBodyWeight';
export type { BodyWeightApi, BodyWeightRange } from '@/features/bodyweight/useBodyWeight';

// Body map (muscle status)
export {
  computeAndCacheMuscleStatus,
  emptyMuscleStatusSnapshot,
  useMuscleStatus,
} from '@/features/body/useMuscleStatus';
export type { MuscleStatusApi } from '@/features/body/useMuscleStatus';

// Developer export
export { PROJECT_META } from '@/features/export/projectMeta';
export type {
  ChangelogEntry,
  EntityField,
  EntityModel,
  FeatureStatus,
  ProjectMeta,
  RoadmapItem,
} from '@/features/export/projectMeta';
export {
  buildDeveloperExportDocument,
  copyExportToClipboard,
  shareExport,
  writeExportToCache,
} from '@/features/export/developerExport';
export type { ExportFormat } from '@/features/export/developerExport';
export { useDeveloperExport } from '@/features/export/useDeveloperExport';
export type { DeveloperExportApi } from '@/features/export/useDeveloperExport';

// Backup & restore
export { BackupSheet } from '@/features/backup/BackupSheet';
export type { BackupSheetProps } from '@/features/backup/BackupSheet';
export { useBackup } from '@/features/backup/useBackup';
export type { BackupApi } from '@/features/backup/useBackup';
export { BACKUP_FORMAT, BACKUP_VERSION } from '@/features/backup/backup';
export type {
  BackupCounts,
  BackupData,
  BackupPayload,
  ParsedBackup,
} from '@/features/backup/backup';

// App shell
export { AppBootstrap } from '@/features/app/AppBootstrap';
export type { AppBootstrapProps } from '@/features/app/AppBootstrap';

// Muscle balance
export {
  computeAndCacheMuscleBalance,
  emptyMuscleBalanceReport,
  useMuscleBalance,
} from '@/features/balance/useMuscleBalance';
export type { MuscleBalanceApi } from '@/features/balance/useMuscleBalance';
export { useMeasurements } from '@/features/balance/useMeasurements';
export type { MeasurementsApi } from '@/features/balance/useMeasurements';
