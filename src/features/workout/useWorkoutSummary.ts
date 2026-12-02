/**
 * Read model for the post-workout summary screen.
 *
 * Loads the finished session plus everything needed to explain it: the exercise
 * names, the comparison against the previous session, and the personal records
 * this session produced. All arithmetic comes from the domain layer so the
 * numbers match the history and statistics screens exactly.
 */

import { useEffect, useMemo, useState } from 'react';

import {
  compareWithPrevious,
  sessionTotalReps,
  sessionVolume,
  sessionWorkingSetCount,
  type ProgressionComparison,
} from '@/domain/calc';
import type { Exercise, PersonalRecord, WorkoutSession } from '@/domain/types';
import {
  exerciseRepository,
  personalRecordRepository,
  sessionRepository,
} from '@/data/repositories';
import { formatDuration } from '@/lib/dates';
import { useDataVersion } from '@/features/internal/dataVersion';

/** Result shape of {@link useWorkoutSummary}. */
export interface WorkoutSummary {
  session?: WorkoutSession;
  loading: boolean;
  /** Completed working-set volume in kg. */
  volume: number;
  workingSets: number;
  totalReps: number;
  /** Human readable duration, e.g. `52:10`. */
  duration: string;
  /** Per-exercise progression against the previous session. */
  comparison: ProgressionComparison[];
  /** Records created by this session. */
  newPRs: PersonalRecord[];
}

interface LoadedSummary {
  session?: WorkoutSession;
  comparison: ProgressionComparison[];
  newPRs: PersonalRecord[];
}

const EMPTY: LoadedSummary = {
  session: undefined,
  comparison: [],
  newPRs: [],
};

/** Names a comparison list and drops exercises that no longer exist. */
function withNames(
  comparison: ProgressionComparison[],
  exercises: Exercise[],
): ProgressionComparison[] {
  const nameById = new Map(exercises.map((exercise) => [exercise.id, exercise.name]));
  return comparison.map((entry) => {
    const exerciseName = nameById.get(entry.exerciseId);
    return exerciseName === undefined ? entry : { ...entry, exerciseName };
  });
}

/**
 * Loads one session and derives its summary metrics.
 *
 * The session is re-read whenever the data version changes (a finish, a delete
 * elsewhere), because the stored object is the authority: if it disappears the
 * summary empties rather than showing stale numbers.
 */
export function useWorkoutSummary(sessionId: string): WorkoutSummary {
  const [loaded, setLoaded] = useState<LoadedSummary>(EMPTY);
  const dataVersion = useDataVersion();
  // Identity of the request the current `loaded` snapshot answers. `loading` is
  // derived from it, so the effect body starts no synchronous state update: the
  // snapshot only ever changes from an async continuation.
  const requestKey = `${sessionId}@${dataVersion}`;
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const loading = settledKey !== requestKey;

  useEffect(() => {
    let cancelled = false;

    const run = async (): Promise<void> => {
      const session = await sessionRepository.getById(sessionId);
      if (cancelled) return;

      if (!session) {
        setLoaded(EMPTY);
        setSettledKey(requestKey);
        return;
      }

      const [exercises, previous, records] = await Promise.all([
        exerciseRepository.list(),
        sessionRepository.getPreviousSessionBefore(session),
        personalRecordRepository.list(),
      ]);
      if (cancelled) return;

      const comparison = withNames(
        compareWithPrevious({ current: session, previous }),
        exercises,
      );
      const newPRs = records.filter((record) => record.sessionId === session.id);

      setLoaded({ session, comparison, newPRs });
      setSettledKey(requestKey);
    };

    run().catch((error: unknown) => {
      if (cancelled) return;
      console.warn('[IronLog] Failed to load the workout summary.', error);
      setLoaded(EMPTY);
      setSettledKey(requestKey);
    });

    return () => {
      cancelled = true;
    };
  }, [sessionId, dataVersion, requestKey]);

  return useMemo<WorkoutSummary>(() => {
    const { session, comparison, newPRs } = loaded;
    if (!session) {
      return {
        session: undefined,
        loading,
        volume: 0,
        workingSets: 0,
        totalReps: 0,
        duration: formatDuration(0),
        comparison: [],
        newPRs: [],
      };
    }

    return {
      session,
      loading,
      volume: sessionVolume(session),
      workingSets: sessionWorkingSetCount(session),
      totalReps: sessionTotalReps(session),
      duration: formatDuration(session.durationSeconds),
      comparison,
      newPRs,
    };
  }, [loaded, loading]);
}
