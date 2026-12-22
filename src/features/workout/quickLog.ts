/**
 * Frictionless single-exercise quick logging.
 *
 * Allows users to log an exercise straight into today's training log without
 * having to start and formally finish a workout session. If a session already
 * exists for today, the new working sets are appended to it; otherwise a clean
 * "Daily Log" session is created for today. Every write bumps the shared data
 * version so the Body Map, muscle list, History, and Stats update immediately.
 */

import { personalRecordRepository, sessionRepository } from '@/data/repositories';
import type { ExerciseSet, PersonalRecord, WorkoutSession } from '@/domain/types';
import { bumpDataVersion } from '@/features/internal/dataVersion';
import { parseISODate, toISODate, todayISO } from '@/lib/dates';
import { createId } from '@/lib/id';

export interface QuickLogExerciseInput {
  exerciseId: string;
  setsCount: number;
  reps: number;
  weightKg: number;
  /** Optional YYYY-MM-DD override (defaults to today). */
  dateISO?: string;
}

export interface QuickLogResult {
  session: WorkoutSession;
  newPRs: PersonalRecord[];
}

/**
 * Logs `setsCount` completed working sets for `exerciseId` into today's
 * training log, updating personal records and bumping the shared data version.
 */
export async function quickLogExercise(
  input: QuickLogExerciseInput,
): Promise<QuickLogResult> {
  const safeSetsCount = Math.max(1, Math.min(20, Math.round(input.setsCount || 1)));
  const safeReps = Math.max(1, Math.round(input.reps || 1));
  const safeWeight = Number.isFinite(input.weightKg) && input.weightKg >= 0 ? input.weightKg : 0;

  const dayKey = input.dateISO ?? todayISO();
  const nowIso = new Date().toISOString();

  const existingSessions = await sessionRepository.list();
  const todaySession = existingSessions.find(
    (session) => toISODate(parseISODate(session.date)) === dayKey,
  );

  const priorCountForExercise = todaySession
    ? todaySession.sets.filter((s) => s.exerciseId === input.exerciseId).length
    : 0;

  const newSets: ExerciseSet[] = Array.from({ length: safeSetsCount }, (_, i) => ({
    id: createId(),
    exerciseId: input.exerciseId,
    setNumber: priorCountForExercise + i + 1,
    reps: safeReps,
    weightKg: safeWeight,
    isWarmup: false,
    isDone: true,
    completedAt: nowIso,
  }));

  const sessionToSave: WorkoutSession = todaySession
    ? {
        ...todaySession,
        sets: [...todaySession.sets, ...newSets],
        finishedAt: nowIso,
      }
    : {
        id: createId(),
        date: nowIso,
        title: 'Daily Log',
        durationSeconds: safeSetsCount * 90,
        sets: newSets,
        startedAt: nowIso,
        finishedAt: nowIso,
      };

  const savedSession = await sessionRepository.save(sessionToSave);
  const newPRs = await personalRecordRepository.recalculateForSession(savedSession);

  bumpDataVersion();

  return { session: savedSession, newPRs };
}
