/**
 * Muscle-balance read model.
 *
 * `src/domain/muscleBalance.ts` is pure: it takes the four inputs (sessions,
 * exercises, body weight, measurements) plus the settings the report reads and
 * a clock, and returns the whole 16-row report. This module is the
 * storage-facing half — it reads the four lists exactly once per data version,
 * computes the report, and caches it.
 *
 * Shape of the caching (three module-level pieces), deliberately the same as
 * `@/features/body/useMuscleStatus`:
 *
 *  1. `listsCache` — the raw `(sessions, exercises, bodyWeights, measurements)`
 *     tuple, tagged with the data version it was read at. Keyed on the data
 *     version ALONE, so changing a setting recomputes the report without a
 *     second storage round trip.
 *  2. `reports` — `Map<key, MuscleBalanceReport>` where the key is
 *     `"<dataVersion>:<referenceSex>:<heightCm>:<lengthUnit>:<clock>"`. Every
 *     setting that changes the OUTPUT is part of the key, so a switch back to a
 *     previous combination is instant, and a write (`bumpDataVersion()`) makes
 *     every entry for the old version unreachable.
 *  3. `reportStore` — a `createStore` holding the last settled report, so the
 *     hook re-renders through `useSyncExternalStore` rather than through local
 *     state. `loading` is DERIVED from the settled cache key plus the count of
 *     forced re-reads, exactly like `useMuscleStatus`; the effect body never
 *     calls a setter synchronously (react-hooks/set-state-in-effect stays
 *     clean).
 *
 * Immutability: reports handed out are deep-frozen. The same frozen object may
 * be returned to several callers, but nothing can mutate it, and a genuine
 * recompute always produces a fresh reference.
 */

import { useCallback, useEffect, useState } from 'react';

import {
  computeMuscleBalance,
  type BalanceFlag,
  type MuscleBalanceReport,
  type MuscleBalanceRow,
  type MuscleBalanceSettings,
} from '@/domain/muscleBalance';
import { MUSCLES, type MuscleDefinition } from '@/domain/muscles';
import type {
  AppSettings,
  BodyMeasurementEntry,
  BodyWeightEntry,
  Exercise,
  WorkoutSession,
} from '@/domain/types';
import {
  bodyWeightRepository,
  exerciseRepository,
  measurementRepository,
  sessionRepository,
} from '@/data/repositories';
import { getDataVersion, useDataVersion } from '@/features/internal/dataVersion';
import { createStore, useStore } from '@/features/internal/store';
import { getSettingsSnapshot, useSettings } from '@/features/settings/useSettings';

