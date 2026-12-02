/**
 * Body-measurement (tape-measure) read model.
 *
 * The storage half lives in `measurementRepository`, which already guarantees
 * one entry per calendar day and re-sanitizes on read. This module adds the
 * three things a screen needs beyond that: a list held in React state so the
 * form and the trend charts update without a remount, a derived `latest` entry,
 * and a data-version bump after every write so *other* screens (muscle balance,
 * the body map) recompute.
 *
 * The write+signal pair is exported as plain functions — `saveMeasurement` and
 * `removeMeasurement` — for the same reason `computeAndCacheMuscleBalance` is:
 * they are the whole behaviour of the hook's actions with no React attached, so
 * they can be driven (and are tested) without a renderer. The hook is a thin
 * wrapper that adds the local list refresh.
 */

import { useCallback, useEffect, useState } from 'react';

import type { BodyMeasurementEntry, GirthReading } from '@/domain/types';
import { measurementRepository, sanitizeReadings } from '@/data/repositories';
import { bumpDataVersion, useDataVersion } from '@/features/internal/dataVersion';

/** Result shape of {@link useMeasurements}. */
export interface MeasurementsApi {
  /** Stored entries, oldest first. */
  entries: BodyMeasurementEntry[];
  /** Last entry by calendar day. */
  latest?: BodyMeasurementEntry;
  loading: boolean;
  /** Forces a fresh storage read of the history. */
  reload(): Promise<void>;
  save(dateISO: string, readings: GirthReading[], note?: string): Promise<BodyMeasurementEntry>;
  remove(id: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// Non-React core
// ---------------------------------------------------------------------------

/**
 * The whole history, oldest first. One storage round trip; every rejection is
 * passed through to the caller, which decides how loudly to fail.
 */
export async function readMeasurements(): Promise<BodyMeasurementEntry[]> {
  return measurementRepository.list();
}

/**
 * The last entry by calendar day, or `undefined` for an empty history. The list
 * is oldest first, so the latest entry is its tail — a lookup, not a sort.
 */
export function latestMeasurement(
  entries: readonly BodyMeasurementEntry[],
): BodyMeasurementEntry | undefined {
  return entries[entries.length - 1];
}

/**
 * Persists one day's readings and signals the write.
 *
 * The readings are sanitized HERE as well as in the repository: the repository
 * returns the cleaned entry, and sanitizing first means the returned object's
 * `readings` are exactly what the caller sent minus anything unusable, rather
 * than a second, independently sanitized copy.
 */
export async function saveMeasurement(
  dateISO: string,
  readings: GirthReading[],
  note?: string,
): Promise<BodyMeasurementEntry> {
  const clean = sanitizeReadings(readings);
  const entry = await measurementRepository.upsertForDate(dateISO, clean, note);
  bumpDataVersion();
  return entry;
}

/** Deletes one entry and signals the write. */
export async function removeMeasurement(id: string): Promise<void> {
  await measurementRepository.remove(id);
  bumpDataVersion();
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Reads the measurement history and exposes the write operations.
 * Every write refreshes the list, so the screens that use it update immediately.
 */
export function useMeasurements(): MeasurementsApi {
  const [entries, setEntries] = useState<BodyMeasurementEntry[]>([]);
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

    readMeasurements()
      .then((list) => {
        if (cancelled) return;
        setEntries(list);
        setSettledVersion(dataVersion);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.warn('[IronLog] Failed to load measurements.', error);
        setEntries([]);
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
      setEntries(await readMeasurements());
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to reload measurements.', error);
    } finally {
      setForcedReads((count) => count - 1);
    }
  }, []);

  const save = useCallback(async (dateISO: string, readings: GirthReading[], note?: string) => {
    const entry = await saveMeasurement(dateISO, readings, note);
    // The bump above already re-ran the load effect; this keeps the list
    // correct in the same tick for the caller that awaits `save`.
    setEntries(await readMeasurements());
    return entry;
  }, []);

  const remove = useCallback(async (id: string) => {
    await removeMeasurement(id);
    setEntries((previous) => previous.filter((entry) => entry.id !== id));
  }, []);

  return {
    entries,
    latest: latestMeasurement(entries),
    loading,
    reload,
    save,
    remove,
  };
}
