/**
 * Core domain model for IronLog.
 *
 * These types are the single source of truth shared by the calculation layer,
 * the repositories and the UI. All timestamps are ISO strings; all weights are
 * stored in kilograms.
 */

import type { WeightUnit } from '@/lib/units';

export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'legs'
  | 'shoulders'
  | 'arms'
  | 'core'
  | 'fullBody';

export type Equipment =
  | 'barbell'
  | 'dumbbell'
  | 'machine'
  | 'cable'
  | 'bodyweight'
  | 'other';

export type PRType = 'maxWeight' | 'maxReps' | 'estimated1RM' | 'maxVolume';

/** A movement that can be logged, either from the seed library or custom. */
export interface Exercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  notes?: string;
  isCustom: boolean;
  createdAt: string;
}

/** A single logged set. Sets are embedded in a session, never stored alone. */
export interface ExerciseSet {
  id: string;
  exerciseId: string;
  setNumber: number;
  reps: number;
  weightKg: number;
  rpe?: number;
  isWarmup: boolean;
  isDone: boolean;
  restSeconds?: number;
  completedAt?: string;
  notes?: string;
}

/** One training session, including every set performed in it. */
export interface WorkoutSession {
  id: string;
  date: string;
  title?: string;
  durationSeconds: number;
  bodyWeightKg?: number;
  notes?: string;
  sets: ExerciseSet[];
  startedAt: string;
  finishedAt?: string;
}

// ---------------------------------------------------------------------------
// In-progress workout draft
//
// The draft is not a persisted entity like a session; it is the shape the
// workout store holds while the user logs. It lives here so the persistence
// layer (`draftRepository`) can validate a stored draft without importing the
// store that writes it.
// ---------------------------------------------------------------------------

/** One set of the draft workout. `isDone` marks it as already performed. */
export interface DraftSet {
  id: string;
  reps: number;
  weightKg: number;
  rpe?: number;
  isWarmup: boolean;
  isDone: boolean;
  restSeconds?: number;
  completedAt?: string;
}

/** One exercise block of the draft workout, holding its own sets. */
export interface DraftExercise {
  exerciseId: string;
  sets: DraftSet[];
  notes?: string;
}

/** Running rest timer. `endsAt` is an absolute epoch timestamp in ms. */
export interface RestTimer {
  endsAt: number;
  durationSeconds: number;
  exerciseId?: string;
}

/** The in-progress workout. */
export interface ActiveWorkout {
  id: string;
  startedAt: string;
  title?: string;
  notes?: string;
  exercises: DraftExercise[];
  bodyWeightKg?: number;
  restTimer: RestTimer | null;
}

/** Result of finishing a draft workout. */
export interface FinishWorkoutResult {
  session: WorkoutSession;
  newPRs: PersonalRecord[];
}

/** Options accepted when a draft is created. */
export interface StartWorkoutOptions {
  title?: string;
  bodyWeightKg?: number;
}

/** A body weight measurement, at most one per calendar day. */
export interface BodyWeightEntry {
  id: string;
  date: string;
  weightKg: number;
  note?: string;
}

/** A tape-measure site. Paired sites are measured on both limbs. */
export type GirthSite =
  | 'neck' | 'shoulders' | 'chest' | 'waist' | 'hips'
  | 'upperArm' | 'forearm' | 'thigh' | 'calf';

/** One site's reading inside a measurement entry. */
export interface GirthReading {
  site: GirthSite;
  /** Midline sites only (neck, shoulders, chest, waist, hips). */
  cm?: number;
  /** Paired sites only (upperArm, forearm, thigh, calf). */
  leftCm?: number;
  rightCm?: number;
}

/** A tape-measure session. At most one entry per calendar day. */
export interface BodyMeasurementEntry {
  id: string;
  /** `yyyy-mm-dd` day key. */
  date: string;
  readings: GirthReading[];
  note?: string;
}

/** A personal record for one exercise and one metric. */
export interface PersonalRecord {
  id: string;
  exerciseId: string;
  type: PRType;
  value: number;
  achievedAt: string;
  sourceSetId?: string;
  sessionId?: string;
}

/** User preferences, persisted as a single object. */
export interface AppSettings {
  weightUnit: WeightUnit;
  themeMode: 'dark' | 'light' | 'system';
  healthKitEnabled: boolean;
  onboardingCompleted: boolean;
  defaultRestSeconds: number;
  /** Silhouette the body map draws. Geometry only. */
  bodyGender: 'male' | 'female';
  /**
   * Which question the body map's colours answer.
   *
   * Structurally identical to `ColorMode` in `@/domain/muscleStatus`. It is
   * spelled out here rather than imported because `muscleStatus.ts` already
   * imports from this module, so sharing the alias would create an import
   * cycle. The two unions are interchangeable by assignment.
   */
  muscleColorMode: 'volume' | 'recency';
  /** Body height in centimetres. Undefined until the user sets it. */
  heightCm?: number;
  /** Approximate body-fat percentage (3–60). Undefined until the user sets it. */
  bodyFatPercent?: number;
  /** Sex used ONLY for strength-standard reference tables. Independent of `bodyGender` (silhouette). */
  referenceSex?: 'male' | 'female';
  /** Display unit for girth measurements. Storage is always centimetres. */
  lengthUnit?: 'cm' | 'in';
}

/** Selectable muscle groups, in display order. */
export const MUSCLE_GROUPS: { value: MuscleGroup; label: string }[] = [
  { value: 'chest', label: 'Chest' },
  { value: 'back', label: 'Back' },
  { value: 'legs', label: 'Legs' },
  { value: 'shoulders', label: 'Shoulders' },
  { value: 'arms', label: 'Arms' },
  { value: 'core', label: 'Core' },
  { value: 'fullBody', label: 'Full Body' },
];

/** Selectable equipment types, in display order. */
export const EQUIPMENT: { value: Equipment; label: string }[] = [
  { value: 'barbell', label: 'Barbell' },
  { value: 'dumbbell', label: 'Dumbbell' },
  { value: 'machine', label: 'Machine' },
  { value: 'cable', label: 'Cable' },
  { value: 'bodyweight', label: 'Bodyweight' },
  { value: 'other', label: 'Other' },
];

/** Selectable personal record metric types, in display order. */
export const PR_TYPES: { value: PRType; label: string }[] = [
  { value: 'maxWeight', label: 'Max Weight' },
  { value: 'maxReps', label: 'Max Reps' },
  { value: 'estimated1RM', label: 'Estimated 1RM' },
  { value: 'maxVolume', label: 'Max Set Volume' },
];

/** Defaults used on first launch and by `settingsRepository.reset()`. */
export const DEFAULT_SETTINGS: AppSettings = {
  weightUnit: 'kg',
  themeMode: 'dark',
  healthKitEnabled: false,
  onboardingCompleted: false,
  defaultRestSeconds: 90,
  bodyGender: 'male',
  muscleColorMode: 'recency',
  // Listed explicitly even though `undefined` is the implicit value: their
  // presence here is what keeps them in step with the per-field coalesce in
  // `settingsRepository.withDefaults()`.
  heightCm: undefined,
  bodyFatPercent: undefined,
  referenceSex: undefined,
  lengthUnit: undefined,
};
