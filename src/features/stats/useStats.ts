/**
 * Aggregated training statistics.
 *
 * Everything is derived from the full session list through the domain/calc
 * layer, so the numbers on the statistics screen can never drift from the ones
 * on the history and summary screens. The expensive derivations are memoised on
 * the loaded data, not on the render.
 */

import { useEffect, useMemo, useState } from 'react';

import {
  groupVolumeByMuscle,
  sessionStreakWeeks,
  sessionVolume,
  trainingFrequency,
  weeklyVolumeSeries,
  type MuscleVolume,
  type VolumePoint,
} from '@/domain/calc';
import type { Exercise, PersonalRecord, WorkoutSession } from '@/domain/types';
import {
  exerciseRepository,
  personalRecordRepository,
  sessionRepository,
} from '@/data/repositories';
import { addDays, parseISODate, startOfDay, toISODate } from '@/lib/dates';
import { useDataVersion } from '@/features/internal/dataVersion';

/** Number of weekly volume buckets shown on the chart. */
const VOLUME_WEEKS = 12;

/** How many top records the statistics screen lists. */
const TOP_PR_COUNT = 5;

/** Default aggregation window in days. */
const DEFAULT_RANGE_DAYS = 90;

/** Result shape of {@link useStats}. */
export interface StatsApi {
  loading: boolean;
  /** Volume per muscle group across the range, heaviest first. */
  volumeByMuscle: MuscleVolume[];
  /** Weekly volume for the last 12 weeks, oldest first. */
  weeklyVolume: VolumePoint[];
  /** Sessions inside the range. */
  frequency: number;
  streakWeeks: number;
  totalSessions: number;
  /** Total volume in kg across every session, not just the range. */
  totalVolume: number;
  /** Highest-value personal records, best first. */
  topPRs: PersonalRecord[];
  exerciseNameById: Map<string, string>;
}

interface LoadedStats {
  sessions: WorkoutSession[];
  exercises: Exercise[];
  prs: PersonalRecord[];
}

const EMPTY: LoadedStats = { sessions: [], exercises: [], prs: [] };

/** Sessions whose calendar day lies inside the last `rangeDays` days. */
function sessionsInRange(
  sessions: WorkoutSession[],
  rangeDays: number,
  now: Date,
): WorkoutSession[] {
  if (!Number.isFinite(rangeDays) || rangeDays <= 0) return sessions;
  const cutoffIso = toISODate(addDays(startOfDay(now), -(Math.trunc(rangeDays) - 1)));
  return sessions.filter((session) => toISODate(parseISODate(session.date)) >= cutoffIso);
}

/**
 * Loads sessions, exercises and records, then derives every statistic.
 * `rangeDays` defaults to 90 and only scopes the range-based numbers
 * (`volumeByMuscle`, `frequency`); totals always cover the full history.
 */
export function useStats(rangeDays: number = DEFAULT_RANGE_DAYS): StatsApi {
  const [loaded, setLoaded] = useState<LoadedStats>(EMPTY);
  const dataVersion = useDataVersion();
  // Which data version `loaded` reflects; `null` until the first read settles.
  // `loading` is derived from it, so the effect body never calls setState
  // synchronously — every write happens in an async continuation.
  const [settledVersion, setSettledVersion] = useState<number | null>(null);
  const loading = settledVersion !== dataVersion;

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      sessionRepository.list(),
      exerciseRepository.list(),
      personalRecordRepository.list(),
    ])
      .then(([sessions, exercises, prs]) => {
        if (cancelled) return;
        setLoaded({ sessions, exercises, prs });
        setSettledVersion(dataVersion);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.warn('[IronLog] Failed to load statistics.', error);
        setLoaded(EMPTY);
        setSettledVersion(dataVersion);
      });

    return () => {
      cancelled = true;
    };
  }, [dataVersion]);

  const { sessions, exercises, prs } = loaded;

  return useMemo<StatsApi>(() => {
    const now = new Date();
    const scoped = sessionsInRange(sessions, rangeDays, now);
    const exerciseNameById = new Map(
      exercises.map((exercise) => [exercise.id, exercise.name]),
    );

    const totalVolume = sessions.reduce(
      (total, session) => total + sessionVolume(session),
      0,
    );

    const topPRs = [...prs]
      .sort((a, b) => b.value - a.value)
      .slice(0, TOP_PR_COUNT);

    return {
      loading,
      volumeByMuscle: groupVolumeByMuscle(scoped, exercises),
      weeklyVolume: weeklyVolumeSeries(sessions, VOLUME_WEEKS, now),
      frequency: trainingFrequency(sessions, rangeDays, now),
      streakWeeks: sessionStreakWeeks(sessions, now),
      totalSessions: sessions.length,
      totalVolume: Math.round(totalVolume * 100) / 100,
      topPRs,
      exerciseNameById,
    };
  }, [sessions, exercises, prs, rangeDays, loading]);
}
