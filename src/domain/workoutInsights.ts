/**
 * Live workout insights: per-set previous-performance hints and live PR
 * detection during an active workout.
 *
 * Pure domain helpers — no storage access, no React. Everything is derived from
 * the user's finished sessions and persisted personal records.
 */

import { estimateOneRepMax } from '@/domain/calc';
import type { DraftSet, PersonalRecord, WorkoutSession } from '@/domain/types';

/** Compact snapshot of a single set from the last time an exercise was done. */
export interface PreviousSetHint {
  weightKg: number;
  reps: number;
}

/** Historical best marks for one exercise prior to the current workout. */
export interface ExerciseHistoricalBest {
  maxWeightKg: number;
  maxEstimated1RM: number;
}

/** Kind of live PR beaten by an in-progress completed set. */
export type LivePRKind = 'weight' | '1rm';

/**
 * For each requested exercise, finds the most recent session containing that
 * exercise and extracts its ordered working sets (falling back to all sets if
 * the session only had warmups).
 */
export function extractPreviousSetsByExercise(
  sessions: readonly WorkoutSession[],
  exerciseIds: readonly string[],
): Record<string, PreviousSetHint[]> {
  const result: Record<string, PreviousSetHint[]> = {};
  if (exerciseIds.length === 0 || sessions.length === 0) return result;

  // Sort newest first by date/startedAt without mutating the input array.
  const ordered = [...sessions].sort((a, b) =>
    (b.finishedAt ?? b.date).localeCompare(a.finishedAt ?? a.date),
  );

  for (const exerciseId of exerciseIds) {
    const match = ordered.find((session) =>
      session.sets.some((s) => s.exerciseId === exerciseId),
    );
    if (!match) continue;

    const allSets = match.sets
      .filter((s) => s.exerciseId === exerciseId)
      .sort((a, b) => a.setNumber - b.setNumber);
    const working = allSets.filter((s) => s.isDone && !s.isWarmup);
    const pool = working.length > 0 ? working : allSets;

    result[exerciseId] = pool.map((s) => ({
      weightKg: s.weightKg,
      reps: s.reps,
    }));
  }

  return result;
}

/**
 * Computes the historical best weight and estimated 1RM per exercise across
 * both stored `PersonalRecord`s and finished `WorkoutSession`s.
 */
export function computeHistoricalBestByExercise(
  sessions: readonly WorkoutSession[],
  prs: readonly PersonalRecord[],
  exerciseIds: readonly string[],
): Record<string, ExerciseHistoricalBest> {
  const wanted = new Set(exerciseIds);
  const result: Record<string, ExerciseHistoricalBest> = {};

  const ensure = (id: string): ExerciseHistoricalBest => {
    let entry = result[id];
    if (!entry) {
      entry = { maxWeightKg: 0, maxEstimated1RM: 0 };
      result[id] = entry;
    }
    return entry;
  };

  for (const pr of prs) {
    if (!wanted.has(pr.exerciseId)) continue;
    const entry = ensure(pr.exerciseId);
    if (pr.type === 'maxWeight' && pr.value > entry.maxWeightKg) {
      entry.maxWeightKg = pr.value;
    } else if (pr.type === 'estimated1RM' && pr.value > entry.maxEstimated1RM) {
      entry.maxEstimated1RM = pr.value;
    }
  }

  for (const session of sessions) {
    for (const s of session.sets) {
      if (!wanted.has(s.exerciseId) || !s.isDone || s.isWarmup) continue;
      if (s.weightKg <= 0 || s.reps <= 0) continue;
      const entry = ensure(s.exerciseId);
      if (s.weightKg > entry.maxWeightKg) entry.maxWeightKg = s.weightKg;
      const e1rm = estimateOneRepMax(s.weightKg, s.reps);
      if (e1rm > entry.maxEstimated1RM) entry.maxEstimated1RM = e1rm;
    }
  }

  return result;
}

/**
 * Returns `'weight'` if a completed working set beats the exercise's historical
 * max weight, `'1rm'` if it beats the historical estimated 1RM, or `null`
 * otherwise. Requires existing history (> 0) so a brand-new exercise doesn't
 * falsely celebrate every first set as a PR.
 */
export function isLivePersonalRecord(
  set: Pick<DraftSet, 'weightKg' | 'reps' | 'isDone' | 'isWarmup'>,
  best: ExerciseHistoricalBest | undefined,
): LivePRKind | null {
  if (!best || !set.isDone || set.isWarmup) return null;
  if (set.weightKg <= 0 || set.reps <= 0) return null;
  if (best.maxWeightKg > 0 && set.weightKg > best.maxWeightKg + 1e-6) {
    return 'weight';
  }
  const e1rm = estimateOneRepMax(set.weightKg, set.reps);
  if (best.maxEstimated1RM > 0 && e1rm > best.maxEstimated1RM + 0.05) {
    return '1rm';
  }
  return null;
}
