/**
 * Body weight tracking read model.
 *
 * The chart series is built here rather than in the repository so the visible
 * window and the numeric summary (latest, average, trend) always describe the
 * same set of entries. `range === 0` means "all time".
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

import type { BodyWeightEntry } from '@/domain/types';
import { bodyWeightRepository, type BodyWeightPoint } from '@/data/repositories';
import { addDays, formatShortDate, parseISODate, toISODate, todayISO } from '@/lib/dates';
import { bumpDataVersion, useDataVersion } from '@/features/internal/dataVersion';

/** Time window in days; `0` selects the full history. */
export type BodyWeightRange = 7 | 30 | 90 | 0;

/** Result shape of {@link useBodyWeight}. */
export interface BodyWeightApi {
  /** Entries inside the window, oldest first. */
  entries: BodyWeightEntry[];
  /** Chart points for the window, oldest first. */
  series: BodyWeightPoint[];
  loading: boolean;
  latest?: BodyWeightEntry;
  /** Mean weight of the window in kg, rounded to one decimal. */
  average?: number;
  /** Last minus first weight of the window in kg; negative means loss. */
  trendKg?: number;
  save(dateISO: string, weightKg: number, note?: string): Promise<void>;
  remove(id: string): Promise<void>;
  reload(): Promise<void>;
}

/** Rounds to one decimal, which is the storage precision used for body weight. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Day key of an entry, normalized to `yyyy-mm-dd`. */
function dayKey(entry: BodyWeightEntry): string {
  return toISODate(parseISODate(entry.date));
}

/** Entries inside the last `days` calendar days (all entries for `0`). */
function inWindow(entries: BodyWeightEntry[], days: number, today: string): BodyWeightEntry[] {
  if (days <= 0) return entries;
  const cutoff = toISODate(addDays(parseISODate(today), -(Math.trunc(days) - 1)));
  return entries.filter((entry) => dayKey(entry) >= cutoff && dayKey(entry) <= today);
}

/**
 * Reads body weight entries for a window and exposes the write operations.
 * Every write refreshes the list, so the chart updates immediately.
 */
export function useBodyWeight(range: BodyWeightRange): BodyWeightApi {
  const [allEntries, setAllEntries] = useState<BodyWeightEntry[]>([]);
  const dataVersion = useDataVersion();
  // Which data version the loaded list reflects; `null` means nothing has
  // settled yet. `loading` is derived from this rather than written from the
  // effect body, so the effect never calls setState synchronously during commit.
  const [settledVersion, setSettledVersion] = useState<number | null>(null);
  // Count of forced re-reads started by `reload()`; counted rather than
  // derived from a timestamp so overlapping reloads cannot clear it early.
  const [forcedReads, setForcedReads] = useState(0);
  const loading = settledVersion !== dataVersion || forcedReads > 0;

  useEffect(() => {
    let cancelled = false;

    bodyWeightRepository
      .list()
      .then((list) => {
        if (cancelled) return;
        setAllEntries(list);
        setSettledVersion(dataVersion);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.warn('[IronLog] Failed to load body weight entries.', error);
        setAllEntries([]);
        setSettledVersion(dataVersion);
      });

    return () => {
      cancelled = true;
    };
  }, [dataVersion]);

  const reload = useCallback(async () => {
    // Counting the forced read keeps `loading` true for its whole lifetime.
    // Called from event handlers only, never from an effect body.
    setForcedReads((count) => count + 1);
    try {
      setAllEntries(await bodyWeightRepository.list());
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to reload body weight entries.', error);
    } finally {
      setForcedReads((count) => count - 1);
    }
  }, []);

  const save = useCallback(async (dateISO: string, weightKg: number, note?: string) => {
    await bodyWeightRepository.upsertForDate(dateISO, round1(weightKg), note);
    setAllEntries(await bodyWeightRepository.list());
    bumpDataVersion();
  }, []);

  const remove = useCallback(async (id: string) => {
    await bodyWeightRepository.remove(id);
    setAllEntries((previous) => previous.filter((entry) => entry.id !== id));
    bumpDataVersion();
  }, []);

  const derived = useMemo(() => {
    const window = inWindow(allEntries, range, todayISO());
    const series: BodyWeightPoint[] = window.map((entry, index) => ({
      x: index,
      y: entry.weightKg,
      label: formatShortDate(entry.date),
    }));

    const latest = window[window.length - 1];
    const first = window[0];
    const average =
      window.length > 0
        ? round1(window.reduce((total, entry) => total + entry.weightKg, 0) / window.length)
        : undefined;
    const trendKg =
      first && latest && window.length > 1 ? round1(latest.weightKg - first.weightKg) : undefined;

    return { entries: window, series, latest, average, trendKg };
  }, [allEntries, range]);

  return {
    entries: derived.entries,
    series: derived.series,
    loading,
    latest: derived.latest,
    average: derived.average,
    trendKg: derived.trendKg,
    save,
    remove,
    reload,
  };
}
