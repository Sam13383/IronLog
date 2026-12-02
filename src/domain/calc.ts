/**
 * Pure business logic for IronLog.
 *
 * Every function here is deterministic and free of I/O: no storage access, no
 * network, no mutation of inputs. Repositories and the UI both call into this
 * module, which keeps the numbers consistent across screens.
 */

import { createId } from '@/lib/id';
import {
  addDays,
  formatShortDate,
  parseISODate,
  startOfDay,
  startOfWeek,
  toISODate,
} from '@/lib/dates';
import type {
  Exercise,
  ExerciseSet,
  MuscleGroup,
  PersonalRecord,
  PRType,
  WorkoutSession,
} from '@/domain/types';

/** One exercise's progression between two sessions. */
export interface ProgressionComparison {
  exerciseId: string;
  exerciseName?: string;
  previousBest?: { weightKg: number; reps: number };
  currentBest?: { weightKg: number; reps: number };
  deltaPct?: number;
  direction: 'up' | 'down' | 'same' | 'new';
}

/** Volume of a single `{ muscleGroup, volume }` bucket. */
export interface MuscleVolume {
  muscleGroup: MuscleGroup;
  volume: number;
}

/** A single point of the weekly volume chart. */
export interface VolumePoint {
  label: string;
  value: number;
}

/** Rounds to two decimals, used for all derived numeric results. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** A set only counts toward volume/records when done and not a warmup. */
function isWorkingSet(set: ExerciseSet): boolean {
  return set.isDone && !set.isWarmup;
}

/**
 * Unrounded Epley estimate. Used internally wherever the rounding of
 * {@link estimateOneRepMax} would distort ratios (e.g. percentage deltas).
 */
function rawOneRepMax(weightKg: number, reps: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps)) return 0;
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

/**
 * Epley one-rep-max estimate: `weightKg * (1 + reps / 30)`.
 * Returns 0 for non-positive input, and the weight itself for a single rep.
 */
export function estimateOneRepMax(weightKg: number, reps: number): number {
  return round2(rawOneRepMax(weightKg, reps));
}

/**
 * Volume of one set (`reps * weightKg`). Warmup sets and sets that were not
 * completed contribute nothing.
 */
export function setVolume(set: ExerciseSet): number {
  if (!isWorkingSet(set)) return 0;
  if (set.reps <= 0 || set.weightKg <= 0) return 0;
  return round2(set.reps * set.weightKg);
}

/** Total volume of a session: the sum of every counting set. */
export function sessionVolume(session: WorkoutSession): number {
  return round2(session.sets.reduce((total, set) => total + setVolume(set), 0));
}

/** Number of completed, non-warmup sets in a session. */
export function sessionWorkingSetCount(session: WorkoutSession): number {
  return session.sets.filter(isWorkingSet).length;
}

/** Total reps across completed, non-warmup sets in a session. */
export function sessionTotalReps(session: WorkoutSession): number {
  return session.sets.reduce((total, set) => (isWorkingSet(set) ? total + set.reps : total), 0);
}

/**
 * Aggregates volume per muscle group across many sessions.
 * Only groups with positive volume are returned, sorted descending.
 */
export function groupVolumeByMuscle(
  sessions: WorkoutSession[],
  exercises: Exercise[],
): MuscleVolume[] {
  const groupByExerciseId = new Map<string, MuscleGroup>();
  for (const exercise of exercises) {
    groupByExerciseId.set(exercise.id, exercise.muscleGroup);
  }

  const totals = new Map<MuscleGroup, number>();
  for (const session of sessions) {
    for (const set of session.sets) {
      const volume = setVolume(set);
      if (volume <= 0) continue;
      const group = groupByExerciseId.get(set.exerciseId);
      if (!group) continue;
      totals.set(group, (totals.get(group) ?? 0) + volume);
    }
  }

  const result: MuscleVolume[] = [];
  totals.forEach((volume, muscleGroup) => {
    if (volume > 0) result.push({ muscleGroup, volume: round2(volume) });
  });
  return result.sort((a, b) => b.volume - a.volume);
}

/**
 * The "best" set of an exercise, defined as the highest estimated 1RM among
 * completed work sets. Returns `undefined` when there is no such set.
 */
export function bestSetForExercise(sets: ExerciseSet[]): ExerciseSet | undefined {
  let best: ExerciseSet | undefined;
  let bestOneRm = -1;
  for (const set of sets) {
    if (!isWorkingSet(set)) continue;
    const oneRm = estimateOneRepMax(set.weightKg, set.reps);
    if (oneRm > bestOneRm) {
      best = set;
      bestOneRm = oneRm;
    }
  }
  return best;
}