/** Result shape of {@link useMuscleBalance}. */
export interface MuscleBalanceApi {
  /** Never undefined: an empty all-16 report while loading. */
  report: MuscleBalanceReport;
  loading: boolean;
  /** Forces a fresh storage read and recompute, ignoring every cache. */
  reload(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Empty report
// ---------------------------------------------------------------------------

/** One muscle with no data at all: zero volume, no flags, `no-data`. */
function emptyRow(muscle: MuscleDefinition): MuscleBalanceRow {
  return {
    slug: muscle.slug,
    name: muscle.label,
    volume: { avgWeeklySets: 0, last7Days: 0, band: 'none' },
    flags: [],
    status: 'no-data',
  };
}

/**
 * Deep-freezes a report: the rows, every row's volume and flag list, every
 * flag, the ratio rows and their bands, the coverage counters and the waist
 * card. `Object.freeze` is idempotent, so re-freezing is free.
 */
function freezeReport(report: MuscleBalanceReport): MuscleBalanceReport {
  report.rows.forEach((row) => {
    row.flags.forEach((flag) => {
      Object.freeze(flag);
    });
    Object.freeze<BalanceFlag[]>(row.flags);
    Object.freeze(row.volume);
    if (row.strength !== undefined) Object.freeze(row.strength);
    if (row.development !== undefined) Object.freeze(row.development);
    if (row.girth !== undefined) Object.freeze(row.girth);
    Object.freeze(row);
  });
  Object.freeze(report.rows);
  report.liftRatios.forEach((ratio) => {
    Object.freeze<readonly [number, number]>(ratio.band);
    Object.freeze(ratio);
  });
  Object.freeze(report.liftRatios);
  Object.freeze(report.coverage);
  if (report.waist !== undefined) Object.freeze(report.waist);
  return Object.freeze(report);
}

/**
 * A complete, always-valid report for "no data": all 16 rows in {@link MUSCLES}
 * order, zero volume, no flags and `no-data`. Built from the taxonomy rather
 * than hand-listed, so a muscle added there cannot be missing here. Frozen and
 * returned as a singleton, which keeps the reference stable across renders and
 * lets the UI skip an `undefined` guard entirely.
 */
const EMPTY_REPORT: MuscleBalanceReport = freezeReport({
  rows: MUSCLES.map(emptyRow),
  coverage: { strength: 0, volume: 0, size: 0 },
  liftRatios: [],
  hasBodyWeight: false,
  hasReferenceSex: false,
});

/** The all-`no-data` report, for precomputation and as the loading placeholder. */
export function emptyMuscleBalanceReport(): MuscleBalanceReport {
  return EMPTY_REPORT;
}

// ---------------------------------------------------------------------------
// Cache key
// ---------------------------------------------------------------------------

/**
 * The settings slice the report actually reads. Built as conditional spreads so
 * an unset field stays absent instead of arriving as an explicit `undefined`.
 */
function balanceSettingsOf(settings: AppSettings): MuscleBalanceSettings {
  return {
    ...(settings.referenceSex === undefined ? {} : { referenceSex: settings.referenceSex }),
    ...(settings.heightCm === undefined ? {} : { heightCm: settings.heightCm }),
    ...(settings.lengthUnit === undefined ? {} : { lengthUnit: settings.lengthUnit }),
  };
}

/** The settings half of {@link reportCacheKey}: everything that changes output. */
function settingsKeyOf(settings: AppSettings): string {
  const sex = settings.referenceSex ?? 'none';
  const height = settings.heightCm === undefined ? 'none' : String(settings.heightCm);
  const unit = settings.lengthUnit ?? 'none';
  return `${sex}:${height}:${unit}`;
}

/**
 * Cache key: data version, every output-affecting setting, and the clock the
 * report was computed against. `live` marks the app path, where `now` defaults
 * to `new Date()` at compute time; an injected clock (tests) gets its own entry
 * so a fixed `now` is never shadowed by a report computed against another one.
 */
function reportCacheKey(version: number, settingsKey: string, now?: Date): string {
  const clock = now === undefined ? 'live' : String(now.getTime());
  return `${version}:${settingsKey}:${clock}`;
}

// ---------------------------------------------------------------------------
// Caches
// ---------------------------------------------------------------------------

/** The raw storage read for one data version. */
interface SourceLists {
  version: number;
  sessions: WorkoutSession[];
  exercises: Exercise[];
  bodyWeights: BodyWeightEntry[];
  measurements: BodyMeasurementEntry[];
}

let listsCache: SourceLists | null = null;

/** In-flight read, shared so concurrent mounts issue a single round trip. */
let pendingLists: Promise<SourceLists> | null = null;
let pendingListsVersion: number | null = null;

/** Computed reports, keyed by {@link reportCacheKey}. */
const reports = new Map<string, MuscleBalanceReport>();

/** Reads the four lists for `version`, reusing an in-flight or cached read. */
function readLists(version: number, force: boolean): Promise<SourceLists> {
  const cached = listsCache;
  if (!force && cached !== null && cached.version === version) {
    return Promise.resolve(cached);
  }
  if (!force && pendingLists !== null && pendingListsVersion === version) {
    return pendingLists;
  }

  const reading = Promise.all([
    sessionRepository.list(),
    exerciseRepository.list(),
    bodyWeightRepository.list(),
    measurementRepository.list(),
  ]).then(([sessions, exercises, bodyWeights, measurements]): SourceLists => {
    const lists: SourceLists = { version, sessions, exercises, bodyWeights, measurements };
    listsCache = lists;
    return lists;
  });

  pendingLists = reading;
  pendingListsVersion = version;
  // Clear the in-flight marker once it settles, whether it resolved or failed.
  const clearPending = (): void => {
    if (pendingListsVersion === version) {
      pendingLists = null;
      pendingListsVersion = null;
    }
  };
  void reading.then(clearPending, clearPending);

  return reading;
}

/** A settled report together with the cache key it is filed under. */
interface SettledReport {
  report: MuscleBalanceReport;
  key: string;
}

/** Reads (or reuses) the raw lists, then computes and caches the report. */
async function loadReport(options: { now?: Date; force: boolean }): Promise<SettledReport> {
  const version = getDataVersion();
  // Read once: the same settings object produces both the cache key and the
  // computation, so a change mid-read cannot file a report under the wrong key.
  const current = getSettingsSnapshot();
  const settings = balanceSettingsOf(current);
  const key = reportCacheKey(version, settingsKeyOf(current), options.now);

  if (!options.force) {
    const cached = reports.get(key);
    if (cached !== undefined) return { report: cached, key };
  } else {
    // A forced read distrusts everything computed for this version, for every
    // setting combination, because storage may have changed without a bump.
    const prefix = `${version}:`;
    Array.from(reports.keys()).forEach((entry) => {
      if (entry.startsWith(prefix)) reports.delete(entry);
    });
  }

  const lists = await readLists(version, options.force);

  // A concurrent caller may have settled this exact key while we waited.
  if (!options.force) {
    const settled = reports.get(key);
    if (settled !== undefined) return { report: settled, key };
  }

  // The clock is read here, at compute time, and never earlier — an injected
  // `now` is used verbatim.
  const now = options.now ?? new Date();
  const report = freezeReport(
    computeMuscleBalance({
      sessions: lists.sessions,
      exercises: lists.exercises,
      bodyWeights: lists.bodyWeights,
      measurements: lists.measurements,
      settings,
      now,
    }),
  );
  reports.set(key, report);
  return { report, key };
}

/**
 * Computes the balance report straight from storage and caches it, without any
 * React involvement. Intended for precomputation (e.g. warming the balance
 * screen before it is opened) and for tests.
 *
 * `now` defaults to `new Date()` at compute time; supplying it uses that exact
 * instant. Repeated calls for the same data version, settings and clock reuse
 * the cache and perform no I/O.
 */
export function computeAndCacheMuscleBalance(input?: {
  now?: Date;
}): Promise<MuscleBalanceReport> {
  return loadReport({ now: input?.now, force: false }).then((settled) => settled.report);
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

interface MuscleBalanceState {
  report: MuscleBalanceReport;
  /** Cache key `report` was computed for; `null` until the first read settles. */
  key: string | null;
}

const reportStore = createStore<MuscleBalanceState>({
  report: EMPTY_REPORT,
  key: null,
});

/**
 * Reads the muscle-balance report.
 *
 * Recomputes when the data version changes (a session, weigh-in or measurement
 * was written) or when one of the settings the report reads changes, and is
 * instant for a combination that was already computed for the current data
 * version.
 */
export function useMuscleBalance(): MuscleBalanceApi {
  const dataVersion = useDataVersion();
  const state = useStore(reportStore);
  // Subscribed to, not just read: a settings change must re-render the hook so
  // the key below changes and the effect recomputes. The compute path itself
  // reads `getSettingsSnapshot()`, never this hook.
  const settings = useSettings().settings;
  // Counted rather than boolean-derived so overlapping reloads cannot clear the
  // pending flag early. Written from event handlers only, never from the effect.
  const [forcedReads, setForcedReads] = useState(0);

  const settingsKey = settingsKeyOf(settings);
  const key = reportCacheKey(dataVersion, settingsKey);
  const cached = reports.get(key);
  const report = state.key === key ? state.report : (cached ?? EMPTY_REPORT);
  const loading = (state.key !== key && cached === undefined) || forcedReads > 0;

  useEffect(() => {
    let cancelled = false;

    loadReport({ force: false })
      .then((settled) => {
        if (cancelled) return;
        reportStore.set({ report: settled.report, key: settled.key });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.warn('[IronLog] Failed to compute muscle balance.', error);
        // Settle against the key the read started for, keeping the snapshot on
        // screen, so `loading` clears instead of spinning forever after a
        // storage failure.
        const settledKey = reportCacheKey(dataVersion, settingsKey);
        reportStore.update((previous) =>
          previous.key === settledKey ? previous : { report: previous.report, key: settledKey },
        );
      });

    return () => {
      cancelled = true;
    };
  }, [dataVersion, settingsKey]);

  const reload = useCallback(async () => {
    // Counting the forced read keeps `loading` true for its whole lifetime.
    setForcedReads((count) => count + 1);
    try {
      const settled = await loadReport({ force: true });
      reportStore.set({ report: settled.report, key: settled.key });
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to reload muscle balance.', error);
    } finally {
      setForcedReads((count) => count - 1);
    }
  }, []);

  return { report, loading, reload };
}

/** Test-only: empties both caches so each test starts from cold storage. */
export function resetMuscleBalanceCacheForTests(): void {
  listsCache = null;
  pendingLists = null;
  pendingListsVersion = null;
  reports.clear();
  reportStore.set({ report: EMPTY_REPORT, key: null });
}
