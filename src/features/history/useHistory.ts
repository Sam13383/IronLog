/**
 * Session history read model.
 *
 * Loads every session once and derives the groupings the history screen needs:
 * a `yyyy-mm-dd` map for the day list and a month filter for the calendar. Both
 * are memoised on the session array identity, so they are computed once per load
 * rather than once per render.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

import type { WorkoutSession } from '@/domain/types';
import { sessionRepository } from '@/data/repositories';
import { parseISODate, toISODate } from '@/lib/dates';
import { bumpDataVersion, useDataVersion } from '@/features/internal/dataVersion';

/** Result shape of {@link useHistory}. */
export interface HistoryApi {
  sessions: WorkoutSession[];
  loading: boolean;
  reload(): Promise<void>;
  /** Sessions keyed by their `yyyy-mm-dd` day, newest first inside each day. */
  sessionsByDay: Map<string, WorkoutSession[]>;
  /** Sessions of the calendar month containing `month`. */
  monthSessions(month: Date): WorkoutSession[];
  remove(id: string): Promise<void>;
}

/** Groups sessions by calendar day, preserving the incoming order. */
function groupByDay(sessions: WorkoutSession[]): Map<string, WorkoutSession[]> {
  const map = new Map<string, WorkoutSession[]>();
  for (const session of sessions) {
    const key = toISODate(parseISODate(session.date));
    const bucket = map.get(key);
    if (bucket) {
      bucket.push(session);
    } else {
      map.set(key, [session]);
    }
  }
  return map;
}

/** Reads and deletes workout sessions. */
export function useHistory(): HistoryApi {
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const dataVersion = useDataVersion();
  // The data version the current `sessions` snapshot reflects; `null` means no
  // read has settled yet. `loading` is derived from it instead of being written
  // from the effect body, so the effect only touches state from an async
  // continuation and never triggers a cascading render during commit.
  const [settledVersion, setSettledVersion] = useState<number | null>(null);
  // Number of forced re-reads started by `reload()`. Counted rather than
  // boolean-derived so overlapping reloads cannot clear the pending flag early.
  const [forcedReads, setForcedReads] = useState(0);
  const loading = settledVersion !== dataVersion || forcedReads > 0;

  useEffect(() => {
    let cancelled = false;

    sessionRepository
      .list()
      .then((list) => {
        if (cancelled) return;
        setSessions(list);
        setSettledVersion(dataVersion);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.warn('[IronLog] Failed to load session history.', error);
        setSessions([]);
        setSettledVersion(dataVersion);
      });

    return () => {
      cancelled = true;
    };
  }, [dataVersion]);

  const reload = useCallback(async () => {
    // Counting the forced read marks the snapshot pending, so `loading` is true
    // for its whole lifetime. This runs from an event handler, never from an
    // effect body.
    setForcedReads((count) => count + 1);
    try {
      const list = await sessionRepository.list();
      setSessions(list);
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to reload session history.', error);
    } finally {
      setForcedReads((count) => count - 1);
    }
  }, []);

  const sessionsByDay = useMemo(() => groupByDay(sessions), [sessions]);

  const monthSessions = useCallback(
    (month: Date): WorkoutSession[] => {
      const year = month.getFullYear();
      const monthIndex = month.getMonth();
      return sessions.filter((session) => {
        const date = parseISODate(session.date);
        return date.getFullYear() === year && date.getMonth() === monthIndex;
      });
    },
    [sessions],
  );

  const remove = useCallback(async (id: string) => {
    await sessionRepository.remove(id);
    setSessions((previous) => previous.filter((session) => session.id !== id));
    bumpDataVersion();
  }, []);

  return { sessions, loading, reload, sessionsByDay, monthSessions, remove };
}