/** Best completed work set of a single exercise inside a session. */
function bestSetInSession(
  session: WorkoutSession,
  exerciseId: string,
): ExerciseSet | undefined {
  return bestSetForExercise(session.sets.filter((set) => set.exerciseId === exerciseId));
}

/** Highest value among the existing records for one exercise/type pair. */
function bestExistingValue(
  existing: PersonalRecord[],
  exerciseId: string,
  type: PRType,
): number | undefined {
  let best: number | undefined;
  for (const record of existing) {
    if (record.exerciseId !== exerciseId || record.type !== type) continue;
    if (best === undefined || record.value > best) best = record.value;
  }
  return best;
}

/** Candidate personal record value plus the set that produced it. */
interface Candidate {
  value: number;
  set: ExerciseSet;
}

/** Computes the four PR candidates produced by `sets` for one exercise. */
function prCandidatesForExercise(
  sets: ExerciseSet[],
  exerciseId: string,
): { type: PRType; candidate: Candidate }[] {
  const workingSets = sets.filter((set) => set.exerciseId === exerciseId && isWorkingSet(set));
  if (workingSets.length === 0) return [];

  const candidates: { type: PRType; candidate: Candidate }[] = [];

  let maxWeight: Candidate | undefined;
  let maxReps: Candidate | undefined;
  let maxOneRm: Candidate | undefined;
  let maxVolume: Candidate | undefined;

  for (const set of workingSets) {
    if (!maxWeight || set.weightKg > maxWeight.value) {
      maxWeight = { value: set.weightKg, set };
    }
    if (!maxReps || set.reps > maxReps.value) {
      maxReps = { value: set.reps, set };
    }
    const oneRm = estimateOneRepMax(set.weightKg, set.reps);
    if (!maxOneRm || oneRm > maxOneRm.value) {
      maxOneRm = { value: oneRm, set };
    }
    const volume = setVolume(set);
    if (!maxVolume || volume > maxVolume.value) {
      maxVolume = { value: volume, set };
    }
  }

  if (maxWeight) candidates.push({ type: 'maxWeight', candidate: maxWeight });
  if (maxReps) candidates.push({ type: 'maxReps', candidate: maxReps });
  if (maxOneRm) candidates.push({ type: 'estimated1RM', candidate: maxOneRm });
  if (maxVolume) candidates.push({ type: 'maxVolume', candidate: maxVolume });

  return candidates;
}

/**
 * Detects personal records set by a session.
 *
 * For every exercise performed, the session's best max weight, max reps, best
 * estimated 1RM and best single-set volume are compared against the existing
 * records. A new record is returned only when it is strictly greater than the
 * current best, or when no record of that type exists yet. Existing records
 * are updated in place only by the caller; inputs are never mutated here.
 */
export function detectPRs(params: {
  sessionId: string;
  sets: ExerciseSet[];
  existing: PersonalRecord[];
  exercises: Exercise[];
}): PersonalRecord[] {
  const { sessionId, sets, existing, exercises } = params;

  const knownExerciseIds = new Set<string>(exercises.map((exercise) => exercise.id));
  const performedExerciseIds: string[] = [];
  for (const set of sets) {
    if (!isWorkingSet(set)) continue;
    if (knownExerciseIds.size > 0 && !knownExerciseIds.has(set.exerciseId)) continue;
    if (!performedExerciseIds.includes(set.exerciseId)) {
      performedExerciseIds.push(set.exerciseId);
    }
  }

  const newRecords: PersonalRecord[] = [];
  for (const exerciseId of performedExerciseIds) {
    const candidates = prCandidatesForExercise(sets, exerciseId);
    for (const { type, candidate } of candidates) {
      const currentBest = bestExistingValue(existing, exerciseId, type);
      if (currentBest !== undefined && candidate.value <= currentBest) continue;
      newRecords.push({
        id: createId(),
        exerciseId,
        type,
        value: candidate.value,
        achievedAt: new Date().toISOString(),
        sourceSetId: candidate.set.id,
        sessionId,
      });
    }
  }

  return newRecords;
}

/**
 * Compares each exercise of the current session with the previous session.
 * The comparison uses the best set by estimated 1RM. `deltaPct` is only
 * defined when a previous best exists.
 */
export function compareWithPrevious(params: {
  current: WorkoutSession;
  previous?: WorkoutSession;
}): ProgressionComparison[] {
  const { current, previous } = params;

  const exerciseIds: string[] = [];
  for (const set of current.sets) {
    if (!isWorkingSet(set)) continue;
    if (!exerciseIds.includes(set.exerciseId)) exerciseIds.push(set.exerciseId);
  }

  return exerciseIds.map((exerciseId) => {
    const currentBestSet = bestSetInSession(current, exerciseId);
    const previousBestSet = previous ? bestSetInSession(previous, exerciseId) : undefined;

    const currentBest = currentBestSet
      ? { weightKg: currentBestSet.weightKg, reps: currentBestSet.reps }
      : undefined;
    const previousBest = previousBestSet
      ? { weightKg: previousBestSet.weightKg, reps: previousBestSet.reps }
      : undefined;

    if (!previousBest || !previousBestSet) {
      return {
        exerciseId,
        currentBest,
        direction: 'new' as const,
      };
    }

    if (!currentBest || !currentBestSet) {
      return {
        exerciseId,
        previousBest,
        direction: 'down' as const,
      };
    }

    const previousOneRm = rawOneRepMax(previousBestSet.weightKg, previousBestSet.reps);
    const currentOneRm = rawOneRepMax(currentBestSet.weightKg, currentBestSet.reps);

    let direction: 'up' | 'down' | 'same' = 'same';
    if (currentOneRm > previousOneRm) direction = 'up';
    else if (currentOneRm < previousOneRm) direction = 'down';

    const deltaPct =
      previousOneRm > 0 ? round2(((currentOneRm - previousOneRm) / previousOneRm) * 100) : undefined;

    return {
      exerciseId,
      previousBest,
      currentBest,
      deltaPct,
      direction,
    };
  });
}

/** ISO date string of the Monday that starts the week containing `date`. */
function weekKey(date: Date): string {
  return toISODate(startOfWeek(date, 1));
}

/**
 * Counts consecutive weeks (Monday start) with at least one session, walking
 * backwards from the current week. An empty current week does not break the
 * streak, it simply starts the count at the previous week.
 */
export function sessionStreakWeeks(sessions: WorkoutSession[], now: Date = new Date()): number {
  if (sessions.length === 0) return 0;

  const activeWeeks = new Set<string>();
  for (const session of sessions) {
    activeWeeks.add(weekKey(parseISODate(session.date)));
  }

  let cursor = startOfWeek(now, 1);
  if (!activeWeeks.has(toISODate(cursor))) {
    // No session this week: the streak is allowed to end with last week.
    cursor = addDays(cursor, -7);
  }

  let streak = 0;
  while (activeWeeks.has(toISODate(cursor))) {
    streak += 1;
    cursor = addDays(cursor, -7);
  }
  return streak;
}

/**
 * Number of sessions inside the last `days` calendar days, including today.
 * Returns 0 for non-positive day counts.
 */
export function trainingFrequency(
  sessions: WorkoutSession[],
  days: number,
  now: Date = new Date(),
): number {
  if (days <= 0) return 0;
  const end = startOfDay(now);
  const start = addDays(end, -(Math.trunc(days) - 1));
  const startIso = toISODate(start);
  const endIso = toISODate(end);
  return sessions.filter((session) => {
    const key = toISODate(parseISODate(session.date));
    return key >= startIso && key <= endIso;
  }).length;
}

/**
 * Weekly volume for the last `weeks` weeks, oldest first. The final point is
 * always the week containing `now`.
 */
export function weeklyVolumeSeries(
  sessions: WorkoutSession[],
  weeks: number,
  now: Date = new Date(),
): VolumePoint[] {
  const count = Math.trunc(weeks);
  if (count <= 0) return [];

  const volumeByWeek = new Map<string, number>();
  for (const session of sessions) {
    const volume = sessionVolume(session);
    if (volume <= 0) continue;
    const key = weekKey(parseISODate(session.date));
    volumeByWeek.set(key, (volumeByWeek.get(key) ?? 0) + volume);
  }

  const currentWeekStart = startOfWeek(now, 1);
  const series: VolumePoint[] = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const weekStart = addDays(currentWeekStart, -7 * index);
    const key = toISODate(weekStart);
    series.push({
      label: formatShortDate(weekStart),
      value: round2(volumeByWeek.get(key) ?? 0),
    });
  }
  return series;
}
